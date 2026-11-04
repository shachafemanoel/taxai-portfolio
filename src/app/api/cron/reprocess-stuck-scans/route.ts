/**
 * Cron: reprocess ScanJobs abandoned by the fire-and-forget upload pipeline.
 *
 * `/api/upload` persists a ScanJob at `uploaded` synchronously and defers the
 * rest of the pipeline to `after()`. If the serverless instance recycles
 * before that runs (or a background failure can't even persist its own
 * failure state), the job — and the user-visible record it should have
 * produced — is stuck forever. This sweep re-runs anything stuck past the
 * age threshold. Safe to call repeatedly: `rerunExisting` resets the job to
 * `uploaded` and replays the pipeline from scratch.
 */

import { db } from '@/lib/firebase/shared';
import { isAuthorizedCronRequest } from '@/lib/api/cron-auth';
import { ok, fail } from '@/lib/api/respond';
import { recoverStuckScanJobsForUser } from '@/lib/automation/scan-recovery';

export const maxDuration = 300;

const TIME_BUDGET_MS = 240_000;
const USER_BATCH_LIMIT = 500;
const STUCK_AFTER_MS = 15 * 60 * 1000;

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
  const cursorRef = firestore.collection('systemCursors').doc('reprocessStuckScans');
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

  const runs: Array<{ uid: string; recovered: number; failed: number }> = [];
  let lastProcessedUid: string | null = null;
  let stoppedForBudget = false;

  for (const userDoc of usersSnap.docs) {
    if (Date.now() - startedAt > TIME_BUDGET_MS) {
      stoppedForBudget = true;
      break;
    }
    const uid = userDoc.id;
    try {
      const outcomes = await recoverStuckScanJobsForUser(uid, { olderThanMs: STUCK_AFTER_MS });
      if (outcomes.length > 0) {
        runs.push({
          uid,
          recovered: outcomes.filter((o) => o.status === 'reprocessed').length,
          failed: outcomes.filter((o) => o.status === 'failed').length,
        });
      }
    } catch (error) {
      console.error(`stuck-scan recovery failed for user ${uid}:`, error);
      runs.push({ uid, recovered: 0, failed: 1 });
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
    users_with_recoveries: runs.length,
    resumed_after: resumeAfterUid || null,
    scan_complete: !scanIncomplete,
    runs,
  });
}
