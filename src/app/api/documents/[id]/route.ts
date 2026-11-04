import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { httpError } from '@/lib/api/respond';
import { getDocument, updateDocument } from '@/lib/documents/document-repository';

const EDITABLE_FIELDS = [
  'documentType', 'documentNumber', 'relatedDocumentNumber', 'issuedAt',
  'issuerName', 'issuerTaxId', 'receiverName', 'receiverTaxId',
  'subtotal', 'vatRate', 'vatAmount', 'total', 'currency',
  'withholdingTaxRate', 'withholdingTaxAmount', 'netPayment', 'notes',
];

// GET /api/documents/[id]
export const GET = withTaxContextEnvelope(async (context, _req, routeContext) => {
  const { id } = await routeContext!.params;
  const doc = await getDocument(context.userId, id);
  if (!doc) throw httpError('not_found', 'Document not found', 404);
  return doc;
});

// PATCH /api/documents/[id] — user-driven field corrections
export const PATCH = withTaxContextEnvelope(async (context, req, routeContext) => {
  const { id } = await routeContext!.params;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  const patch: Record<string, unknown> = { extractionSource: 'manual' };
  for (const key of EDITABLE_FIELDS) {
    if (key in body) patch[key] = body[key];
  }

  if (Object.keys(patch).length <= 1) {
    throw httpError('validation_error', 'No valid fields to update', 400);
  }

  return updateDocument(context.userId, id, patch);
});
