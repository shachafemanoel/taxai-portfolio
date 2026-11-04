import { z } from 'zod';
import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { httpError } from '@/lib/api/respond';
import { ScanJobRepository } from '@/lib/invoice-processing/repositories/scan-job-repository';

const querySchema = z.object({
  scanJobId: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export const GET = withTaxContextEnvelope(async (context, req) => {
  const url = new URL(req.url);
  const parsed = querySchema.parse({
    scanJobId: url.searchParams.get('scanJobId') || undefined,
    limit: url.searchParams.get('limit') || undefined,
  });

  const repo = new ScanJobRepository();

  if (parsed.scanJobId) {
    const job = await repo.getById(context.userId, parsed.scanJobId);
    if (!job) {
      throw httpError('not_found', 'Document status not found', 404);
    }
    return {
      document: {
        id: job.id,
        status: job.status,
        source: job.source,
        filename: job.originalFileName,
        mimeType: job.mimeType,
        checksum: job.fileChecksum,
        confidence: job.normalizedInvoice?.confidence?.ocr ?? null,
        providerUsed: job.providerUsed,
        rawText: job.rawText,
        parsedFields: job.normalizedInvoice,
        reviewId: job.validationResult?.status === 'needs_review' ? `scanJob:${job.id}` : null,
        createdAt: job.createdAt.toISOString(),
        updatedAt: job.updatedAt.toISOString(),
      },
    };
  }

  const jobs = await repo.listRecent(context.userId, parsed.limit ?? 20);

  return {
    documents: jobs.map((job) => ({
      id: job.id,
      status: job.status,
      source: job.source,
      filename: job.originalFileName,
      createdAt: job.createdAt.toISOString(),
      updatedAt: job.updatedAt.toISOString(),
    })),
  };
});
