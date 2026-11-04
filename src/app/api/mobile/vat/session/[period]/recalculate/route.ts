import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { recalculateVatSession, toMobileVatSession, firestoreIdToPeriod } from '@/lib/vat/vat-session-worker';
import { successResponse, errorResponse } from '@/lib/middleware/mobile-response';

export const POST = withMobileApiAuth(async (req, user, ctx) => {
  const params = ctx?.params instanceof Promise ? await ctx.params : ctx?.params;
  const rawPeriod = params?.period as string | undefined;
  if (!rawPeriod) {
    return errorResponse('BAD_REQUEST', 'Missing period', null, 400);
  }

  const displayPeriod = firestoreIdToPeriod(rawPeriod);
  const session = await recalculateVatSession(user.id, displayPeriod);
  return successResponse(toMobileVatSession(session));
});
