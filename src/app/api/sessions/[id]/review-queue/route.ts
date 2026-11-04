import { withTaxContext } from '@/lib/gateway/tax-context';
import { toErrorResponse } from '@/lib/api/route-errors';
import { assertTaxSessionAccess } from '@/lib/session/tax-session-service';
import { listSessionReviewQueue } from '@/lib/session/session-data-service';
import { cacheResponse, errorResponse, successResponse } from '@/lib/middleware/mobile-response';

/**
 * GET /api/sessions/[id]/review-queue
 * Returns review items for the given TaxSession.
 */
export const GET = withTaxContext(async (context, req) => {
  try {
    const id = new URL(req.url).pathname.split('/')[3];
    if (!id) return errorResponse('INVALID_REQUEST', 'Session ID is required', undefined, 400);

    await assertTaxSessionAccess({ context, taxSessionId: id });

    const items = await listSessionReviewQueue(context.userId, id);

    return cacheResponse(
      successResponse({ items, total: items.length }),
      20, 5,
    );
  } catch (error) {
    return toErrorResponse(error, 'Failed to load session review queue');
  }
});
