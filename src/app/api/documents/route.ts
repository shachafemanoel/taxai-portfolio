import { z } from 'zod';
import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { intakeAgent } from '@/agents/intake/intake.agent';
import { listDocuments } from '@/lib/documents/document-repository';
import type { DocumentStatus } from '@/lib/documents/document-record';

const VALID_STATUSES = new Set<DocumentStatus>([
  'imported', 'parsed', 'needs_review', 'approved', 'duplicate', 'excluded', 'exported',
]);

// GET /api/documents?period=YYYY-MM&status=imported — list DocumentRecords
export const GET = withTaxContextEnvelope(async (taxContext, req) => {
  const url = new URL(req.url);
  const period = url.searchParams.get('period') ?? undefined;
  const rawStatus = url.searchParams.get('status');
  const status = rawStatus && VALID_STATUSES.has(rawStatus as DocumentStatus)
    ? (rawStatus as DocumentStatus)
    : null;

  return listDocuments(taxContext.userId, period, status);
});

const intakeSchema = z.object({
  scanJobId: z.string(),
  taxSessionId: z.string().optional(),
});

export const POST = withTaxContextEnvelope(async (taxContext, req) => {
  const json = await req.json();
  const parsed = intakeSchema.parse(json);

  return intakeAgent.run(
    {
      scanJobId: parsed.scanJobId,
      taxSessionId: parsed.taxSessionId,
    },
    {
      taxContext,
      traceId: taxContext.requestId,
      triggerSource: 'http',
    },
  );
});
