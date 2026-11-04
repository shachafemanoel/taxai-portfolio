import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { getFirebaseAdminFirestore } from '@/lib/firebase/admin';
import { toMobileVatSession, periodToFirestoreId, firestoreIdToPeriod } from '@/lib/vat/vat-session-worker';
import { successResponse, errorResponse } from '@/lib/middleware/mobile-response';

export const GET = withMobileApiAuth(async (req, user, ctx) => {
  const params = ctx?.params instanceof Promise ? await ctx.params : ctx?.params;
  const rawPeriod = params?.period as string | undefined;
  if (!rawPeriod) {
    return errorResponse('BAD_REQUEST', 'Missing period', null, 400);
  }

  const displayPeriod = firestoreIdToPeriod(rawPeriod);
  const periodId = periodToFirestoreId(rawPeriod);

  const db = getFirebaseAdminFirestore();
  if (!db) {
    return errorResponse('INTERNAL_ERROR', 'Database not initialized', null, 500);
  }

  const snap = await db.collection('users').doc(user.id).collection('vatSessions').doc(periodId).get();

  if (!snap.exists) {
    return errorResponse('NOT_FOUND', 'Session not found', null, 404);
  }

  return successResponse(toMobileVatSession({ ...snap.data(), period: displayPeriod } as Parameters<typeof toMobileVatSession>[0]));
});
