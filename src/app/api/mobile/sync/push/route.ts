import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { applyMobileSyncPush, mobileSyncPushSchema } from '@/lib/mobile/sync';
import { getMobileRequestId, hashUserId, logMobileApiEvent } from '@/lib/mobile/mobile-api-logger';

export const POST = withMobileApiAuth(async (req, user) => {
  const requestId = getMobileRequestId(req);
  const body = await req.json().catch(() => null);
  const parsed = mobileSyncPushSchema.safeParse(body);

  if (!parsed.success) {
    logMobileApiEvent('warn', 'sync_push_invalid_payload', {
      requestId,
      user: hashUserId(user.id),
    });
    return errorResponse('INVALID_REQUEST', 'Invalid sync push payload', parsed.error.flatten(), 400);
  }

  let data;
  try {
    data = await applyMobileSyncPush(user, parsed.data);
  } catch (err) {
    logMobileApiEvent('error', 'sync_push_failed', {
      requestId,
      user: hashUserId(user.id),
      error: err instanceof Error ? err.message : String(err),
    });
    return errorResponse('SYNC_PUSH_FAILED', 'Failed to apply sync push', undefined, 500);
  }
  logMobileApiEvent('info', 'sync_push_applied', {
    requestId,
    user: hashUserId(user.id),
    records: parsed.data.records.length,
    results: data.results.length,
  });
  return successResponse(data);
});
