import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { mapScanJobToMobilePreview } from '@/lib/mobile/document-processing';
import { ScanJobRepository } from '@/lib/invoice-processing/repositories/scan-job-repository';
import { getMobileRequestId, hashUserId, logMobileApiEvent } from '@/lib/mobile/mobile-api-logger';

export const GET = withMobileApiAuth(async (req, user, ctx) => {
  const requestId = getMobileRequestId(req);
  const params = await ctx?.params;
  const documentId = typeof params?.documentId === 'string' ? params.documentId : '';
  if (!documentId) {
    logMobileApiEvent('warn', 'document_status_missing_id', {
      requestId,
      user: hashUserId(user.id),
    });
    return errorResponse('INVALID_REQUEST', 'Missing document id', undefined, 400);
  }

  const job = await new ScanJobRepository().getById(user.id, documentId);
  if (!job) {
    logMobileApiEvent('warn', 'document_status_not_found', {
      requestId,
      user: hashUserId(user.id),
      documentId,
    });
    return errorResponse('NOT_FOUND', 'Document was not found', undefined, 404);
  }
  logMobileApiEvent('info', 'document_status_loaded', {
    requestId,
    user: hashUserId(user.id),
    documentId,
    status: job.status,
    linkedRecordId: job.linkedRecordId,
  });

  return successResponse(mapScanJobToMobilePreview(job));
});
