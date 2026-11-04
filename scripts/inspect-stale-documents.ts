/**
 * Dry-run inspection script: identify stale/misaligned document records in production Firestore.
 *
 * Reports candidate counts and sample IDs only. Never mutates data.
 *
 * Usage (always safe — read-only by design):
 *   npx tsx --env-file=.env scripts/inspect-stale-documents.ts
 *
 * What it checks:
 *   1. ScanJobs with status=rejected but isDeleted != true
 *   2. ScanJobs with notTaxRelevant=true but isDeleted != true
 *   3. ScanJobs with deletedAt missing but status is a terminal destructive state
 *   4. Invoices/expenses with aiStatus=REJECTED but isDeleted != true (mark_duplicate gap)
 *   5. Invoices/expenses with notTaxRelevant=true but isDeleted != true
 *   6. Invoices/expenses with status=NOT_TAX_RELEVANT but isDeleted != true
 *
 * Recommended repair (after user review and dry-run of repair script):
 *   For all candidates: isDeleted=true, deletedAt=now, updatedAt=now
 *   For notTaxRelevant candidates: also notTaxRelevant=true (already set)
 *
 * This script NEVER writes to Firestore.
 */

import { getApps, initializeApp, cert, getApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';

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
// Inspection helpers
// ---------------------------------------------------------------------------

const SAMPLE_LIMIT = 5;

interface Candidate {
  userId: string;
  id: string;
  reason: string;
  relevantFields: Record<string, unknown>;
  recommendedMutation: string;
}

function sampleSummary(candidates: Candidate[]) {
  return candidates.slice(0, SAMPLE_LIMIT).map(c => ({
    userId: c.userId,
    id: c.id,
    reason: c.reason,
    recommendedMutation: c.recommendedMutation,
  }));
}

async function inspectScanJobs(db: Firestore): Promise<Candidate[]> {
  const candidates: Candidate[] = [];
  const usersSnap = await db.collection('users').listDocuments();

  for (const userRef of usersSnap) {
    const snap = await userRef.collection('scanJobs').get();
    for (const doc of snap.docs) {
      const d = doc.data();
      const status = String(d.status ?? '');
      const isDeleted = d.isDeleted === true;
      const notTaxRelevant = d.notTaxRelevant === true;
      const deletedAt = d.deletedAt;

      // Check 1: rejected scanJob without isDeleted flag
      if (status === 'rejected' && !isDeleted) {
        candidates.push({
          userId: userRef.id,
          id: doc.id,
          reason: 'scanJob status=rejected but isDeleted != true',
          relevantFields: { status, isDeleted, notTaxRelevant, deletedAt: deletedAt ?? null },
          recommendedMutation: 'isDeleted=true, deletedAt=serverTimestamp(), updatedAt=serverTimestamp()',
        });
        continue;
      }

      // Check 2: notTaxRelevant scanJob without isDeleted flag
      if (notTaxRelevant && !isDeleted) {
        candidates.push({
          userId: userRef.id,
          id: doc.id,
          reason: 'scanJob notTaxRelevant=true but isDeleted != true',
          relevantFields: { status, isDeleted, notTaxRelevant, deletedAt: deletedAt ?? null },
          recommendedMutation: 'isDeleted=true, deletedAt=serverTimestamp(), updatedAt=serverTimestamp()',
        });
        continue;
      }

      // Check 3: isDeleted=true but deletedAt missing
      if (isDeleted && !deletedAt) {
        candidates.push({
          userId: userRef.id,
          id: doc.id,
          reason: 'scanJob isDeleted=true but deletedAt is missing',
          relevantFields: { status, isDeleted, deletedAt: null },
          recommendedMutation: 'deletedAt=serverTimestamp(), updatedAt=serverTimestamp()',
        });
      }
    }
  }

  return candidates;
}

async function inspectAccountingRecords(
  db: Firestore,
  collection: 'invoices' | 'expenses',
): Promise<Candidate[]> {
  const candidates: Candidate[] = [];
  const usersSnap = await db.collection('users').listDocuments();

  for (const userRef of usersSnap) {
    const snap = await userRef.collection(collection).get();
    for (const doc of snap.docs) {
      const d = doc.data();
      const aiStatus = String(d.aiStatus ?? '');
      const status = String(d.status ?? '');
      const isDeleted = d.isDeleted === true;
      const notTaxRelevant = d.notTaxRelevant === true;
      const deletedAt = d.deletedAt;

      // Check 4: mark_duplicate result — aiStatus=REJECTED without isDeleted (pre-fix gap)
      if (aiStatus === 'REJECTED' && !isDeleted && !notTaxRelevant && status !== 'NOT_TAX_RELEVANT') {
        candidates.push({
          userId: userRef.id,
          id: doc.id,
          reason: `${collection}: aiStatus=REJECTED but isDeleted != true (mark_duplicate gap)`,
          relevantFields: { aiStatus, status, isDeleted, notTaxRelevant, deletedAt: deletedAt ?? null },
          recommendedMutation: 'isDeleted=true, deletedAt=serverTimestamp(), updatedAt=serverTimestamp()',
        });
        continue;
      }

      // Check 5: notTaxRelevant=true without isDeleted
      if (notTaxRelevant && !isDeleted) {
        candidates.push({
          userId: userRef.id,
          id: doc.id,
          reason: `${collection}: notTaxRelevant=true but isDeleted != true`,
          relevantFields: { aiStatus, status, isDeleted, notTaxRelevant, deletedAt: deletedAt ?? null },
          recommendedMutation: 'isDeleted=true, deletedAt=serverTimestamp(), updatedAt=serverTimestamp()',
        });
        continue;
      }

      // Check 6: status=NOT_TAX_RELEVANT without isDeleted
      if (status === 'NOT_TAX_RELEVANT' && !isDeleted) {
        candidates.push({
          userId: userRef.id,
          id: doc.id,
          reason: `${collection}: status=NOT_TAX_RELEVANT but isDeleted != true`,
          relevantFields: { aiStatus, status, isDeleted, notTaxRelevant, deletedAt: deletedAt ?? null },
          recommendedMutation: 'isDeleted=true, deletedAt=serverTimestamp(), updatedAt=serverTimestamp()',
        });
        continue;
      }

      // Check 7: isDeleted=true but deletedAt missing (mark_not_tax_relevant gap for pre-fix records)
      if (isDeleted && !deletedAt) {
        candidates.push({
          userId: userRef.id,
          id: doc.id,
          reason: `${collection}: isDeleted=true but deletedAt is missing`,
          relevantFields: { aiStatus, status, isDeleted, notTaxRelevant, deletedAt: null },
          recommendedMutation: 'deletedAt=serverTimestamp(), updatedAt=serverTimestamp()',
        });
      }
    }
  }

  return candidates;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('\n=== Stale Document Inspection (DRY RUN — read-only) ===\n');
  console.log('Connecting to Firestore...');

  const db = initFirebase();

  console.log('Inspecting scanJobs...');
  const staleScanJobs = await inspectScanJobs(db);

  console.log('Inspecting invoices...');
  const staleInvoices = await inspectAccountingRecords(db, 'invoices');

  console.log('Inspecting expenses...');
  const staleExpenses = await inspectAccountingRecords(db, 'expenses');

  const sections = [
    { label: 'Stale ScanJobs', candidates: staleScanJobs },
    { label: 'Stale Invoices', candidates: staleInvoices },
    { label: 'Stale Expenses', candidates: staleExpenses },
  ];

  let totalCandidates = 0;
  for (const { label, candidates } of sections) {
    totalCandidates += candidates.length;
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
      console.log(`  Recommended mutation: ${group[0]!.recommendedMutation}`);
      console.log(`  Sample IDs (up to ${SAMPLE_LIMIT}):`);
      for (const c of sampleSummary(group)) {
        console.log(`    userId=${c.userId} id=${c.id}`);
      }
    }
  }

  console.log(`\n=== Summary ===`);
  console.log(`Total stale candidates: ${totalCandidates}`);
  console.log('\n⚠️  DRY RUN COMPLETE — no data was modified.');

  if (totalCandidates > 0) {
    console.log('\nNext steps:');
    console.log('  1. Review the candidate list above.');
    console.log('  2. If candidates look correct, run the repair script with --apply (to be created).');
    console.log('  3. After repair, re-deploy the backend (already contains the mark_duplicate fix).');
    console.log('  4. Re-run this script to confirm zero candidates remain.\n');
  } else {
    console.log('\nNo stale records found — production data is clean.\n');
  }
}

main().catch((err) => {
  console.error('Inspection failed:', err);
  process.exit(1);
});
