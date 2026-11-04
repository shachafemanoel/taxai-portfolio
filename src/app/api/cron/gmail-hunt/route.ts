/**
 * Cron: automated Gmail import for all opted-in users.
 *
 * New behavior is opt-in per user (AutomationPreferences.gmail_auto_import_enabled,
 * default false) and idempotent per day/slot. The legacy full-scan hunt remains
 * callable via ?legacy=1 for one release.
 */

import { db } from '@/lib/firebase/shared';
import { processGmailDocumentHunt } from '@/lib/gmail/hunt';
import { runGmailAutoImport } from '@/lib/automation/gmail-auto-import';
import { isAuthorizedCronRequest } from '@/lib/api/cron-auth';
import { ok, fail } from '@/lib/api/respond';

export const maxDuration = 300;

// Soft budget below maxDuration so the run always finishes cleanly and can
// persist its resume cursor instead of being killed mid-user.
const TIME_BUDGET_MS = 240_000;
// Upper bound on user docs fetched per invocation; keeps the query cheap and
// bounds memory regardless of total signups.
const USER_BATCH_LIMIT = 500;

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret) {
    return fail('configuration_error', 'CRON_SECRET is not configured', 503);
  }
  if (!isAuthorizedCronRequest(request, cronSecret)) {
    return fail('UNAUTHORIZED', 'Unauthorized', 401);
  }

  const url = new URL(request.url);
  if (url.searchParams.get('legacy') === '1') {
    const result = await processGmailDocumentHunt();
    if (!result.success) {
      return fail('hunt_failed', result.error ?? 'Gmail hunt failed', 500);
    }
    return ok(result);
  }

  const firestore = db();
  if (!firestore) {
    return fail('configuration_error', 'Firestore is not configured', 503);
  }

  // Resume cursor + time budget: one invocation processes users in document-id
  // order until the budget runs out, persists where it stopped, and the next
  // invocation continues from there. Prevents users late in the collection
  // from being permanently starved when the full scan exceeds maxDuration.
  // systemCursors/* is Admin-SDK-only (denied to clients by the rules catch-all).
  const startedAt = Date.now();
  const budgetMs = TIME_BUDGET_MS;
  const cursorRef = firestore.collection('systemCursors').doc('gmailHunt');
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

  const runs: Array<{ uid: string; status: string; reason?: string }> = [];
  let lastProcessedUid: string | null = null;
  let stoppedForBudget = false;

  for (const userDoc of usersSnap.docs) {
    if (Date.now() - startedAt > budgetMs) {
      stoppedForBudget = true;
      break;
    }
    const uid = userDoc.id;
    try {
      const outcome = await runGmailAutoImport(uid, 'cron');
      runs.push({
        uid,
        status: outcome.status,
        ...(outcome.status === 'skipped' ? { reason: outcome.reason } : {}),
      });
    } catch (error) {
      console.error(`gmail auto import failed for user ${uid}:`, error);
      runs.push({ uid, status: 'failed' });
    }
    lastProcessedUid = uid;
  }

  // More users remain when we hit the budget or filled the batch.
  const scanIncomplete = stoppedForBudget || usersSnap.size === USER_BATCH_LIMIT;
  if (scanIncomplete && lastProcessedUid) {
    await cursorRef.set({ lastProcessedUid, updatedAt: new Date().toISOString() });
  } else {
    // Full pass complete — restart from the top on the next invocation.
    await cursorRef.delete();
  }

  return ok({
    users_processed: runs.length,
    resumed_after: resumeAfterUid || null,
    scan_complete: !scanIncomplete,
    runs,
  });
}
