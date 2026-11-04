import { z } from 'zod';
import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { buildMobileSyncPull, MobileSyncInputError } from '@/lib/mobile/sync';

const querySchema = z.object({
  since: z.string().optional(),
});

export const GET = withMobileApiAuth(async (req, user) => {
  const url = new URL(req.url);
  const parsed = querySchema.safeParse({
    since: url.searchParams.get('since') || undefined,
  });

  if (!parsed.success) {
    return errorResponse('INVALID_REQUEST', 'Invalid sync pull query', parsed.error.flatten(), 400);
  }

  // Deprecation notice: iOS clients should use /api/mobile/sync/pull-v2 instead.
  // This endpoint will be removed after 2026-08-20.
  console.warn('[DEPRECATED] GET /api/mobile/sync/pull used by userId:', user.id, '— migrate to pull-v2');

  try {
    const data = await buildMobileSyncPull(user, parsed.data.since ?? null);
    const response = successResponse(data);
    response.headers.set('Deprecation', 'true');
    response.headers.set('Sunset', 'Wed, 20 Aug 2026 00:00:00 GMT');
    response.headers.set('Link', '</api/mobile/sync/pull-v2>; rel="successor-version"');
    return response;
  } catch (err) {
    if (err instanceof MobileSyncInputError) {
      return errorResponse(err.code, err.message, undefined, 422);
    }
    return errorResponse('SYNC_PULL_FAILED', 'Failed to build sync pull', undefined, 500);
  }
});
