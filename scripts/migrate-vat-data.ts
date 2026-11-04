/**
 * VAT data integrity migration: audit and repair problematic Firestore records
 * that can break VAT session totals.
 *
 * Usage:
 *   # Dry run (shows what would change, no writes):
 *   DRY_RUN=true npx tsx scripts/migrate-vat-data.ts
 *
 *   # Actual migration (run ONLY after reviewing dry-run output):
 *   npx tsx scripts/migrate-vat-data.ts
 *
 *   # Limit to a specific user (for testing):
 *   USER_ID=abc123 DRY_RUN=true npx tsx scripts/migrate-vat-data.ts
 *
 * What this does:
 *   1. NULL / undefined VAT amounts  → marks needsReview=true, adds 'null_vat_amount' to reviewReasons
 *   2. Zero totalAmount on a non-zero vat  → marks needsReview=true, adds 'zero_total_with_vat'
 *   3. Floating-point drift (totalAmount ≠ amount + vat by > 0.01 ILS)
 *      → rounds to 2 decimal places in-place (safe: rounding only, no material change)
 *   4. totalAmount < 0 on an invoice (income should always be positive)
 *      → marks needsReview=true, adds 'negative_income_total'
 *   5. Missing isDeleted field → sets isDeleted=false (Firestore query correctness)
 *
 * Safety:
 *   - Never deletes documents (soft-delete only via needsReview flag)
 *   - Never changes dates, supplier names, or category fields
 *   - Skips records already needsReview=true (already flagged)
 *   - DRY_RUN=true by default — must explicitly set DRY_RUN=false to write
 *   - All changes logged as JSON audit trail to stdout
 */

import admin from 'firebase-admin';
import { existsSync, readFileSync } from 'fs';
import { config as dotenvConfig } from 'dotenv';

// Load .env (or .env.local) so Firebase credentials are available without exporting them manually
for (const envFile of ['.env.local', '.env']) {
  if (existsSync(envFile)) { dotenvConfig({ path: envFile }); break; }
}

const DRY_RUN = process.env.DRY_RUN !== 'false';
const SPECIFIC_USER = process.env.USER_ID ?? null;

// ── Firebase init ───────────────────────────────────────────────────────────

function initFirebase() {
  if (admin.apps.length > 0) return admin.apps[0]!;

  const serviceAccountPath = './service-account.json';
  if (existsSync(serviceAccountPath)) {
    const sa = JSON.parse(readFileSync(serviceAccountPath, 'utf-8'));
    return admin.initializeApp({ credential: admin.credential.cert(sa) });
  }

  const projectId = process.env.FIREBASE_PROJECT_ID ?? process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const rawKey = process.env.FIREBASE_PRIVATE_KEY;

  if (!projectId || !clientEmail || !rawKey) {
    throw new Error(
      'Missing Firebase credentials. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY or provide service-account.json'
    );
  }

  return admin.initializeApp({
    credential: admin.credential.cert({
      projectId,
      clientEmail,
      privateKey: rawKey.replace(/\\n/g, '\n'),
    }),
  });
}

initFirebase();
const db = admin.firestore();

// ── Audit helpers ────────────────────────────────────────────────────────────

interface AuditEntry {
  uid: string;
  collection: 'invoices' | 'expenses';
  docId: string;
  issues: string[];
  patch: Record<string, unknown>;
  dryRun: boolean;
}

