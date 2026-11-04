/**
 * Normalize mobile document fields in Firestore.
 *
 * Fixes:
 *   1. null vatPeriod     → derived from document date (bi-monthly for עוסק מורשה)
 *   2. null isDeleted     → false  (required for sync tombstone queries)
 *   3. null reportingPeriod → 'bimonthly' (Israeli VAT default)
 *
 * Usage:
 *   DRY_RUN=true  npx tsx scripts/normalize-mobile-documents.ts   # preview
 *   DRY_RUN=false npx tsx scripts/normalize-mobile-documents.ts   # apply
 *   USER_ID=uid123 DRY_RUN=true npx tsx scripts/normalize-mobile-documents.ts
 */

import admin from 'firebase-admin';
import { existsSync, readFileSync } from 'fs';
import { config as dotenvConfig } from 'dotenv';

for (const envFile of ['.env.local', '.env']) {
  if (existsSync(envFile)) { dotenvConfig({ path: envFile }); break; }
}

const DRY_RUN = process.env.DRY_RUN !== 'false';
const SPECIFIC_USER = process.env.USER_ID ?? null;

// ── Firebase init ─────────────────────────────────────────────────────────────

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
    credential: admin.credential.cert({ projectId, clientEmail, privateKey: rawKey.replace(/\\n/g, '\n') }),
  });
}

initFirebase();
const db = admin.firestore();

// ── Period helpers ────────────────────────────────────────────────────────────

/** Derives bi-monthly vatPeriod key ("YYYY-MM") from an ISO date string. */
function deriveBimonthlyPeriod(dateValue: unknown): string | null {
  if (!dateValue) return null;
  let d: Date;
  if (typeof (dateValue as { toDate?: unknown })?.toDate === 'function') {
    d = (dateValue as { toDate: () => Date }).toDate();
  } else {
    d = new Date(String(dateValue));
  }
  if (isNaN(d.getTime())) return null;
  const year = d.getFullYear();
  const month = d.getMonth() + 1; // 1–12
  const startMonth = month % 2 === 0 ? month - 1 : month;
  return `${year}-${String(startMonth).padStart(2, '0')}`;
}

// ── Audit ─────────────────────────────────────────────────────────────────────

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

function auditDoc(
  uid: string,
  collection: 'invoices' | 'expenses',
  docId: string,
  data: Record<string, unknown>,
): Record<string, unknown> | null {
  const issues: string[] = [];
  const patch: Record<string, unknown> = {};

  // 1. Null vatPeriod — derive from date
  if (!data.vatPeriod || data.vatPeriod === '') {
    const derived = deriveBimonthlyPeriod(data.date ?? data.invoiceDate);
    if (derived) {
      issues.push('null_vat_period');
      patch['vatPeriod'] = derived;
    }
  }

  // 2. Null isDeleted — default to false
  if (data.isDeleted === undefined || data.isDeleted === null) {
    issues.push('null_is_deleted');
    patch['isDeleted'] = false;
    if (data.deletedAt === undefined) patch['deletedAt'] = null;
  }

  // 3. Null reportingPeriod — default to bimonthly
  if (!data.reportingPeriod) {
    issues.push('null_reporting_period');
    patch['reportingPeriod'] = 'bimonthly';
  }

  if (Object.keys(patch).length === 0) return null;

  auditLog.push({ uid, collection, docId, issues, patch, dryRun: DRY_RUN });
  return patch;
}

// ── Processing ────────────────────────────────────────────────────────────────

async function processCollection(
  uid: string,
  collection: 'invoices' | 'expenses',
) {
  const ref = db.collection(`users/${uid}/${collection}`);
  const snap = await ref.get();
  const batch = db.batch();
  let batchCount = 0;

  for (const doc of snap.docs) {
    totalInspected++;
    const data = doc.data() as Record<string, unknown>;
    const patch = auditDoc(uid, collection, doc.id, data);
    if (!patch) continue;

    totalPatched++;
    if (!DRY_RUN) {
      batch.update(doc.ref, { ...patch, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
      batchCount++;
      if (batchCount >= 400) {
        await batch.commit();
        batchCount = 0;
      }
    }
  }

  if (!DRY_RUN && batchCount > 0) await batch.commit();
}

async function processUser(uid: string) {
  await processCollection(uid, 'invoices');
  await processCollection(uid, 'expenses');
}

async function main() {
  console.log(`[normalize-mobile-documents] DRY_RUN=${DRY_RUN}`);

  if (SPECIFIC_USER) {
    console.log(`Processing single user: ${SPECIFIC_USER}`);
    await processUser(SPECIFIC_USER);
  } else {
    const usersSnap = await db.collection('users').get();
    console.log(`Found ${usersSnap.size} users`);
    for (const userDoc of usersSnap.docs) {
      await processUser(userDoc.id);
    }
  }

  console.log(`\nSummary:`);
  console.log(`  Inspected : ${totalInspected}`);
  console.log(`  Patched   : ${totalPatched}`);
  console.log(`  DRY_RUN   : ${DRY_RUN}`);

  if (auditLog.length > 0) {
    console.log('\nAudit log (JSON):');
    console.log(JSON.stringify(auditLog, null, 2));
  } else {
    console.log('\nNo issues found — all documents are already normalized.');
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
