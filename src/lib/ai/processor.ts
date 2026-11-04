import type { AnalyzeInvoiceOptions, ExtractedInvoice } from './invoice-types';
import { ExtractedInvoiceSchema } from './schemas/extracted-invoice';
import { documentInvoiceExtractionFlow } from './workflows/document-extraction.flow';
import { normalizeIsraeliVatLine } from '@/lib/vat/normalize-vat-amounts';
import { applyIsraeliFinancialExtraction } from '@/lib/vat/israeli-financial-lines';

export type { AnalyzeInvoiceOptions, ExtractedInvoice } from './invoice-types';

/** File-backed extraction via Genkit flow and the Invoice Data Extraction API. */
export const analyzeInvoiceWithAI = async (
  text: string,
  base64Image?: string,
  userName?: string,
  options?: AnalyzeInvoiceOptions,
  emailSubject?: string,
  senderContext?: string,
): Promise<ExtractedInvoice> => {
  const raw = await documentInvoiceExtractionFlow({
    text,
    base64Image,
    userName,
    emailSubject,
    senderContext,
    imageMimeType: options?.imageMimeType,
    pdfDataUrl: options?.pdfDataUrl,
    pdfFilename: options?.pdfFilename,
  });
  return ExtractedInvoiceSchema.parse(raw) as ExtractedInvoice;
};

export interface AnalyzeDocumentContext {
  emailSubject?: string;
  senderContext?: string;
}

/**
 * Unified document analysis: Tries extraction API first,
 * falls back to regex-based extraction if AI fails or returns empty results.
 */
export async function analyzeDocument(
  text: string,
  base64Image?: string,
  userName?: string,
  context?: AnalyzeDocumentContext,
) {
  const { extractFromText } = await import('./text-parser');
  
  // 1. Try AI Analysis
  try {
    const aiData = await analyzeInvoiceWithAI(
      text,
      base64Image,
      userName,
      undefined,
      context?.emailSubject,
      context?.senderContext,
    );
    if (aiData && (aiData.totalAmount > 0 || aiData.amount > 0)) {
      const repaired = applyIsraeliFinancialExtraction(aiData, text, {
        currency: aiData.currency,
        sourceRole: 'primary_invoice',
      });
      return { extracted: repaired.data, aiStatus: 'PROCESSED' as const };
    }
  } catch (err) {
    console.warn('AI analysis failed, falling back to regex:', (err as Error).message);
  }

  // 2. Fallback to Regex Analysis
  try {
    const regexData = extractFromText(text);
    if (regexData.totalAmount && regexData.totalAmount > 0) {
      const cur = regexData.currency || 'ILS';
      const v = normalizeIsraeliVatLine({
        amount: regexData.amount ?? 0,
        vat: regexData.vat ?? 0,
        totalAmount: regexData.totalAmount,
        currency: cur,
      });
      return {
        extracted: applyIsraeliFinancialExtraction(
          { ...(regexData as ExtractedInvoice), ...v, currency: cur } as ExtractedInvoice,
          text,
          { currency: cur, sourceRole: 'primary_invoice' },
        ).data,
        aiStatus: 'REGEX_PARSED' as const,
      };
    }
  } catch (err) {
    console.warn('Regex analysis failed:', (err as Error).message);
  }

  return { extracted: null, aiStatus: 'MANUAL_REVIEW' as const };
}
