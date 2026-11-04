/**
 * Migration: recoverable_failed_scan_workflow_2026_05
 *
 * Marks failed/transient-failure/extraction-failed scan documents as recoverable,
 * flags records with missing required financial fields, and ensures VAT reports
 * cannot be contaminated by invalid records.
 *
 * Rules:
 *  - Does NOT overwrite financial amounts (amount, vat, totalAmount).
 *  - Does NOT overwrite raw OCR text or raw AI JSON.
 *  - Does NOT auto-approve any record.
 *  - Does NOT hard-delete anything.
 *  - Is idempotent: running twice produces the same result.
 *  - Defaults to DRY_RUN=true. Set DRY_RUN=false to write.
 *
 * Usage:
 *   npx tsx --env-file=.env scripts/migrate-recoverable-failed-scans.ts
 *   DRY_RUN=false npx tsx --env-file=.env scripts/migrate-recoverable-failed-scans.ts
 */

import { getApps, initializeApp, cert, getApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import type { Firestore, DocumentReference } from 'firebase-admin/firestore';

const MIGRATION_NAME = 'recoverable_failed_scan_workflow_2026_05';
const DRY_RUN = process.env.DRY_RUN !== 'false';

// ---------------------------------------------------------------------------
// Firebase Admin bootstrap (standalone, no @/ imports needed for credentials)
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

  const app = getApps().length
    ? getApp()
    : (() => {
        if (serviceAccountKeyJson) {
          const sa = JSON.parse(serviceAccountKeyJson) as Record<string, string>;
          return initializeApp({
            credential: cert({
              projectId: sa.project_id || projectId,
              clientEmail: sa.client_email,
              privateKey: sa.private_key?.replace(/\\n/g, '\n'),
            }),
            projectId,
          });
        }
        if (clientEmail && privateKey) {
          return initializeApp({ credential: cert({ projectId, clientEmail, privateKey }), projectId });
        }
        throw new Error('Firebase credentials not found. Set FIREBASE_SERVICE_ACCOUNT_KEY or FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY');
      })();

  return getFirestore(app, databaseId);
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type AnyDoc = Record<string, unknown>;

interface MigrationResult {
  userId: string;
  collection: 'invoices' | 'expenses' | 'scanJobs';
  docId: string;
  action: string;
  addedReviewReasons: string[];
  oldNeedsReview: boolean;
  newNeedsReview: boolean;
  dryRun: boolean;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function str(v: unknown): string {
  return v == null ? '' : String(v);
}

function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function addIfMissing(existing: string[], toAdd: string[]): string[] {
  const result = [...existing];
  for (const item of toAdd) {
    if (!result.includes(item)) result.push(item);
  }
  return result;
}

function vatMathIsValid(amount: number, vat: number, totalAmount: number): boolean {
  if (totalAmount <= 0) return false;
  const diff = Math.abs(amount + vat - totalAmount);
  return diff <= Math.max(0.1, totalAmount * 0.015);
}

const FAILED_STATUS_VALUES = new Set([
  'failed',
  'transient_failure',
  'extraction_failed',
  'EXTRACTION_PRIMARY_FAILED',
  'FAILED_RETRYABLE',
  'FAILED_FINAL',
]);

const BLOCKED_AI_STATUSES = new Set(['REJECTED', 'DUPLICATE']);

// ---------------------------------------------------------------------------
// Per-document migration logic
// ---------------------------------------------------------------------------

function computeMigrationPatch(
  data: AnyDoc,
  collection: 'invoices' | 'expenses' | 'scanJobs',
): { patch: AnyDoc; addedReviewReasons: string[] } | null {
  const alreadyMigrated = arr(data.reviewReasons).includes(`migrated:${MIGRATION_NAME}`);
  if (alreadyMigrated) return null;

  const currentNeedsReview = data.needsReview === true;
  const currentReviewReasons = arr(data.reviewReasons).map(String);
  const newReviewReasons: string[] = [...currentReviewReasons];
  let markNeedsReview = currentNeedsReview;

  const status = str(data.status).toLowerCase();
  const aiStatus = str(data.aiStatus).toUpperCase();
  const pipelineStatus = str((data.pipelineMeta as AnyDoc | null)?.documentStatus);

  // --- A. Failed / transient / extraction-failed ---
  const isFailedScan =
    FAILED_STATUS_VALUES.has(status) ||
    FAILED_STATUS_VALUES.has(pipelineStatus) ||
    str(data.errorCode).startsWith('EXTRACTION_') ||
    str(data.errorCode) === 'PIPELINE_FAILED';

  if (isFailedScan) {
    markNeedsReview = true;
    newReviewReasons.push('extraction_failed_recoverable');
  }

  // --- B. Missing required financial fields (invoices/expenses only) ---
  if (collection !== 'scanJobs') {
    const totalAmount = num(data.totalAmount);
    const hasMissingFields =
      !data.date ||
      !data.documentType ||
      (!str(data.senderName).trim() && !str(data.description).trim()) ||
      data.incomeOrExpense == null;

    if (hasMissingFields) {
      markNeedsReview = true;
      newReviewReasons.push('missing_required_fields');
    }

    // --- C. Zero or missing total ---
    if (totalAmount <= 0) {
      markNeedsReview = true;
      newReviewReasons.push('zero_or_missing_total');
    }

    // --- D. VAT mismatch ---
    const amount = num(data.amount);
    const vat = num(data.vat ?? data.vatAmount);
    if (totalAmount > 0 && !vatMathIsValid(amount, vat, totalAmount)) {
      markNeedsReview = true;
      newReviewReasons.push('vat_mismatch');
    }

    // --- E. Duplicate / rejected / personal / deleted ---
    const isDuplicate = data.isDuplicate === true || data.duplicateWarning === true || BLOCKED_AI_STATUSES.has(aiStatus);
    const isPersonal = str(data.businessRelevance).toLowerCase() === 'personal';
    const isDeleted = data.isDeleted === true || Boolean(data.deletedAt);

    if (isDuplicate || isPersonal || isDeleted) {
      newReviewReasons.push('excluded_from_approval');
    }

    // --- F. Already approved but invalid ---
    if (str(data.status) === 'approved' && hasMissingFields) {
      markNeedsReview = true;
      newReviewReasons.push('approved_record_requires_revalidation');
    }
  }

  // Deduplicate review reasons
  const deduped = addIfMissing([], newReviewReasons);
  deduped.push(`migrated:${MIGRATION_NAME}`);

  const patch: AnyDoc = {
    reviewReasons: deduped,
    updatedAt: new Date().toISOString(),
  };

  if (markNeedsReview && !currentNeedsReview) {
    patch.needsReview = true;
  }

  if (isFailedScan && str(data.aiStatus) !== 'extraction_failed_recoverable') {
    patch.aiStatus = 'extraction_failed_recoverable';
  }

  const addedReviewReasons = deduped.filter((r) => !currentReviewReasons.includes(r));

  return { patch, addedReviewReasons };
}

// ---------------------------------------------------------------------------
// Main migration runner
// ---------------------------------------------------------------------------

async function migrateUser(
  db: Firestore,
  userId: string,
  results: MigrationResult[],
): Promise<void> {
  const userRef = db.collection('users').doc(userId);

  for (const collection of ['invoices', 'expenses', 'scanJobs'] as const) {
    const snap = await userRef.collection(collection).get();

    for (const docSnap of snap.docs) {
      const data = docSnap.data() as AnyDoc;
      const result = computeMigrationPatch(data, collection);
      if (!result) continue;

      const { patch, addedReviewReasons } = result;

      const migrationResult: MigrationResult = {
        userId,
        collection,
        docId: docSnap.id,
        action: MIGRATION_NAME,
        addedReviewReasons,
        oldNeedsReview: data.needsReview === true,
        newNeedsReview: patch.needsReview === true || data.needsReview === true,
        dryRun: DRY_RUN,
      };
      results.push(migrationResult);

      if (!DRY_RUN) {
        await docSnap.ref.set(patch, { merge: true });

        // Write audit event
        const auditRef = db.collection('audit_events').doc();
        await auditRef.set({
          id: auditRef.id,
          actorType: 'system',
          actorId: null,
          taxSessionId: data.taxSessionId ?? null,
          action: MIGRATION_NAME,
          entityType: collection === 'invoices' ? 'invoice' : collection === 'expenses' ? 'expense' : 'scan_job',
          entityId: docSnap.id,
          oldValue: {
            needsReview: data.needsReview,
            reviewReasons: data.reviewReasons,
            aiStatus: data.aiStatus,
          },
          newValue: {
            needsReview: migrationResult.newNeedsReview,
            reviewReasons: patch.reviewReasons,
            aiStatus: patch.aiStatus ?? data.aiStatus,
          },
          metadata: {
            migrationName: MIGRATION_NAME,
            addedReviewReasons,
            dryRun: false,
            reason: 'recoverable_failed_scan_workflow_migration',
          },
          createdAt: new Date().toISOString(),
        });
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

async function main() {
  console.log(`\n=== ${MIGRATION_NAME} ===`);
  console.log(`Mode: ${DRY_RUN ? 'DRY RUN (no writes)' : 'WRITE MODE'}`);
  console.log('');

  const db = initFirebase();

  const usersSnap = await db.collection('users').get();
  const userIds = usersSnap.docs.map((d) => d.id);
  console.log(`Found ${userIds.length} users`);

  const results: MigrationResult[] = [];

  for (const userId of userIds) {
    try {
      await migrateUser(db, userId, results);
      process.stdout.write('.');
    } catch (err) {
      console.error(`\nError migrating user ${userId}:`, err);
    }
  }

  console.log('\n');

  // Summary
  const byCollection: Record<string, MigrationResult[]> = {};
  for (const r of results) {
    (byCollection[r.collection] ??= []).push(r);
  }

  const reasonCounts: Record<string, number> = {};
  for (const r of results) {
    for (const reason of r.addedReviewReasons) {
      if (!reason.startsWith('migrated:')) {
        reasonCounts[reason] = (reasonCounts[reason] ?? 0) + 1;
      }
    }
  }

  console.log('=== Summary ===');
  console.log(`Total documents affected: ${results.length}`);
  for (const [coll, docs] of Object.entries(byCollection)) {
    console.log(`  ${coll}: ${docs.length} documents`);
  }
  console.log('\nReview reasons added:');
  for (const [reason, count] of Object.entries(reasonCounts).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${reason}: ${count}`);
  }

  if (DRY_RUN) {
    console.log('\n⚠ DRY RUN — no changes written.');
    console.log('To apply: DRY_RUN=false npx tsx --env-file=.env scripts/migrate-recoverable-failed-scans.ts');
  } else {
    console.log('\n✓ Migration complete. All changes written and audit events recorded.');
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