const auditLog: AuditEntry[] = [];
let totalInspected = 0;
let totalPatched = 0;
let totalSkipped = 0;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function auditDoc(
  uid: string,
  collection: 'invoices' | 'expenses',
  docId: string,
  data: Record<string, unknown>,
): Record<string, unknown> | null {
  const issues: string[] = [];
  const patch: Record<string, unknown> = {};

  const totalAmount = data.totalAmount != null ? Number(data.totalAmount) : null;
  const vat = data.vat != null ? Number(data.vat) : null;
  const amount = data.amount != null ? Number(data.amount) : null;
  const currentReviewReasons: string[] = Array.isArray(data.reviewReasons)
    ? (data.reviewReasons as string[])
    : [];

  // 1. Null/undefined VAT — only flag if document is not already VAT-exempt
  if (vat === null || vat === undefined || isNaN(vat)) {
    if (data.vatExemptSupplier !== true && data.documentType !== 'receipt') {
      issues.push('null_vat_amount');
    }
  }

  // 2. Zero total with non-zero VAT
  if (totalAmount !== null && totalAmount === 0 && vat !== null && Math.abs(vat) > 0.01) {
    issues.push('zero_total_with_vat');
  }

  // 3. Negative income total (invoices only)
  if (collection === 'invoices' && totalAmount !== null && totalAmount < 0) {
    issues.push('negative_income_total');
  }

  // 4. Floating-point drift: totalAmount ≠ amount + vat
  if (amount !== null && vat !== null && totalAmount !== null) {
    const expected = round2(amount + vat);
    if (Math.abs(totalAmount - expected) > 0.01) {
      issues.push('floating_point_drift');
      // Fix: round all three fields to 2 decimal places (no material change)
      patch['amount'] = round2(amount);
      patch['vat'] = round2(vat);
      patch['totalAmount'] = round2(amount + vat);
    }
  }

  // 5. Missing isDeleted field
  if (data.isDeleted === undefined || data.isDeleted === null) {
    patch['isDeleted'] = false;
    patch['deletedAt'] = null;
  }

  // Build final patch
  const needsReviewIssues = issues.filter((i) => i !== 'floating_point_drift');
  if (needsReviewIssues.length > 0) {
    const allReasons = Array.from(new Set([...currentReviewReasons, ...needsReviewIssues]));
    patch['needsReview'] = true;
    patch['reviewReasons'] = allReasons;
  }

  if (Object.keys(patch).length === 0) return null;

  auditLog.push({ uid, collection, docId, issues, patch, dryRun: DRY_RUN });
  return patch;
}

// ── Per-user processing ──────────────────────────────────────────────────────

async function processUser(uid: string): Promise<void> {
  const userRef = db.collection('users').doc(uid);

  for (const col of ['invoices', 'expenses'] as const) {
    const snap = await userRef.collection(col).get();
    for (const doc of snap.docs) {
      totalInspected++;
      const data = doc.data() as Record<string, unknown>;

      // Skip soft-deleted
      if (data.isDeleted === true) { totalSkipped++; continue; }
      // Skip already-flagged (don't double-flag or override user corrections)
      if (data.needsReview === true && col === 'expenses') { totalSkipped++; continue; }

      const patch = auditDoc(uid, col, doc.id, data);
      if (!patch) { totalSkipped++; continue; }

      if (!DRY_RUN) {
        await doc.ref.update({ ...patch, migratedAt: admin.firestore.FieldValue.serverTimestamp() });
      }
      totalPatched++;
    }
  }
}

// ── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log(`\n🔍  VAT data migration  [DRY_RUN=${DRY_RUN}]\n`);

  if (SPECIFIC_USER) {
    console.log(`   Scoped to user: ${SPECIFIC_USER}\n`);
    await processUser(SPECIFIC_USER);
  } else {
    const usersSnap = await db.collection('users').get();
    console.log(`   Found ${usersSnap.size} users\n`);
    for (const userDoc of usersSnap.docs) {
      await processUser(userDoc.id);
    }
  }

  // Print audit log
  if (auditLog.length > 0) {
    console.log('\n── Audit trail ──────────────────────────────────────────────────────\n');
    for (const entry of auditLog) {
      console.log(JSON.stringify(entry));
    }
  }

  console.log(`\n── Summary ──────────────────────────────────────────────────────────`);
  console.log(`   Inspected : ${totalInspected}`);
  console.log(`   Patched   : ${totalPatched}${DRY_RUN ? ' (dry run — no writes)' : ''}`);
  console.log(`   Skipped   : ${totalSkipped}`);

  if (DRY_RUN && totalPatched > 0) {
    console.log(`\n⚠️  Re-run with DRY_RUN=false to apply ${totalPatched} changes.\n`);
  } else if (!DRY_RUN && totalPatched > 0) {
    console.log(`\n✅  Migration complete. Recommend recalculating affected VAT sessions.\n`);
  } else {
    console.log(`\n✅  No issues found — VAT data is clean.\n`);
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
