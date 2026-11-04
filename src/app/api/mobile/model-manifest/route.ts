import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { buildMobileModelManifest } from '@/lib/mobile/model-manifest';

export const GET = withMobileApiAuth(async () => {
  try {
    return successResponse(buildMobileModelManifest());
  } catch (err) {
    return errorResponse('MODEL_MANIFEST_FAILED', 'Failed to build model manifest', undefined, 500);
  }
});
