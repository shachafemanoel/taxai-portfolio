import { z } from 'genkit';
import { ai, GEMINI_FLASH } from '../genkit';
import { normalizeIsraeliVatLine } from '@/lib/vat/normalize-vat-amounts';

const QuickExtractSchema = z.object({
  invoiceNumber: z.string().nullable().optional().describe('Invoice or receipt number if found in this source.'),
  amount: z.number().nullable().optional().describe('Subtotal before VAT if found in this source.'),
  vat: z.number().nullable().optional().describe('VAT amount if found in this source.'),
  totalAmount: z.number().nullable().optional().describe('Total amount including VAT if found in this source.'),
  taxId: z.string().nullable().optional().describe('Israeli tax ID if found in this source.'),
  date: z.string().nullable().optional().describe('Document date if found in this source.'),
  merchantName: z.string().nullable().optional().describe('Business or merchant name if found in this source.'),
  currency: z.string().nullable().optional().describe('Detected currency if found in this source.'),
});

const EvidenceSourceSchema = z.object({
  sourceType: z
    .enum(['record_content', 'drive_file', 'gmail_message', 'gmail_thread', 'gmail_related', 'scan_job_file'])
    .describe('Where this evidence came from.'),
  label: z.string().describe('Human-readable label for the evidence source.'),
  text: z.string().describe('Raw OCR, attachment, or email body text excerpt from this source.'),
  quickExtract: QuickExtractSchema.optional().describe('Deterministic field hints already parsed from this source.'),
});

const CurrentRecordSchema = z.object({
  invoiceNumber: z.string().nullable().optional().describe('Currently stored invoice number, if any.'),
  amount: z.number().nullable().optional().describe('Currently stored subtotal before VAT.'),
  vat: z.number().nullable().optional().describe('Currently stored VAT amount.'),
  totalAmount: z.number().nullable().optional().describe('Currently stored total amount.'),
  taxId: z.string().nullable().optional().describe('Currently stored supplier or sender tax ID.'),
  date: z.string().nullable().optional().describe('Currently stored record date.'),
});

const RecordHintsSchema = z.object({
  title: z.string().nullable().optional().describe('UI title or merchant title for the record.'),
  senderEmail: z.string().nullable().optional().describe('Sender email clue when available.'),
  recordDate: z.string().nullable().optional().describe('Record date or document date clue when available.'),
});

const ValidationFindingSchema = z.object({
  code: z.string().describe('Validation finding code.'),
  field: z.string().nullable().optional().describe('Field name that failed validation.'),
  message: z.string().describe('Human-readable explanation for the failing field.'),
  fixability: z
    .enum(['auto_fixable', 'manual_review', 'blocking'])
    .describe('How the caller classified the finding.'),
});

export const FixMissingFieldsInputSchema = z.object({
  contentRaw: z.string().describe('Existing raw OCR text stored on the record.'),
  isExpense: z.boolean().describe('True when the document is an expense or supplier document.'),
  current: CurrentRecordSchema.optional().describe('The current stored field values.'),
  recordHints: RecordHintsSchema.optional().describe('Metadata clues about the record.'),
  evidence: z.array(EvidenceSourceSchema).optional().describe('Evidence sources gathered from Gmail and files.'),
  validationFindings: z
    .array(ValidationFindingSchema)
    .optional()
    .describe('Current validation findings. Return only a patch for the failing fields.'),
});

export const FixMissingFieldsOutputSchema = z.object({
  invoiceNumber: z.string().nullable().optional().describe('The document or invoice number if supported by evidence.'),
  totalAmount: z.number().nullable().optional().describe('Total amount including VAT.'),
  amount: z.number().nullable().optional().describe('Subtotal before VAT.'),
  vat: z.number().nullable().optional().describe('VAT amount.'),
  date: z.string().nullable().optional().describe('Transaction or invoice date in YYYY-MM-DD format.'),
  taxId: z.string().nullable().optional().describe('Supplier or sender Israeli tax ID when clearly supported.'),
  merchantName: z.string().nullable().optional().describe('Business or merchant name for the document.'),
  branch: z.string().nullable().optional().describe('Branch or location if present on the document.'),
  address: z.string().nullable().optional().describe('Business address if present on the document.'),
  documentType: z
    .enum(['tax_invoice', 'receipt', 'tax_invoice_receipt', 'other'])
    .nullable()
    .optional()
    .describe('Detected Israeli document type.'),
  paymentMethod: z.string().nullable().optional().describe('Payment method, normalized when possible.'),
  cardLastFour: z.string().nullable().optional().describe('Last four digits of the payment card if present.'),
  installments: z.number().nullable().optional().describe('Number of installments if present.'),
  category: z.string().nullable().optional().describe('Likely accounting category if evidence supports it.'),
  confidence: z.number().nullable().optional().describe('Overall confidence from 0 to 1 for the extracted result.'),
  evidenceSummary: z.string().nullable().optional().describe('Short explanation of which evidence was used.'),
  sourceLabels: z.array(z.string()).nullable().optional().describe('Evidence labels that directly supported the output.'),
});

export type FixMissingFieldsInput = z.infer<typeof FixMissingFieldsInputSchema>;
export type FixMissingFieldsOutput = z.infer<typeof FixMissingFieldsOutputSchema>;

function normalizeTaxId(value: string | null | undefined) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length >= 8 && digits.length <= 10) return digits;
  return trimmed;
}

