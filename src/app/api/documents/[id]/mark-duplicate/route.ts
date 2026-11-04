import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { httpError } from '@/lib/api/respond';
import { getDocument, updateDocument } from '@/lib/documents/document-repository';

export const POST = withTaxContextEnvelope(async (context, req, routeContext) => {
  const { id } = await routeContext!.params;
  const doc = await getDocument(context.userId, id);
  if (!doc) throw httpError('not_found', 'Document not found', 404);

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  return updateDocument(context.userId, id, {
    status: 'duplicate',
    duplicateStatus: 'duplicate',
    matchedDocumentId: body.matched_document_id ? String(body.matched_document_id) : undefined,
    notes: body.notes ? String(body.notes) : doc.notes,
  });
});
