import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { recalculateVatSession, toMobileVatSession } from '@/lib/vat/vat-session-worker';
import { successResponse, errorResponse } from '@/lib/middleware/mobile-response';

// POST /api/mobile/vat/session/recalculate?period=YYYY-MM/YYYY-MM
export const POST = withMobileApiAuth(async (req, user) => {
  const period = new URL(req.url).searchParams.get('period');
  if (!period) {
    return errorResponse('BAD_REQUEST', 'Missing period query param', null, 400);
  }

  const session = await recalculateVatSession(user.id, period);
  return successResponse(toMobileVatSession(session));
});
