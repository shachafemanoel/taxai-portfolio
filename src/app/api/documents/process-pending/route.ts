import { z } from 'zod';
import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { processAllPending } from '@/lib/documents/extraction-processor';

const requestSchema = z.object({
  /** Optional YYYY-MM period filter. Omit to process all pending documents across all periods. */
  period: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  /**
   * Whether to also reprocess documents already in `needs_review`.
   * Defaults to false — only processes `imported` documents.
   */
  reprocess_needs_review: z.boolean().optional().default(false),
  /** Max documents to process in this call. Default 100, max 500. */
  limit: z.number().int().min(1).max(500).optional().default(100),
});

/**
 * POST /api/documents/process-pending
 *
 * Queries all documents with status='imported' (and optionally 'needs_review')
 * and runs Gemini extraction on each one. Processes in parallel batches of 10.
 *
 * Body (all optional):
 *   { period: "2026-05", reprocess_needs_review: false, limit: 100 }
 *
 * Response:
 *   { success: true, data: { total, processed, failed, skipped, results: [...] } }
 *
 * This endpoint is safe to call repeatedly — already-processed documents
 * (status != 'imported') are not returned by listDocumentsByStatus and won't
 * be touched.
 */
export const POST = withTaxContextEnvelope(async (taxContext, req) => {
  const json = await req.json().catch(() => ({}));
  const { period, reprocess_needs_review, limit } = requestSchema.parse(json);

  const statuses = reprocess_needs_review
    ? (['imported', 'needs_review'] as const)
    : (['imported'] as const);

  return processAllPending(taxContext.userId, {
    statuses: [...statuses],
    period: period ?? null,
    limit,
    batchSize: 10,
  });
});
