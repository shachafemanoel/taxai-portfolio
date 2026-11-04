import { withTaxContext } from '@/lib/gateway/tax-context';
import { assertTaxSessionAccess, updateTaxSessionStatusForContext } from '@/lib/session/tax-session-service';
import { canTransitionSessionStatus } from '@/lib/session/session-status-policy';
import { toErrorResponse } from '@/lib/api/route-errors';
import { cacheResponse, errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import type { TaxSessionStatus } from '@/lib/types/domain';

function sessionId(req: Request) {
  return new URL(req.url).pathname.split('/')[3] ?? '';
}

export const GET = withTaxContext(async (context, req) => {
  try {
    const id = sessionId(req);
    if (!id) return errorResponse('INVALID_REQUEST', 'Session ID is required', undefined, 400);

    const session = await assertTaxSessionAccess({ context, taxSessionId: id });
    return cacheResponse(successResponse({ session }), 120); // 2 min — detail rarely changes
  } catch (error) {
    return toErrorResponse(error, 'Failed to load session');
  }
});

/**
 * PATCH /api/sessions/[id]
 * Transitions a session to a new status via session-status-policy.
 */
export const PATCH = withTaxContext(async (context, req) => {
  try {
    const id = sessionId(req);
    if (!id) return errorResponse('INVALID_REQUEST', 'Session ID is required', undefined, 400);

    const body = await req.json().catch(() => ({})) as { status?: unknown };
    const newStatus = body.status as TaxSessionStatus | undefined;
    if (!newStatus) return errorResponse('INVALID_REQUEST', 'status is required', undefined, 400);

    const session = await assertTaxSessionAccess({ context, taxSessionId: id });

    if (!canTransitionSessionStatus(session.status, newStatus)) {
      return errorResponse(
        'INVALID_TRANSITION',
        `Cannot transition from "${session.status}" to "${newStatus}"`,
        undefined,
        422,
      );
    }

    const updated = await updateTaxSessionStatusForContext(context, id, newStatus);
    return successResponse({ session: updated });
  } catch (error) {
    return toErrorResponse(error, 'Failed to update session status');
  }
});
