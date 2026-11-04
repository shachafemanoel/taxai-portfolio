import { z } from 'genkit';
import { ai, GEMINI_FLASH } from '../genkit';

// ─── Input / Output schemas ───────────────────────────────────────────────────

const DocumentSummaryInputSchema = z.object({
  rawText: z.string().describe('OCR / extracted text from the document'),
  supplierName: z.string().optional(),
  documentType: z.string().optional(),
  totalAmount: z.number().optional(),
  vatAmount: z.number().optional(),
  subtotal: z.number().optional(),
  withholdingTax: z.number().optional(),
  invoiceNumber: z.string().optional(),
  invoiceDate: z.string().optional(),
  currency: z.string().optional(),
  supplierTaxId: z.string().optional(),
  category: z.string().optional(),
  isIncome: z.boolean().optional(),
});

export type DocumentSummaryInput = z.infer<typeof DocumentSummaryInputSchema>;

const TaxKeyFactsSchema = z.object({
  supplier: z.string(),
  invoiceNumber: z.string().optional(),
  invoiceDate: z.string().optional(),
  subtotal: z.string(),
  vat: z.string(),
  total: z.string(),
  withholdingTax: z.string().optional(),
  currency: z.string(),
  supplierTaxId: z.string().optional(),
  category: z.string().optional(),
});

const TaxDetailsSchema = z.object({
  vatDeductible: z.boolean().describe('Whether input VAT can be deducted (true for tax_invoice / tax_invoice_receipt)'),
  documentTypeLabel: z.string().describe('Human-readable document type label in Hebrew'),
  deductionCategory: z.string().describe('Tax deduction category per Israeli law (e.g. 100%, 2/3, 0%)'),
  withholdingApplied: z.boolean(),
  taxNotes: z.array(z.string()).describe('Array of short Hebrew tax notes, max 3 items'),
});

export const DocumentSummaryOutputSchema = z.object({
  summaryHe: z.string().describe('One-paragraph Hebrew summary for display, max 120 chars'),
  summaryEn: z.string().describe('One-paragraph English summary for export/audit, max 120 chars'),
  keyFacts: TaxKeyFactsSchema,
  taxDetails: TaxDetailsSchema,
});

export type DocumentSummaryOutput = z.infer<typeof DocumentSummaryOutputSchema>;

// ─── Prompt ──────────────────────────────────────────────────────────────────

const SUMMARY_SYSTEM_PROMPT = `You are an Israeli tax document analyst. Your task is to generate a concise, accurate tax summary for a scanned document.

Rules:
1. summaryHe: Hebrew, max 120 chars, human-readable. E.g. "חשבונית מס מ-עוסק בע"מ על סך ₪1,000 + מע"מ ₪180 תאריך 01/04/2026"
2. summaryEn: English, max 120 chars. E.g. "Tax invoice from Supplier Ltd. ₪1,000 + ₪180 VAT dated 01/04/2026"
3. keyFacts: extract from rawText; use provided field values as ground truth when available
4. taxDetails:
   - vatDeductible = true ONLY for documentType "tax_invoice" or "tax_invoice_receipt"
   - documentTypeLabel: "חשבונית מס" / "קבלה" / "חשבונית מס קבלה" / "חשבון עסקה" / "אחר"
   - deductionCategory: based on category — "רכב" → "2/3", "אירוח ובידור" → "0%", others → "100%"
   - taxNotes: short actionable notes about deductibility, missing fields, or compliance issues
5. All amounts as formatted strings with currency symbol (₪ for ILS)
6. Return ONLY the JSON object — no markdown, no explanation`;

// ─── Flow ─────────────────────────────────────────────────────────────────────

