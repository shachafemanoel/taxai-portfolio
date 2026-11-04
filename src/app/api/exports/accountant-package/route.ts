import { withTaxContext } from '@/lib/gateway/tax-context';
import { toErrorResponse } from '@/lib/api/route-errors';
import { createAccountantPackage } from '@/features/exports/export-service';
import { assertTaxSessionAccess } from '@/lib/session/tax-session-service';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { normalizeAccountantPackageRequest } from '@/features/exports/accountant-package-core';

export const POST = withTaxContext(async (taxContext, req) => {
  try {
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const { period, taxSessionId, mode, destinations } = normalizeAccountantPackageRequest(body);

    if (!period) {
      return errorResponse('INVALID_REQUEST', 'period is required', undefined, 400);
    }
    if (destinations.length === 0) return errorResponse('INVALID_REQUEST', 'At least one destination is required', undefined, 400);
    if (taxSessionId) await assertTaxSessionAccess({ context: taxContext, taxSessionId });

    const exportJob = await createAccountantPackage(taxContext.userId, {
      period,
      taxSessionId,
      mode,
      destinations,
    });
    return successResponse(exportJob, 202);
  } catch (error) {
    return toErrorResponse(error, 'Failed to create accountant package');
  }
});
