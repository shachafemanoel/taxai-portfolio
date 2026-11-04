/**
 * Repair script for stale/misaligned document records in production Firestore.
 *
 * Dry-run by default — must pass --apply to mutate data.
 * All writes are idempotent. No hard deletes. Read-only mode emits the same
 * candidate report as inspect-stale-documents.ts.
 *
 * Usage:
 *   npx tsx --env-file=.env scripts/repair-stale-documents.ts           # dry-run
 *   npx tsx --env-file=.env scripts/repair-stale-documents.ts --apply   # mutate
 *
 * What it repairs (same checks as inspect-stale-documents.ts):
 *   ScanJobs:
 *     1. status=rejected → isDeleted=true, deletedAt, updatedAt
 *     2. notTaxRelevant=true without isDeleted → same
 *     3. isDeleted=true without deletedAt → add deletedAt, updatedAt
 *   Invoices / Expenses:
 *     4. aiStatus=REJECTED without isDeleted (mark_duplicate gap) → isDeleted=true, deletedAt, updatedAt
 *     5. notTaxRelevant=true without isDeleted → same
 *     6. status=NOT_TAX_RELEVANT without isDeleted → same
 *     7. isDeleted=true without deletedAt → add deletedAt, updatedAt
 */

import { getApps, initializeApp, cert, getApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';

const APPLY = process.argv.includes('--apply');
const SAMPLE_LIMIT = 5;

// ---------------------------------------------------------------------------
// Firebase Admin bootstrap
// ---------------------------------------------------------------------------

function initFirebase(): Firestore {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  const serviceAccountKeyJson = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  const databaseId = process.env.FIRESTORE_DATABASE_ID || '(default)';

  if (!projectId) {
    throw new Error('FIREBASE_PROJECT_ID (or NEXT_PUBLIC_FIREBASE_PROJECT_ID) is required');
  }

  let app;
  if (getApps().length > 0) {
    app = getApp();
  } else if (serviceAccountKeyJson) {
    const sa = JSON.parse(serviceAccountKeyJson);
    app = initializeApp({ credential: cert(sa), projectId });
  } else if (clientEmail && privateKey) {
    app = initializeApp({ credential: cert({ projectId, clientEmail, privateKey }), projectId });
  } else {
    app = initializeApp({ projectId });
  }

  return getFirestore(app, databaseId);
}

// ---------------------------------------------------------------------------
// Candidate types
// ---------------------------------------------------------------------------

interface Candidate {
  userId: string;
  collection: string;
  id: string;
  reason: string;
  relevantFields: Record<string, unknown>;
  patch: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Inspection (identical logic to inspect-stale-documents.ts)
// ---------------------------------------------------------------------------

async function collectScanJobCandidates(db: Firestore): Promise<Candidate[]> {
  const candidates: Candidate[] = [];
  const userRefs = await db.collection('users').listDocuments();

  for (const userRef of userRefs) {
    const snap = await userRef.collection('scanJobs').get();
    for (const doc of snap.docs) {
      const d = doc.data();
      const status = String(d.status ?? '');
      const isDeleted = d.isDeleted === true;
      const notTaxRelevant = d.notTaxRelevant === true;
      const deletedAt = d.deletedAt;

      if (status === 'rejected' && !isDeleted) {
        candidates.push({
          userId: userRef.id,
          collection: 'scanJobs',
          id: doc.id,
          reason: 'scanJob status=rejected but isDeleted != true',
          relevantFields: { status, isDeleted, notTaxRelevant, deletedAt: deletedAt ?? null },
          patch: { isDeleted: true, deletedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() },
        });
        continue;
      }

      if (notTaxRelevant && !isDeleted) {
        candidates.push({
          userId: userRef.id,
          collection: 'scanJobs',
          id: doc.id,
          reason: 'scanJob notTaxRelevant=true but isDeleted != true',
          relevantFields: { status, isDeleted, notTaxRelevant, deletedAt: deletedAt ?? null },
          patch: { isDeleted: true, deletedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() },
        });
        continue;
      }

      if (isDeleted && !deletedAt) {
        candidates.push({
          userId: userRef.id,
          collection: 'scanJobs',
          id: doc.id,
          reason: 'scanJob isDeleted=true but deletedAt is missing',
          relevantFields: { status, isDeleted, deletedAt: null },
          patch: { deletedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() },
        });
      }
    }
  }

  return candidates;
}

async function collectAccountingCandidates(
  db: Firestore,
  collection: 'invoices' | 'expenses',
): Promise<Candidate[]> {
  const candidates: Candidate[] = [];
  const userRefs = await db.collection('users').listDocuments();

  for (const userRef of userRefs) {
    const snap = await userRef.collection(collection).get();
    for (const doc of snap.docs) {
      const d = doc.data();
      const aiStatus = String(d.aiStatus ?? '');
      const status = String(d.status ?? '');
      const isDeleted = d.isDeleted === true;
      const notTaxRelevant = d.notTaxRelevant === true;
      const deletedAt = d.deletedAt;

      if (aiStatus === 'REJECTED' && !isDeleted && !notTaxRelevant && status !== 'NOT_TAX_RELEVANT') {
        candidates.push({
          userId: userRef.id,
          collection,
          id: doc.id,
          reason: `${collection}: aiStatus=REJECTED but isDeleted != true (mark_duplicate gap)`,
          relevantFields: { aiStatus, status, isDeleted, notTaxRelevant, deletedAt: deletedAt ?? null },
          patch: { isDeleted: true, deletedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() },
        });
        continue;
      }

      if (notTaxRelevant && !isDeleted) {
        candidates.push({
          userId: userRef.id,
          collection,
          id: doc.id,
          reason: `${collection}: notTaxRelevant=true but isDeleted != true`,
          relevantFields: { aiStatus, status, isDeleted, notTaxRelevant, deletedAt: deletedAt ?? null },
          patch: { isDeleted: true, deletedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() },
        });
        continue;
      }

      if (status === 'NOT_TAX_RELEVANT' && !isDeleted) {
        candidates.push({
          userId: userRef.id,
          collection,
          id: doc.id,
          reason: `${collection}: status=NOT_TAX_RELEVANT but isDeleted != true`,
          relevantFields: { aiStatus, status, isDeleted, notTaxRelevant, deletedAt: deletedAt ?? null },
          patch: { isDeleted: true, deletedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() },
        });
        continue;
      }

      if (isDeleted && !deletedAt) {
        candidates.push({
          userId: userRef.id,
          collection,
          id: doc.id,
          reason: `${collection}: isDeleted=true but deletedAt is missing`,
          relevantFields: { aiStatus, status, isDeleted, notTaxRelevant, deletedAt: null },
          patch: { deletedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() },
        });
      }
    }
  }

  return candidates;
}

// ---------------------------------------------------------------------------
// Repair
// ---------------------------------------------------------------------------

async function applyRepairs(db: Firestore, candidates: Candidate[]): Promise<void> {
  const BATCH_SIZE = 400;
  let applied = 0;
  let batch = db.batch();
  let batchCount = 0;

  for (const c of candidates) {
    const ref = db.collection('users').doc(c.userId).collection(c.collection).doc(c.id);
    batch.update(ref, c.patch);
    batchCount++;
    applied++;

    if (batchCount >= BATCH_SIZE) {
      await batch.commit();
      console.log(`  Committed batch of ${batchCount} writes (total so far: ${applied})`);
      batch = db.batch();
      batchCount = 0;
    }
  }

  if (batchCount > 0) {
    await batch.commit();
    console.log(`  Committed final batch of ${batchCount} writes (total: ${applied})`);
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const mode = APPLY ? 'APPLY' : 'DRY RUN';
  console.log(`\n=== Stale Document Repair (${mode}) ===\n`);
  console.log('Connecting to Firestore...');

  const db = initFirebase();

  console.log('Collecting candidates...');
  const [scanJobCandidates, invoiceCandidates, expenseCandidates] = await Promise.all([
    collectScanJobCandidates(db),
    collectAccountingCandidates(db, 'invoices'),
    collectAccountingCandidates(db, 'expenses'),
  ]);

  const allCandidates = [...scanJobCandidates, ...invoiceCandidates, ...expenseCandidates];

  const sections = [
    { label: 'Stale ScanJobs', candidates: scanJobCandidates },
    { label: 'Stale Invoices', candidates: invoiceCandidates },
    { label: 'Stale Expenses', candidates: expenseCandidates },
  ];

  for (const { label, candidates } of sections) {
    console.log(`\n--- ${label} (${candidates.length} candidates) ---`);
    if (candidates.length === 0) {
      console.log('  No stale records found.');
      continue;
    }

    const byReason = new Map<string, Candidate[]>();
    for (const c of candidates) {
      const existing = byReason.get(c.reason) ?? [];
      existing.push(c);
      byReason.set(c.reason, existing);
    }

    for (const [reason, group] of byReason) {
      console.log(`\n  Reason: ${reason}`);
      console.log(`  Count: ${group.length}`);
      console.log(`  Patch: ${JSON.stringify(Object.keys(group[0]!.patch))}`);
      console.log(`  Sample IDs (up to ${SAMPLE_LIMIT}):`);
      for (const c of group.slice(0, SAMPLE_LIMIT)) {
        console.log(`    userId=${c.userId} id=${c.id}`);
      }
    }
  }

  console.log(`\n=== Summary ===`);
  console.log(`Total candidates: ${allCandidates.length}`);

  if (allCandidates.length === 0) {
    console.log('\nNo stale records — nothing to repair.\n');
    return;
  }

  if (!APPLY) {
    console.log('\n⚠️  DRY RUN — no data was modified.');
    console.log('Run with --apply to repair the candidates listed above.\n');
    return;
  }

  console.log('\nApplying repairs...');
  await applyRepairs(db, allCandidates);
  console.log('\n✅ Repair complete. Re-run without --apply to confirm zero candidates remain.\n');
}

main().catch((err) => {
  console.error('Repair failed:', err);
  process.exit(1);
});
