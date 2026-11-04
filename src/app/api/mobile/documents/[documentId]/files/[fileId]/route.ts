import { z } from 'zod';
import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { loadRelatedFile, updateRelatedFile } from '@/lib/mobile/related-file-service';
import { toMobileRelatedFile } from '@/lib/documents/related-files';

const PatchSchema = z.object({
  role: z.enum(['tax_document', 'payment_receipt', 'withholding_certificate', 'supporting', 'unknown']).optional(),
  isPrimary: z.boolean().optional(),
});

async function ids(ctx?: { params: Promise<Record<string, string | string[]>> }) {
  const params = await ctx?.params;
  return {
    documentId: typeof params?.documentId === 'string' ? decodeURIComponent(params.documentId) : '',
    fileId: typeof params?.fileId === 'string' ? decodeURIComponent(params.fileId) : '',
  };
}

export const GET = withMobileApiAuth(async (_req, user, ctx) => {
  const { documentId, fileId } = await ids(ctx);
  if (!documentId || !fileId) return errorResponse('INVALID_REQUEST', 'Missing document or file id', undefined, 400);
  const loaded = await loadRelatedFile({ userId: user.id, documentId, fileId });
  if (!loaded) return errorResponse('NOT_FOUND', 'File not found', undefined, 404);
  const mustDownload = loaded.file.mimeType === 'text/html' || loaded.file.mimeType === 'application/octet-stream';
  return new Response(new Uint8Array(loaded.buffer), {
    headers: {
      'Content-Type': loaded.file.mimeType || 'application/octet-stream',
      'Content-Disposition': `${mustDownload ? 'attachment' : 'inline'}; filename="${loaded.file.originalFileName.replace(/["\r\n]/g, '_')}"`,
      'X-Content-Type-Options': 'nosniff',
      ...(mustDownload ? { 'Content-Security-Policy': "default-src 'none'; sandbox" } : {}),
      'Cache-Control': 'private, max-age=300',
    },
  });
});

export const PATCH = withMobileApiAuth(async (req, user, ctx) => {
  const { documentId, fileId } = await ids(ctx);
  if (!documentId || !fileId) return errorResponse('INVALID_REQUEST', 'Missing document or file id', undefined, 400);
  const parsed = PatchSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success || (parsed.data.role == null && parsed.data.isPrimary == null)) {
    return errorResponse('INVALID_REQUEST', 'Invalid file update', parsed.success ? undefined : parsed.error.flatten(), 422);
  }
  const file = await updateRelatedFile({ userId: user.id, documentId, fileId, ...parsed.data });
  if (!file) return errorResponse('NOT_FOUND', 'File not found', undefined, 404);
  return successResponse({ file: toMobileRelatedFile(file, documentId) });
});
