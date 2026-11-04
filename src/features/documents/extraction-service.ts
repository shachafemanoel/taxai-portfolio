import { documentInvoiceExtractionFlow } from '@/lib/ai/workflows/document-extraction.flow';
import type { DocumentRecord } from '@/lib/documents/document-record';

export type ExtractedDocumentFields = Pick<
  DocumentRecord,
  | 'documentNumber'
  | 'relatedDocumentNumber'
  | 'issuedAt'
  | 'issuerName'
  | 'issuerTaxId'
  | 'receiverName'
  | 'receiverTaxId'
  | 'subtotal'
  | 'vatRate'
  | 'vatAmount'
  | 'total'
  | 'currency'
  | 'withholdingTaxRate'
  | 'withholdingTaxAmount'
  | 'netPayment'
  | 'extractionSource'
> & {
  isIncome?: boolean;
  confidence: number;
};

export interface ExtractionInput {
  pdfText: string;
  pdfDataUrl?: string;
  base64Image?: string;
  mimeType?: string;
  fileName?: string;
  emailSubject?: string;
  senderContext?: string;
  userName?: string;
}

const WITHHOLDING_RATE_RE = /ניכוי\s+(?:מס\s+)?(?:במקור\s+)?(\d+(?:\.\d+)?)\s*%/;
const WITHHOLDING_AMOUNT_RE = /(?:סכום\s+ניכוי|ניכוי\s+מס)\s*[:\s]\s*(?:₪\s*)?(\d[\d,]*(?:\.\d+)?)/;
const TAX_ID_RE = /(?:ע\.?פ\.?|ח\.?פ\.?|ת\.?ז\.?|עוסק\s+מורשה|מספר\s+ח\.?פ\.?)\s*:?\s*(\d{8,9})/g;
const DOC_NUMBER_RE = /(?:מספר\s+חשבונית|invoice\s+(?:no|number|#)|חשבונית\s+מספר|אסמכתא)\s*[:#]?\s*(\w[\w-]*)/i;
const RELATED_DOC_RE = /(?:חשבונית\s+(?:מקורית|קשורה)|related\s+invoice|invoice\s+ref)\s*[:#]?\s*(\w[\w-]*)/i;
const NET_PAYMENT_RE = /(?:לתשלום|סכום\s+לתשלום|סופי\s+לתשלום|net\s+(?:payment|amount))\s*[:\s]\s*(?:₪\s*)?(\d[\d,]*(?:\.\d+)?)/i;

function extractNumber(text: string, re: RegExp): number | undefined {
  const m = text.match(re);
  if (!m?.[1]) return undefined;
  return parseFloat(m[1].replace(/,/g, ''));
}

function extractTaxIds(text: string): string[] {
  const ids: string[] = [];
  let m: RegExpExecArray | null;
  const copy = new RegExp(TAX_ID_RE.source, TAX_ID_RE.flags);
  while ((m = copy.exec(text)) !== null) {
    ids.push(m[1]);
  }
  return [...new Set(ids)];
}

/** Supplement AI-extracted fields with regex patterns, especially for Israeli-specific fields. */
function supplementWithRegex(
  pdfText: string,
  fields: Partial<ExtractedDocumentFields>,
): Partial<ExtractedDocumentFields> {
  const result = { ...fields };

  if (!result.documentNumber) {
    const m = pdfText.match(DOC_NUMBER_RE);
    if (m?.[1]) result.documentNumber = m[1];
  }

  if (!result.relatedDocumentNumber) {
    const m = pdfText.match(RELATED_DOC_RE);
    if (m?.[1]) result.relatedDocumentNumber = m[1];
  }

  if (!result.withholdingTaxRate) {
    result.withholdingTaxRate = extractNumber(pdfText, WITHHOLDING_RATE_RE);
  }

  if (!result.withholdingTaxAmount) {
    result.withholdingTaxAmount = extractNumber(pdfText, WITHHOLDING_AMOUNT_RE);
  }

  if (!result.netPayment) {
    result.netPayment = extractNumber(pdfText, NET_PAYMENT_RE);
  }

  // Try to extract receiver tax ID from document text if missing
  if (!result.issuerTaxId || !result.receiverTaxId) {
    const ids = extractTaxIds(pdfText);
    if (ids.length >= 1 && !result.issuerTaxId) result.issuerTaxId = ids[0];
    if (ids.length >= 2 && !result.receiverTaxId) result.receiverTaxId = ids[1];
  }

  return result;
}

/** Extract document fields using Gemini + regex supplementation. */
export async function extractDocumentFields(input: ExtractionInput): Promise<ExtractedDocumentFields> {
  let geminiResult: Partial<ExtractedDocumentFields> = {};
  let extractionSource: ExtractedDocumentFields['extractionSource'] = 'regex';
  let confidence = 0.5;

  // Try Gemini extraction
  try {
    const docs: Array<{ base64Data: string; mimeType: string; filename?: string }> = [];
    if (input.base64Image && input.mimeType) {
      docs.push({ base64Data: input.base64Image, mimeType: input.mimeType, filename: input.fileName });
    } else if (input.pdfDataUrl) {
      const base64 = input.pdfDataUrl.split(',')[1] ?? '';
      docs.push({ base64Data: base64, mimeType: 'application/pdf', filename: input.fileName });
    }

    const result = await documentInvoiceExtractionFlow({
      text: input.pdfText,
      userName: input.userName,
      emailSubject: input.emailSubject,
      senderContext: input.senderContext,
      documents: docs.length > 0 ? docs : undefined,
    });

    geminiResult = {
      issuerName: result.senderName || undefined,
      issuerTaxId: result.senderTaxId || undefined,
      subtotal: result.amount || undefined,
      vatAmount: result.vat || undefined,
      total: result.totalAmount || undefined,
      currency: result.currency || 'ILS',
      issuedAt: result.date ? new Date(result.date).toISOString() : undefined,
      documentNumber: result.invoiceNumber || undefined,
      withholdingTaxAmount: result.withholdingTax || undefined,
      isIncome: result.isIncome,
    };

    if (result.amount && result.totalAmount) {
      const computed = result.amount + result.vat;
      const diff = Math.abs(computed - result.totalAmount);
      confidence = diff < 0.02 ? 0.9 : 0.7;
    } else {
      confidence = 0.65;
    }

    extractionSource = 'gemini';
  } catch {
    // Gemini failed — fall through to regex-only
    extractionSource = 'regex';
    confidence = 0.4;
  }

  // Supplement / fill gaps with regex
  const supplemented = supplementWithRegex(input.pdfText, geminiResult);

  // Derive VAT rate if subtotal and vatAmount are present
  let vatRate = supplemented.vatRate;
  if (!vatRate && supplemented.subtotal && supplemented.vatAmount && supplemented.subtotal > 0) {
    vatRate = Math.round((supplemented.vatAmount / supplemented.subtotal) * 100);
  }

  // Derive net payment from total - withholding
  let netPayment = supplemented.netPayment;
  if (!netPayment && supplemented.total && supplemented.withholdingTaxAmount) {
    netPayment = supplemented.total - supplemented.withholdingTaxAmount;
  }

  return {
    documentNumber: supplemented.documentNumber,
    relatedDocumentNumber: supplemented.relatedDocumentNumber,
    issuedAt: supplemented.issuedAt,
    issuerName: supplemented.issuerName,
    issuerTaxId: supplemented.issuerTaxId,
    receiverName: supplemented.receiverName,
    receiverTaxId: supplemented.receiverTaxId,
    subtotal: supplemented.subtotal,
    vatRate,
    vatAmount: supplemented.vatAmount,
    total: supplemented.total,
    currency: supplemented.currency ?? 'ILS',
    withholdingTaxRate: supplemented.withholdingTaxRate,
    withholdingTaxAmount: supplemented.withholdingTaxAmount,
    netPayment,
    extractionSource,
    isIncome: supplemented.isIncome,
    confidence,
  };
}
