import { withTaxContext } from '@/lib/gateway/tax-context';
import { assertTaxSessionAccess } from '@/lib/session/tax-session-service';
import {
  getSessionDocumentCounts,
  getSessionImportStatus,
  listSessionAgentRuns,
  listSessionReviewQueue,
} from '@/lib/session/session-data-service';
import { toErrorResponse } from '@/lib/api/route-errors';
import { cacheResponse, errorResponse, successResponse } from '@/lib/middleware/mobile-response';

/**
 * GET /api/sessions/[id]/summary
 * Detailed session summary: counts, import status, latest agent run.
 * All sub-queries run in parallel.
 */
export const GET = withTaxContext(async (context, req) => {
  try {
    const id = new URL(req.url).pathname.split('/')[3];
    if (!id) return errorResponse('INVALID_REQUEST', 'Session ID is required', undefined, 400);

    const session = await assertTaxSessionAccess({ context, taxSessionId: id });

    const [counts, reviewQueue, importStatus, agentRuns] = await Promise.all([
      getSessionDocumentCounts(context.userId, id),
      listSessionReviewQueue(context.userId, id),
      getSessionImportStatus(context.userId, id),
      listSessionAgentRuns(context.userId, id),
    ]);

    return cacheResponse(
      successResponse({
        session,
        counts: {
          invoices: counts.invoices,
          expenses: counts.expenses,
          scanJobs: counts.scanJobs,
          reviewQueue: reviewQueue.length,
        },
        importStatus,
        latestAgentRun: agentRuns[0] ?? null,
      }),
      30, 10,
    );
  } catch (error) {
    return toErrorResponse(error, 'Failed to get session summary');
  }
});
