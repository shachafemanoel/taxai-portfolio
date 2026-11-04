import { withTaxContext } from '@/lib/gateway/tax-context';
import { toErrorResponse } from '@/lib/api/route-errors';
import { assertTaxSessionAccess } from '@/lib/session/tax-session-service';
import { getDocumentWorkspace } from '@/lib/session/document-workspace-service';
import { cacheResponse, errorResponse, successResponse } from '@/lib/middleware/mobile-response';

export const GET = withTaxContext(async (context, req) => {
  try {
    const id = new URL(req.url).pathname.split('/')[3];
    if (!id) return errorResponse('INVALID_REQUEST', 'Session ID is required', undefined, 400);

    await assertTaxSessionAccess({ context, taxSessionId: id });
    const workspace = await getDocumentWorkspace(context.userId, id);

    return cacheResponse(successResponse(workspace), 15, 5);
  } catch (error) {
    return toErrorResponse(error, 'Failed to load document workspace');
  }
});
