import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { getSettingsFirebase, upsertSettingsFirebase } from '@/lib/firebase/app-data';
import { logInternalError } from '@/lib/services/error-service';
import {
  normalizeFreelancerOpsProfile,
  serializeFreelancerOpsProfilePayload,
} from '@/lib/freelancer-ops/profile';
import { normalizeSettingsRecord } from '@/lib/settings/normalize';

export const GET = withMobileApiAuth(async (_req, user) => {
  try {
    const settings = normalizeSettingsRecord(
      (await getSettingsFirebase(user.id)) as Record<string, unknown> | null,
    );
    return successResponse(normalizeFreelancerOpsProfile(settings));
  } catch (error) {
    logInternalError('GET /api/mobile/freelancer-ops/profile', error);
    return errorResponse('FREELANCER_OPS_PROFILE_FAILED', 'Failed to load freelancer ops profile', undefined, 500);
  }
});

export const PUT = withMobileApiAuth(async (req, user) => {
  try {
    const payload = serializeFreelancerOpsProfilePayload(await req.json());
    const settings = await upsertSettingsFirebase(user.id, payload);
    return successResponse(normalizeFreelancerOpsProfile(settings as Record<string, unknown>));
  } catch (error) {
    logInternalError('PUT /api/mobile/freelancer-ops/profile', error);
    return errorResponse('FREELANCER_OPS_PROFILE_UPDATE_FAILED', 'Failed to update freelancer ops profile', undefined, 500);
  }
});
