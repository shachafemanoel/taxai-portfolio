import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { mobileDocumentProcessMetadataSchema } from '@/lib/mobile/document-processing-schemas';
import { startMobileDocumentProcessing } from '@/lib/mobile/document-processing';
import { getMobileRequestId, hashUserId, logMobileApiEvent } from '@/lib/mobile/mobile-api-logger';

function formValue(formData: FormData, camelKey: string, snakeKey: string) {
  return String(formData.get(camelKey) || formData.get(snakeKey) || '').trim() || undefined;
}

export const POST = withMobileApiAuth(async (req, user) => {
  const requestId = getMobileRequestId(req);
  const formData = await req.formData().catch(() => null);
  if (!formData) {
    logMobileApiEvent('warn', 'document_process_invalid_multipart', {
      requestId,
      user: hashUserId(user.id),
    });
    return errorResponse('INVALID_REQUEST', 'Multipart form data is required', undefined, 400);
  }

  const fileEntry = formData.get('file');
  if (!(fileEntry instanceof File)) {
    logMobileApiEvent('warn', 'document_process_missing_file', {
      requestId,
      user: hashUserId(user.id),
    });
    return errorResponse('INVALID_REQUEST', 'A document file is required', undefined, 400);
  }

  const parsed = mobileDocumentProcessMetadataSchema.safeParse({
    sourceType: formValue(formData, 'sourceType', 'source_type') || 'ios_upload',
    taxSessionId: formValue(formData, 'taxSessionId', 'tax_session_id'),
    documentTypeHint: formValue(formData, 'documentTypeHint', 'document_type_hint'),
    ownerTaxId: formValue(formData, 'ownerTaxId', 'owner_tax_id'),
    sourceExternalId: formValue(formData, 'sourceExternalId', 'source_external_id'),
    gmailMessageId: formValue(formData, 'gmailMessageId', 'gmail_message_id'),
    gmailThreadId: formValue(formData, 'gmailThreadId', 'gmail_thread_id'),
    gmailAttachmentId: formValue(formData, 'gmailAttachmentId', 'gmail_attachment_id'),
  });

  if (!parsed.success) {
    logMobileApiEvent('warn', 'document_process_invalid_metadata', {
      requestId,
      user: hashUserId(user.id),
    });
    return errorResponse('INVALID_REQUEST', 'Invalid document metadata', parsed.error.flatten(), 422);
  }

  let result;
  try {
    result = await startMobileDocumentProcessing({
      userId: user.id,
      userName: user.name,
      accessToken: user.accessToken,
      file: fileEntry,
      metadata: parsed.data,
    });
  } catch (err) {
    logMobileApiEvent('error', 'document_process_start_failed', {
      requestId,
      user: hashUserId(user.id),
      error: err instanceof Error ? err.message : String(err),
    });
    return errorResponse('DOCUMENT_PROCESS_FAILED', 'Failed to start document processing', undefined, 500);
  }
  logMobileApiEvent('info', 'document_process_started', {
    requestId,
    user: hashUserId(user.id),
    scanJobId: result.scanJobId,
    sourceType: parsed.data.sourceType,
    mimeType: fileEntry.type,
    size: fileEntry.size,
  });

  return successResponse({
    ok: true,
    documentId: result.scanJobId,
    scanJobId: result.scanJobId,
    status: 'draft',
  });
});
