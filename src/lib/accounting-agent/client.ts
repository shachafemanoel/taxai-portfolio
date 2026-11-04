import { google } from 'googleapis';
import { z } from 'zod';

const fieldEvidenceSchema = z.object({
  field_name: z.string().min(1),
  value: z.string(),
  source_label: z.string().min(1),
  confidence: z.number().min(0).max(1),
});

const transactionCandidateSchema = z.object({
  transaction_id: z.string().min(1),
  amount_minor: z.number().int().safe(),
  currency: z.string().length(3),
  booking_date: z.string(),
  reference: z.string().optional().nullable(),
});

export const accountingProposalInputSchema = z.object({
  request_id: z.string().min(1),
  document_id: z.string().optional().nullable(),
  evidence: z.array(fieldEvidenceSchema).max(100).default([]),
  transaction_candidates: z.array(transactionCandidateSchema).max(50).default([]),
  missing_document_hints: z.array(z.string().max(200)).max(50).default([]),
  tax_readiness: z.object({
    period: z.string().regex(/^\d{4}-\d{2}(\/\d{4}-\d{2})?$/),
    ready: z.boolean(),
    blocking_reasons: z.array(z.string().max(100)).max(50).default([]),
  }).optional().nullable(),
  income_minor: z.number().int().safe().default(0),
  expense_minor: z.number().int().safe().default(0),
});

const accountingProposalSchema = z.object({
  status: z.enum(['proposal', 'needs_input', 'typed_failure']),
  summary_he: z.string(),
  proposed_fields: z.array(z.object({
    field_name: z.string(),
    proposed_value: z.string(),
    evidence_labels: z.array(z.string()),
    confidence: z.number().min(0).max(1),
  })).default([]),
  conflicts: z.array(z.string()).default([]),
  proposed_actions: z.array(z.object({
    action: z.enum(['review_field', 'match_transaction', 'request_document', 'review_period']),
    target_id: z.string().optional().nullable(),
    explanation: z.string(),
    confidence: z.number().min(0).max(1),
  })).default([]),
  error_code: z.string().optional().nullable(),
});

export type AccountingProposalInput = z.infer<typeof accountingProposalInputSchema>;

export async function requestAccountingProposal(input: AccountingProposalInput) {
  const baseURL = process.env.ACCOUNTING_AGENT_URL?.replace(/\/$/, '');
  if (!baseURL) throw new Error('ACCOUNTING_AGENT_NOT_CONFIGURED');

  const auth = new google.auth.GoogleAuth();
  const client = await auth.getIdTokenClient(baseURL);
  const response = await client.request({
    url: `${baseURL}/propose`,
    method: 'POST',
    data: input,
    timeout: 30_000,
    headers: { 'content-type': 'application/json' },
  });
  return accountingProposalSchema.parse(response.data);
}
