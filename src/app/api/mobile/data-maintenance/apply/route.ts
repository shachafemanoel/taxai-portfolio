import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { applyDataMaintenanceFixes, type AuditIssue } from '@/lib/mobile/data-maintenance';

export const POST = withMobileApiAuth(async (req, user) => {
  const body = await req.json().catch(() => ({})) as {
    confirmed?: boolean;
    issues?: AuditIssue[];
  };

  if (body.confirmed !== true) {
    return errorResponse('CONFIRMATION_REQUIRED', 'confirmed must be true to apply fixes', undefined, 400);
  }

  const issues: AuditIssue[] = Array.isArray(body.issues) ? body.issues : [];
  if (issues.length === 0) {
    return errorResponse('INVALID_REQUEST', 'issues array is required', undefined, 400);
  }

  // Only allow safe auto-fixable issues via this endpoint.
  const safeFixes = issues.filter((i) => i.safeAutoFixAvailable && !i.requiresConfirmation);
  const skippedUnsafe = issues.length - safeFixes.length;

  const result = await applyDataMaintenanceFixes(user.id, safeFixes.map((i) => i.recordId), safeFixes);

  return successResponse({
    ok: true,
    applied: result.applied,
    skipped: result.skipped + skippedUnsafe,
    message: `Applied ${result.applied} safe fixes. ${result.skipped + skippedUnsafe} issues require manual review.`,
  });
});
