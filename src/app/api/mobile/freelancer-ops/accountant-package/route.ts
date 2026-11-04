import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { logInternalError } from '@/lib/services/error-service';

export const GET = withMobileApiAuth(async (req, user) => {
  try {
    const { searchParams } = new URL(req.url);
    const { buildFreelancerOpsAccountantPackage } = await import('@/lib/freelancer-ops/accountant-package');
    return successResponse(
      await buildFreelancerOpsAccountantPackage(user.id, searchParams.get('period')),
    );
  } catch (error) {
    logInternalError('GET /api/mobile/freelancer-ops/accountant-package', error);
    return errorResponse('ACCOUNTANT_PACKAGE_FAILED', 'Failed to load accountant package', undefined, 500);
  }
});
