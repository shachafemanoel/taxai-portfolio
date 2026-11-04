import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { getFirebaseAdminFirestore } from '@/lib/firebase/admin';
import { toMobileVatSession, periodToFirestoreId } from '@/lib/vat/vat-session-worker';
import { successResponse, errorResponse } from '@/lib/middleware/mobile-response';

// GET /api/mobile/vat/session?period=YYYY-MM/YYYY-MM
export const GET = withMobileApiAuth(async (req, user) => {
  const period = new URL(req.url).searchParams.get('period');
  if (!period) {
    return errorResponse('BAD_REQUEST', 'Missing period query param', null, 400);
  }

  const db = getFirebaseAdminFirestore();
  if (!db) {
    return errorResponse('INTERNAL_ERROR', 'Database not initialized', null, 500);
  }

  const periodId = periodToFirestoreId(period);
  const snap = await db.collection('users').doc(user.id).collection('vatSessions').doc(periodId).get();

  if (!snap.exists) {
    return errorResponse('NOT_FOUND', 'Session not found', null, 404);
  }

  return successResponse(toMobileVatSession({ ...snap.data(), period } as Parameters<typeof toMobileVatSession>[0]));
});