function normalizeDate(value: string | null | undefined) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return null;

  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return trimmed;

  const dmy = trimmed.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${year}-${month}-${day}`;
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }

  return trimmed;
}

function normalizeCardLastFour(value: string | null | undefined) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length >= 4) return digits.slice(-4);
  return digits || null;
}

function normalizeMoneyFields(output: FixMissingFieldsOutput) {
  const hasMoney =
    output.amount != null ||
    output.vat != null ||
    output.totalAmount != null;

  if (!hasMoney) {
    return {
      amount: output.amount ?? null,
      vat: output.vat ?? null,
      totalAmount: output.totalAmount ?? null,
    };
  }

  const normalized = normalizeIsraeliVatLine({
    amount: output.amount ?? 0,
    vat: output.vat ?? 0,
    totalAmount: output.totalAmount ?? 0,
    currency: 'ILS',
  });

  return {
    amount:
      normalized.amount > 0 || output.amount != null || output.totalAmount != null
        ? normalized.amount
        : null,
    vat:
      normalized.vat > 0 || output.vat != null || output.totalAmount != null
        ? normalized.vat
        : null,
    totalAmount:
      normalized.totalAmount > 0 || output.totalAmount != null
        ? normalized.totalAmount
        : null,
  };
}

function buildEvidenceSection(input: FixMissingFieldsInput) {
  const evidence = input.evidence?.length
    ? input.evidence
    : input.contentRaw.trim()
      ? [
          {
            sourceType: 'record_content' as const,
            label: 'Stored OCR text',
            text: input.contentRaw.trim(),
          },
        ]
      : [];

  return evidence
    .map((item, index) => {
      const quickExtract = item.quickExtract
        ? `Quick extract: ${JSON.stringify(item.quickExtract, null, 2)}`
        : 'Quick extract: none';
      return [
        `Source ${index + 1}`,
        `Type: ${item.sourceType}`,
        `Label: ${item.label}`,
        quickExtract,
        'Raw text:',
        `"""${item.text}"""`,
      ].join('\n');
    })
    .join('\n\n');
}

function buildValidationFindingsSection(input: FixMissingFieldsInput) {
  if (!input.validationFindings?.length) return 'None';
  return input.validationFindings
    .map((finding) =>
      [
        `- code: ${finding.code}`,
        `  field: ${finding.field || 'unknown'}`,
        `  fixability: ${finding.fixability}`,
        `  message: ${finding.message}`,
      ].join('\n'),
    )
    .join('\n');
}

export const fixMissingFieldsFlow = ai.defineFlow(
  {
    name: 'fixMissingFields',
    inputSchema: FixMissingFieldsInputSchema,
    outputSchema: FixMissingFieldsOutputSchema,
  },
  async (input) => {
    const evidenceSection = buildEvidenceSection(input);
    const validationFindingsSection = buildValidationFindingsSection(input);

    await ai.run('review-evidence-summary', async () => ({
      sourceCount: input.evidence?.length ?? (input.contentRaw.trim() ? 1 : 0),
      contentChars: input.contentRaw.length,
      evidenceChars: (input.evidence || []).reduce((sum, item) => sum + item.text.length, 0),
      isExpense: input.isExpense,
    }));

    const response = await ai.generate({
      model: GEMINI_FLASH,
      messages: [
        {
          role: 'system',
          content: [
            {
              text:
                'You are an expert Israeli bookkeeping reviewer. ' +
                'Your job is to recover only the necessary accounting fields for one document using Gmail, OCR, and file evidence. ' +
                'Do not invent values. If evidence conflicts or could belong to a different document, leave that field null.',
            },
          ],
        },
        {
          role: 'user',
          content: [
            {
              text: [
                `Document kind: ${input.isExpense ? 'expense / supplier document' : 'income invoice'}`,
                '',
                'Current stored values:',
                JSON.stringify(input.current || {}, null, 2),
                '',
                'Failing validation findings:',
                validationFindingsSection,
                '',
                'Record hints:',
                JSON.stringify(input.recordHints || {}, null, 2),
                '',
                'Evidence sources:',
                evidenceSection || 'No evidence sources were provided.',
                '',
                'Rules:',
                '- Return only a patch for fields that are currently failing or clearly missing.',
                '- Do not repeat unchanged fields just because they appear in evidence.',
                '- Extract fields only when supported by evidence for the same document.',
                '- Prefer exact document attachments and OCR over secondary email text.',
                '- Use related Gmail messages only to fill fields when they clearly refer to the same invoice or receipt.',
                '- If a field is missing or ambiguous, return null.',
                '- taxId should be the supplier or sender Israeli tax ID for this document.',
                '- date must be returned in YYYY-MM-DD format when possible.',
                '- sourceLabels should mention only the evidence sources you actually used.',
                '- evidenceSummary should be one short factual sentence.',
                '- confidence should be between 0 and 1.',
                '',
                'Return JSON only.',
              ].join('\n'),
            },
          ],
        },
      ],
      output: {
        schema: FixMissingFieldsOutputSchema,
      },
      config: {
        temperature: 0.1,
      },
    });

    const raw = FixMissingFieldsOutputSchema.parse(response.output || {});
    const money = normalizeMoneyFields(raw);

    return {
      ...raw,
      amount: money.amount,
      vat: money.vat,
      totalAmount: money.totalAmount,
      date: normalizeDate(raw.date),
      taxId: normalizeTaxId(raw.taxId),
      cardLastFour: normalizeCardLastFour(raw.cardLastFour),
      sourceLabels: raw.sourceLabels?.filter((value) => String(value || '').trim()) || undefined,
    };
  },
);
