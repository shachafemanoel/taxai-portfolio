import { z } from 'zod';
import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { extractAndPatch } from '@/lib/documents/extraction-processor';

const requestSchema = z.object({
  document_ids: z.array(z.string()).min(1).max(20),
});

/**
 * POST /api/documents/batch-extract
 * Body: { document_ids: string[] }
 *
 * Server-side Gemini extraction for specific document IDs.
 * Used by iOS when on-device Vision confidence < 0.85.
 * Max 20 per request — use /api/documents/process-pending for bulk processing.
 */
export const POST = withTaxContextEnvelope(async (taxContext, req) => {
  const json = await req.json();
  const { document_ids: documentIds } = requestSchema.parse(json);

  const results = await Promise.allSettled(
    documentIds.map((id) => extractAndPatch(taxContext.userId, id)),
  );

  const processed = results.filter((r) => r.status === 'fulfilled').length;
  const failed = results.filter((r) => r.status === 'rejected').length;

  return { processed, failed };
});
