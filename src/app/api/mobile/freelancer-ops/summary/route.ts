import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { logInternalError } from '@/lib/services/error-service';

export const GET = withMobileApiAuth(async (_req, user) => {
  try {
    const { buildFreelancerOpsSummary } = await import('@/lib/freelancer-ops/summary');
    return successResponse(await buildFreelancerOpsSummary(user.id));
  } catch (error) {
    logInternalError('GET /api/mobile/freelancer-ops/summary', error);
    return errorResponse('FREELANCER_OPS_SUMMARY_FAILED', 'Failed to load freelancer ops summary', undefined, 500);
  }
});
