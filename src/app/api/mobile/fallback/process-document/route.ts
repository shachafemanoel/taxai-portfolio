import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { processDocument } from '@/lib/services/invoice-pipeline';

export const POST = withMobileApiAuth(async (req, user) => {
  const formData = await req.formData().catch(() => null);
  if (!formData) {
    return errorResponse('INVALID_REQUEST', 'Multipart form data is required', undefined, 400);
  }

  const fileEntry = formData.get('file');
  if (!(fileEntry instanceof File)) {
    return errorResponse('INVALID_REQUEST', 'A document file is required', undefined, 400);
  }

  const sessionId = String(formData.get('taxSessionId') || '').trim() || undefined;

  let result;
  try {
    result = await processDocument({
      source: 'upload',
      file: fileEntry,
      userId: user.id,
      sessionId,
      accessToken: user.accessToken,
      userName: user.name,
    });
  } catch (err) {
    return errorResponse(
      'DOCUMENT_PROCESS_FAILED',
      err instanceof Error ? err.message : 'Failed to process document',
      undefined,
      500,
    );
  }

  const normalized = {
    scanJobId: result.scanJobId ?? null,
    status: result.status,
    sourceFileUrl: 'sourceFileUrl' in result ? result.sourceFileUrl ?? null : null,
    originalFileName: 'originalFileName' in result ? result.originalFileName ?? null : null,
    mimeType: 'mimeType' in result ? result.mimeType ?? null : null,
    data: 'data' in result ? result.data : null,
    type: 'type' in result ? result.type : null,
    resolvedKind: 'resolvedKind' in result ? result.resolvedKind : null,
    linkedRecordId: 'linkedRecordId' in result ? result.linkedRecordId : null,
    linkedRecordType: 'linkedRecordType' in result ? result.linkedRecordType : null,
    error: 'error' in result ? result.error : null,
    duplicate: result.status === 'duplicate',
    duplicateWarning: 'duplicateWarning' in result ? result.duplicateWarning : null,
    warnings: 'warnings' in result ? result.warnings : [],
  };

  return successResponse({
    fallback: true,
    result: normalized,
  });
});
