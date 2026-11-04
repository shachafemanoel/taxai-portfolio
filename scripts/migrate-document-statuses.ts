/**
 * Backfill migration: normalize legacy document statuses in Firestore.
 *
 * Usage:
 *   # Dry run (shows what would change, no writes):
 *   DRY_RUN=true npx tsx scripts/migrate-document-statuses.ts
 *
 *   # Actual migration (run ONLY after reviewing dry-run output):
 *   npx tsx scripts/migrate-document-statuses.ts
 *
 * What this does:
 *   ScanJob records:
 *     pending      → queued
 *     processed    → ready_for_user_approval
 *     review       → ready_for_user_approval
 *     completed    → persisted
 *     transient_failure → needs_review  (keeps it visible for user)
 *
 *   Invoice/Expense records (aiStatus field):
 *     No changes — Firebase uses SCREAMING_SNAKE_CASE aiStatus which is separate
 *     from ScanJob.status. PROCESSED/NEEDS_REVIEW/FLAGGED remain as-is.
 *
 * Safety:
 *   - Never modifies financial fields (amounts, dates, VAT, etc.)
 *   - Never deletes documents
 *   - Skips records already in canonical status
 *   - Logs every change as {id, collection, oldStatus, newStatus}
 */

import { existsSync, readFileSync } from 'fs';
import admin from 'firebase-admin';

const DRY_RUN = process.env.DRY_RUN !== 'false';

// ---- Status mapping ----------------------------------------------------

const SCAN_JOB_LEGACY_MAP: Record<string, string> = {
  pending:           'queued',
  processed:         'ready_for_user_approval',
  review:            'ready_for_user_approval',
  completed:         'persisted',
  transient_failure: 'needs_review',
};

// Statuses that are already canonical — no migration needed.
const CANONICAL_STATUSES = new Set([
  'uploaded',
  'queued',
  'processing',
  'needs_review',
  'ready_for_user_approval',
  'approved',
  'persisted',
  'rejected',
  'failed',
  'duplicate',
]);

// ---- Firebase init ------------------------------------------------------

function loadLocalEnvFile() {
  if (!existsSync('.env')) return;

  const contents = readFileSync('.env', 'utf8');
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const separatorIndex = line.indexOf('=');
    if (separatorIndex === -1) continue;

    const key = line.slice(0, separatorIndex).trim();
    const rawValue = line.slice(separatorIndex + 1).trim();
    if (!key || process.env[key] !== undefined) continue;

    process.env[key] = rawValue.replace(/^['"]|['"]$/g, '');
  }
}

function initFirebase() {
  if (admin.apps.length > 0) return admin.apps[0]!;
  const projectId = process.env.FIREBASE_PROJECT_ID ?? process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error('FIREBASE_PROJECT_ID env var is required');

  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;

  if (privateKey && clientEmail) {
    return admin.initializeApp({
      credential: admin.credential.cert({ projectId, privateKey, clientEmail }),
    });
  }
  // Fallback: Application Default Credentials (works in CI/Cloud Run)
  return admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId });
}

// ---- Migration logic ----------------------------------------------------

interface ChangeRecord {
  userId: string;
  documentId: string;
  collection: string;
  oldStatus: string;
  newStatus: string;
}

async function migrateScanJobs(
  db: admin.firestore.Firestore,
  dryRun: boolean,
): Promise<ChangeRecord[]> {
  const changes: ChangeRecord[] = [];

  // ScanJobs are stored as /users/{userId}/scanJobs/{scanJobId}
  const usersSnap = await db.collection('users').listDocuments();
  console.log(`Found ${usersSnap.length} users to scan`);

  for (const userRef of usersSnap) {
    const scanJobsSnap = await userRef.collection('scanJobs').get();
    for (const doc of scanJobsSnap.docs) {
      const data = doc.data();
      const currentStatus = String(data.status ?? '');

      if (CANONICAL_STATUSES.has(currentStatus)) continue;

      const newStatus = SCAN_JOB_LEGACY_MAP[currentStatus];
      if (!newStatus) {
        console.warn(`  [UNKNOWN] userId=${userRef.id} scanJob=${doc.id} status="${currentStatus}" — skipping (no mapping)`);
        continue;
      }

      const change: ChangeRecord = {
        userId: userRef.id,
        documentId: doc.id,
        collection: 'scanJobs',
        oldStatus: currentStatus,
        newStatus,
      };
      changes.push(change);

      if (!dryRun) {
        await doc.ref.update({ status: newStatus, _statusMigratedAt: admin.firestore.FieldValue.serverTimestamp() });
      }
    }
  }

  return changes;
}

// ---- Main ---------------------------------------------------------------

async function main() {
  console.log(`\n=== Document Status Migration (${DRY_RUN ? 'DRY RUN' : 'LIVE'}) ===\n`);

  // Load .env if available (local dev)
  loadLocalEnvFile();

  initFirebase();
  const db = admin.firestore();

  console.log('Migrating ScanJob statuses...');
  const scanJobChanges = await migrateScanJobs(db, DRY_RUN);

  console.log(`\n--- ScanJob changes (${scanJobChanges.length}) ---`);
  for (const c of scanJobChanges) {
    console.log(`  userId=${c.userId} id=${c.documentId} "${c.oldStatus}" → "${c.newStatus}"`);
  }

  const totalChanges = scanJobChanges.length;

  console.log(`\n=== Summary ===`);
  console.log(`Total changes: ${totalChanges}`);
  if (DRY_RUN) {
    console.log('\n⚠️  DRY RUN — no writes were made.');
    console.log('   Run without DRY_RUN=true to apply changes.\n');
  } else {
    console.log('\n✅ Migration complete.\n');
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
