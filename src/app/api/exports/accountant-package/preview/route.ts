import { withTaxContext } from '@/lib/gateway/tax-context';
import { toErrorResponse } from '@/lib/api/route-errors';
import { previewAccountantPackage } from '@/features/exports/accountant-package';
import { assertTaxSessionAccess } from '@/lib/session/tax-session-service';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';

export const GET = withTaxContext(async (taxContext, req) => {
  try {
    const url = new URL(req.url);
    const period = String(url.searchParams.get('period') ?? '').trim();
    const taxSessionId = String(url.searchParams.get('tax_session_id') ?? url.searchParams.get('taxSessionId') ?? '').trim() || undefined;
    if (!period) return errorResponse('INVALID_REQUEST', 'period is required', undefined, 400);
    if (taxSessionId) await assertTaxSessionAccess({ context: taxContext, taxSessionId });
    return successResponse(await previewAccountantPackage(taxContext.userId, { period, taxSessionId }));
  } catch (error) {
    return toErrorResponse(error, 'Failed to preview accountant package');
  }
});