export const documentSummaryFlow = ai.defineFlow(
  {
    name: 'documentSummary',
    inputSchema: DocumentSummaryInputSchema,
    outputSchema: DocumentSummaryOutputSchema,
  },
  async (input) => {
    const currencySymbol = input.currency === 'USD' ? '$' : input.currency === 'EUR' ? '€' : '₪';

    const contextBlock = [
      input.supplierName ? `ספק: ${input.supplierName}` : '',
      input.invoiceNumber ? `מספר מסמך: ${input.invoiceNumber}` : '',
      input.invoiceDate ? `תאריך: ${input.invoiceDate}` : '',
      input.documentType ? `סוג מסמך: ${input.documentType}` : '',
      input.subtotal != null ? `לפני מע"מ: ${currencySymbol}${input.subtotal.toFixed(2)}` : '',
      input.vatAmount != null ? `מע"מ: ${currencySymbol}${input.vatAmount.toFixed(2)}` : '',
      input.totalAmount != null ? `סה"כ לתשלום: ${currencySymbol}${input.totalAmount.toFixed(2)}` : '',
      input.withholdingTax != null && input.withholdingTax > 0 ? `ניכוי מס במקור: ${currencySymbol}${input.withholdingTax.toFixed(2)}` : '',
      input.supplierTaxId ? `ח.פ / ע.מ: ${input.supplierTaxId}` : '',
      input.category ? `קטגוריה: ${input.category}` : '',
      input.isIncome != null ? `סוג: ${input.isIncome ? 'הכנסה' : 'הוצאה'}` : '',
    ].filter(Boolean).join('\n');

    const userPrompt = `EXTRACTED FIELDS (use as ground truth):
${contextBlock || 'לא זוהו שדות'}

RAW DOCUMENT TEXT (use for additional context):
${input.rawText.slice(0, 3000)}

Generate the tax summary JSON object now.`;

    const { output } = await ai.generate({
      model: GEMINI_FLASH,
      system: SUMMARY_SYSTEM_PROMPT,
      prompt: userPrompt,
      output: { schema: DocumentSummaryOutputSchema },
      config: { temperature: 0.1, maxOutputTokens: 512 },
    });

    if (!output) {
      // Fallback: build a minimal summary from known fields
      return buildFallbackSummary(input, currencySymbol);
    }

    return output;
  },
);

// ─── Fallback (no AI response) ────────────────────────────────────────────────

function buildFallbackSummary(input: DocumentSummaryInput, currencySymbol: string): DocumentSummaryOutput {
  const supplier = input.supplierName || 'ספק לא ידוע';
  const total = input.totalAmount != null ? `${currencySymbol}${input.totalAmount.toFixed(2)}` : '—';
  const vat = input.vatAmount != null ? `${currencySymbol}${input.vatAmount.toFixed(2)}` : '—';
  const subtotal = input.subtotal != null ? `${currencySymbol}${input.subtotal.toFixed(2)}` : '—';
  const docType = input.documentType || 'other';
  const vatDeductible = docType === 'tax_invoice' || docType === 'tax_invoice_receipt';
  const docLabel = {
    tax_invoice: 'חשבונית מס',
    receipt: 'קבלה',
    tax_invoice_receipt: 'חשבונית מס קבלה',
    proforma: 'חשבון עסקה',
    other: 'מסמך',
  }[docType] ?? 'מסמך';

  return {
    summaryHe: `${docLabel} מ-${supplier} סה"כ ${total}${input.invoiceDate ? ` תאריך ${input.invoiceDate}` : ''}`,
    summaryEn: `${docLabel} from ${supplier} total ${total}${input.invoiceDate ? ` date ${input.invoiceDate}` : ''}`,
    keyFacts: {
      supplier,
      invoiceNumber: input.invoiceNumber,
      invoiceDate: input.invoiceDate,
      subtotal,
      vat,
      total,
      withholdingTax: input.withholdingTax != null && input.withholdingTax > 0
        ? `${currencySymbol}${input.withholdingTax.toFixed(2)}`
        : undefined,
      currency: input.currency || 'ILS',
      supplierTaxId: input.supplierTaxId,
      category: input.category,
    },
    taxDetails: {
      vatDeductible,
      documentTypeLabel: docLabel,
      deductionCategory: input.category === 'רכב' || input.category?.toLowerCase().includes('vehicle') ? '2/3' : '100%',
      withholdingApplied: (input.withholdingTax ?? 0) > 0,
      taxNotes: vatDeductible
        ? ['ניתן לנכות מע"מ תשומות']
        : ['לא ניתן לנכות מע"מ — אינה חשבונית מס'],
    },
  };
}
