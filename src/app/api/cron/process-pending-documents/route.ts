/**
 * Cron: run Gemini extraction on documents stuck in `imported`.
 *
 * `/api/documents/process-pending` only runs when a signed-in user's session
 * calls it — there was no scheduled sweep, so any `documents` record that
 * reaches `imported` outside the inline Gmail-import extraction path (e.g.
 * bulk import, manual creation) could sit unprocessed indefinitely with no
 * amount/VAT/category ever populated. This mirrors the resumable-cursor
 * pattern used by /api/cron/gmail-hunt and /api/cron/reprocess-stuck-scans.
 */

import { db } from '@/lib/firebase/shared';
import { isAuthorizedCronRequest } from '@/lib/api/cron-auth';
import { ok, fail } from '@/lib/api/respond';
import { processAllPending } from '@/lib/documents/extraction-processor';

export const maxDuration = 300;

const TIME_BUDGET_MS = 240_000;
const USER_BATCH_LIMIT = 500;
const DOCS_PER_USER_LIMIT = 100;

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret) {
    return fail('configuration_error', 'CRON_SECRET is not configured', 503);
  }
  if (!isAuthorizedCronRequest(request, cronSecret)) {
    return fail('UNAUTHORIZED', 'Unauthorized', 401);
  }

  const firestore = db();
  if (!firestore) {
    return fail('configuration_error', 'Firestore is not configured', 503);
  }

  const startedAt = Date.now();
  const cursorRef = firestore.collection('systemCursors').doc('processPendingDocuments');
  const cursorSnap = await cursorRef.get();
  const resumeAfterUid = cursorSnap.exists ? String(cursorSnap.data()?.lastProcessedUid ?? '') : '';

  let usersQuery = firestore.collection('users').orderBy('__name__').limit(USER_BATCH_LIMIT);
  if (resumeAfterUid) {
    usersQuery = firestore
      .collection('users')
      .orderBy('__name__')
      .startAfter(resumeAfterUid)
      .limit(USER_BATCH_LIMIT);
  }
  const usersSnap = await usersQuery.get();

  const runs: Array<{ uid: string; processed: number; failed: number }> = [];
  let lastProcessedUid: string | null = null;
  let stoppedForBudget = false;

  for (const userDoc of usersSnap.docs) {
    if (Date.now() - startedAt > TIME_BUDGET_MS) {
      stoppedForBudget = true;
      break;
    }
    const uid = userDoc.id;
    try {
      const result = await processAllPending(uid, {
        statuses: ['imported'],
        limit: DOCS_PER_USER_LIMIT,
        batchSize: 10,
      });
      if (result.total > 0) {
        runs.push({ uid, processed: result.processed, failed: result.failed });
      }
    } catch (error) {
      console.error(`process-pending-documents failed for user ${uid}:`, error);
      runs.push({ uid, processed: 0, failed: 1 });
    }
    lastProcessedUid = uid;
  }

  const scanIncomplete = stoppedForBudget || usersSnap.size === USER_BATCH_LIMIT;
  if (scanIncomplete && lastProcessedUid) {
    await cursorRef.set({ lastProcessedUid, updatedAt: new Date().toISOString() });
  } else {
    await cursorRef.delete();
  }

  return ok({
    users_processed: usersSnap.size,
    users_with_documents: runs.length,
    resumed_after: resumeAfterUid || null,
    scan_complete: !scanIncomplete,
    runs,
  });
}
