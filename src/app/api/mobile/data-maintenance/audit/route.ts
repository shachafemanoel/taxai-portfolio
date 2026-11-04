import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { runDataMaintenanceAudit } from '@/lib/mobile/data-maintenance';

// Dry-run audit — never mutates data.
export const GET = withMobileApiAuth(async (_req, user) => {
  try {
    const result = await runDataMaintenanceAudit(user.id);
    return successResponse(result);
  } catch (e) {
    console.error('[data-maintenance/audit]', e);
    return errorResponse('SERVER_ERROR', 'Audit failed', undefined, 500);
  }
});
