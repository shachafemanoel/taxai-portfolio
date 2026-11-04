import { z } from 'zod';
import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { ensureOpenTaxSessionForContext } from '@/lib/session/tax-session-service';
import { getDocumentWorkspace } from '@/lib/session/document-workspace-service';
import { logInternalError, toClientErrorPayload } from '@/lib/services/error-service';
import { getMobileRequestId, hashUserId, logMobileApiEvent } from '@/lib/mobile/mobile-api-logger';

const QuerySchema = z.object({
  sessionId: z.string().trim().optional(),
});

export const GET = withMobileApiAuth(async (req, user) => {
  const requestId = getMobileRequestId(req);
  try {
    const url = new URL(req.url);
    const parsed = QuerySchema.safeParse({
      sessionId: url.searchParams.get('session_id') || url.searchParams.get('sessionId') || undefined,
    });
    if (!parsed.success) {
      logMobileApiEvent('warn', 'document_workspace_invalid_query', {
        requestId,
        user: hashUserId(user.id),
      });
      return errorResponse('INVALID_REQUEST', 'Invalid workspace query', parsed.error.flatten(), 422);
    }

    const session = await ensureOpenTaxSessionForContext(
      { userId: user.id, business: { businessId: user.id, country: 'IL' } },
      { taxSessionId: parsed.data.sessionId },
    );
    const workspace = await getDocumentWorkspace(user.id, session.id);
    logMobileApiEvent('info', 'document_workspace_loaded', {
      requestId,
      user: hashUserId(user.id),
      taxSessionId: session.id,
      documents: workspace.documents.length,
      reviewQueue: workspace.counts.reviewQueue,
      scanJobs: workspace.counts.scanJobs,
    });

    return successResponse({
      taxSessionId: session.id,
      ...workspace,
    });
  } catch (error) {
    logInternalError('GET /api/mobile/documents/workspace', error);
    logMobileApiEvent('error', 'document_workspace_failed', {
      requestId,
      user: hashUserId(user.id),
      error: error instanceof Error ? error.message : String(error),
    });
    const clientError = toClientErrorPayload(error, 'Failed to load mobile document workspace');
    return errorResponse(
      clientError.status === 400 ? 'VALIDATION_FAILED' : 'INTERNAL_ERROR',
      clientError.message,
      undefined,
      clientError.status,
    );
  }
});
