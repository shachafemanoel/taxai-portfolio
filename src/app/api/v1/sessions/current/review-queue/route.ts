import { toErrorResponse } from '@/lib/api/route-errors';
import { withTaxContext } from '@/lib/gateway/tax-context';
import { cacheResponse, successResponse } from '@/lib/middleware/mobile-response';
import { listSessionReviewQueue } from '@/lib/session/session-data-service';
import { ensureOpenTaxSessionForContext } from '@/lib/session/tax-session-service';

export const GET = withTaxContext(async (context) => {
  try {
    const session = await ensureOpenTaxSessionForContext(context);
    const items = await listSessionReviewQueue(context.userId, session.id);

    return cacheResponse(successResponse({ items, total: items.length }), 20, 5);
  } catch (error) {
    return toErrorResponse(error, 'Failed to load current session review queue');
  }
});
