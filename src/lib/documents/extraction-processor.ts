import { getDocument, listDocumentsByStatus, updateDocument } from './document-repository';
import { downloadBufferFromFirebaseStorage } from '@/lib/firebase/storage';
import { documentInvoiceExtractionFlow } from '@/lib/ai/workflows/document-extraction.flow';
import { shouldNeedsReview } from './document-record';
import type { DocumentRecord, DocumentStatus } from './document-record';

export interface ExtractionResult {
  documentId: string;
  status: 'ok' | 'skipped' | 'failed';
  error?: string;
}

export interface ProcessPendingResult {
  total: number;
  processed: number;
  failed: number;
  skipped: number;
  results: ExtractionResult[];
}

/** Download, extract, and patch a single document. Throws on unrecoverable error. */
export async function extractAndPatch(userId: string, docId: string): Promise<void> {
  const doc = await getDocument(userId, docId);
  if (!doc) throw new Error(`Document ${docId} not found`);

  if (!doc.filePath) throw new Error(`Document ${docId} has no filePath — cannot download`);

  const buffer = await downloadBufferFromFirebaseStorage(doc.filePath);
  if (!buffer) throw new Error(`File not found in Storage: ${doc.filePath}`);

  const base64Data = buffer.toString('base64');

  const extracted = await documentInvoiceExtractionFlow({
    text: '',
    emailSubject: doc.fileName,
    senderContext: doc.senderEmail ?? undefined,
    documents: [
      {
        base64Data,
        mimeType: 'application/pdf',
        filename: doc.fileName,
      },
    ],
  });

  const patch: Partial<Omit<DocumentRecord, 'id' | 'userId' | 'createdAt'>> = {
    extractionSource: 'gemini',
    documentNumber: extracted.invoiceNumber ?? doc.documentNumber,
    issuedAt: extracted.date ?? doc.issuedAt,
    issuerName: extracted.senderName ?? doc.issuerName,
    issuerTaxId: extracted.senderTaxId ?? doc.issuerTaxId,
    subtotal: extracted.amount ?? doc.subtotal,
    vatAmount: extracted.vat ?? doc.vatAmount,
    total: extracted.totalAmount ?? doc.total,
    withholdingTaxAmount: extracted.withholdingTax ?? doc.withholdingTaxAmount,
  };

  // Determine final status from extraction quality
  const merged = { ...doc, ...patch };
  patch.status = shouldNeedsReview(merged) ? 'needs_review' : 'parsed';

  await updateDocument(userId, docId, patch);
}

/**
 * Query all documents with the given statuses and run Gemini extraction on them.
 * Processes in parallel batches of `batchSize` (default 10).
 *
 * @param statuses  - Which statuses to target. Defaults to ['imported'].
 * @param period    - Optional YYYY-MM filter.
 * @param limit     - Max documents to process per call (default 100).
 * @param batchSize - Parallel extraction concurrency (default 10).
 */
export async function processAllPending(
  userId: string,
  options: {
    statuses?: DocumentStatus[];
    period?: string | null;
    limit?: number;
    batchSize?: number;
  } = {},
): Promise<ProcessPendingResult> {
  const {
    statuses = ['imported'],
    period = null,
    limit = 100,
    batchSize = 10,
  } = options;

  // Collect documents across all requested statuses
  const docArrays = await Promise.all(
    statuses.map((s) => listDocumentsByStatus(userId, s, period, limit)),
  );
  const docs = docArrays.flat().slice(0, limit);

  const results: ExtractionResult[] = [];

  // Process in parallel batches
  for (let i = 0; i < docs.length; i += batchSize) {
    const batch = docs.slice(i, i + batchSize);
    const settled = await Promise.allSettled(
      batch.map((doc) => extractAndPatch(userId, doc.id)),
    );

    for (let j = 0; j < batch.length; j++) {
      const doc = batch[j];
      const outcome = settled[j];
      if (outcome.status === 'fulfilled') {
        results.push({ documentId: doc.id, status: 'ok' });
      } else {
        results.push({
          documentId: doc.id,
          status: 'failed',
          error: outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason),
        });
      }
    }
  }

  return {
    total: docs.length,
    processed: results.filter((r) => r.status === 'ok').length,
    failed: results.filter((r) => r.status === 'failed').length,
    skipped: results.filter((r) => r.status === 'skipped').length,
    results,
  };
}
