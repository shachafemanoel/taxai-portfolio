/**
 * documentSemanticVerifyFlow
 *
 * A focused "second-opinion" verification pass on key tax fields.
 * After the primary extraction, this flow re-reads the raw OCR text
 * and independently confirms or corrects:
 *   - totalAmount  (the actual amount the payer must pay)
 *   - supplierName (the exact legal entity name on the document)
 *   - invoiceNumber (the document's official reference number)
 *   - vatAmount    (the VAT / מע"מ portion)
 *   - withholdingTax (ניכוי מס במקור, if any)
 *
 * High-confidence corrections (confidence >= 0.85) are applied to the
 * normalized invoice before the quality gate and persistence steps.
 */

import { z } from 'genkit';
import { ai, GEMINI_FLASH } from '../genkit';

// ─── Schemas ──────────────────────────────────────────────────────────────────

export const SemanticVerifyCorrectionSchema = z.object({
  field: z.string().describe('Field name that was corrected'),
  original: z.union([z.string(), z.number()]).nullable().describe('Value from primary extraction'),
  corrected: z.union([z.string(), z.number()]).describe('Corrected value from text'),
  confidence: z.number().min(0).max(1).describe('Confidence 0-1 in the correction'),
  reason: z.string().describe('Brief Hebrew or English explanation'),
});

const SemanticVerifyInputSchema = z.object({
  rawText: z.string().describe('Raw OCR / extracted text from the document'),
  extractedTotalAmount: z.number().nullable().optional(),
  extractedSupplierName: z.string().nullable().optional(),
  extractedInvoiceNumber: z.string().nullable().optional(),
  extractedVatAmount: z.number().nullable().optional(),
  extractedWithholdingTax: z.number().nullable().optional(),
  extractedSubtotal: z.number().nullable().optional(),
  currency: z.string().optional().default('ILS'),
});

export const SemanticVerifyOutputSchema = z.object({
  confirmedTotalAmount: z.number().nullable(),
  confirmedSupplierName: z.string().nullable(),
  confirmedInvoiceNumber: z.string().nullable(),
  confirmedVatAmount: z.number().nullable(),
  confirmedWithholdingTax: z.number().nullable(),
  confirmedSubtotal: z.number().nullable(),
  corrections: z.array(SemanticVerifyCorrectionSchema),
  overallConfidence: z.number().min(0).max(1).describe('Overall extraction confidence from text 0-1'),
});

export type SemanticVerifyInput = z.infer<typeof SemanticVerifyInputSchema>;
export type SemanticVerifyOutput = z.infer<typeof SemanticVerifyOutputSchema>;
export type SemanticVerifyCorrection = z.infer<typeof SemanticVerifyCorrectionSchema>;

// ─── Prompt ───────────────────────────────────────────────────────────────────

const VERIFY_SYSTEM = `You are a precise Israeli tax document verifier.
Your task: read the raw document text and verify or correct these specific fields.

FIELD DEFINITIONS:
- totalAmount: The FINAL amount the buyer must pay (after VAT, after any discounts). In Hebrew: "סה"כ לתשלום" or "סכום לתשלום"
- supplierName: The LEGAL business name of the ISSUER (the company/person who sent the invoice). NOT the recipient. Look for "מוציא החשבונית", company name in header, "שם עוסק"
- invoiceNumber: The official document reference. Look for "מספר חשבונית", "מס' קבלה", "אסמכתא", "#" followed by digits
- vatAmount: The VAT portion only (not including subtotal). "מע"מ", "מס ערך מוסף". In Israel 18% from Jan 2025, was 17% before.
- withholdingTax: ניכוי מס במקור - deducted from payment. Negative effect on payer's liability.
- subtotal: Amount BEFORE VAT. "לפני מע"מ", "סכום ללא מע"מ"

RULES:
1. Compare each provided extracted value against what you actually see in the text
2. Only correct if you are CONFIDENT (>= 0.85) the extracted value is wrong
3. For totalAmount: check if the extracted value matches "סה"כ לתשלום" or the last/largest total line
4. For supplier name: prefer the formal legal name, not a brand/logo name
5. For amounts: be careful about thousands separators (both . and , are used in Hebrew docs)
6. If you cannot find a field in the text, set confirmed value to null
7. Return corrections ONLY for fields that differ from the extracted values with confidence >= 0.7
8. overallConfidence: your overall confidence in the document's data completeness (0-1)

Return ONLY the JSON object.`;

// ─── Flow ─────────────────────────────────────────────────────────────────────

export const documentSemanticVerifyFlow = ai.defineFlow(
  {
    name: 'documentSemanticVerify',
    inputSchema: SemanticVerifyInputSchema,
    outputSchema: SemanticVerifyOutputSchema,
  },
  async (input) => {
    const currSym = input.currency === 'USD' ? '$' : input.currency === 'EUR' ? '€' : '₪';

    const extractedSummary = [
      `totalAmount: ${input.extractedTotalAmount != null ? `${currSym}${input.extractedTotalAmount}` : 'not extracted'}`,
      `supplierName: "${input.extractedSupplierName ?? 'not extracted'}"`,
      `invoiceNumber: "${input.extractedInvoiceNumber ?? 'not extracted'}"`,
      `vatAmount: ${input.extractedVatAmount != null ? `${currSym}${input.extractedVatAmount}` : 'not extracted'}`,
      `subtotal: ${input.extractedSubtotal != null ? `${currSym}${input.extractedSubtotal}` : 'not extracted'}`,
      `withholdingTax: ${input.extractedWithholdingTax != null ? `${currSym}${input.extractedWithholdingTax}` : 'none'}`,
    ].join('\n');

    const userPrompt = `PRIMARY EXTRACTION RESULTS (verify these against the text below):
${extractedSummary}

RAW DOCUMENT TEXT:
${input.rawText.slice(0, 4000)}

Verify each field. Confirm if correct, or correct if the text clearly shows a different value.`;

    try {
      const { output } = await ai.generate({
        model: GEMINI_FLASH,
        system: VERIFY_SYSTEM,
        prompt: userPrompt,
        output: { schema: SemanticVerifyOutputSchema },
        config: { temperature: 0.05, maxOutputTokens: 600 },
      });

      if (!output) return buildFallback(input);
      return output;
    } catch {
      return buildFallback(input);
    }
  },
);

// ─── Fallback ─────────────────────────────────────────────────────────────────

function buildFallback(input: SemanticVerifyInput): SemanticVerifyOutput {
  return {
    confirmedTotalAmount: input.extractedTotalAmount ?? null,
    confirmedSupplierName: input.extractedSupplierName ?? null,
    confirmedInvoiceNumber: input.extractedInvoiceNumber ?? null,
    confirmedVatAmount: input.extractedVatAmount ?? null,
    confirmedWithholdingTax: input.extractedWithholdingTax ?? null,
    confirmedSubtotal: input.extractedSubtotal ?? null,
    corrections: [],
    overallConfidence: 0.5,
  };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Threshold above which a correction is applied to the normalized invoice */
export const SEMANTIC_VERIFY_APPLY_THRESHOLD = 0.85;
