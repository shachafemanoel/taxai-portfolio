import { canonicalClassifyRecord } from '@/lib/ai/classify-record';
import type { DocumentType } from '@/lib/documents/document-record';
import type { BusinessProfile } from '@/lib/documents/document-record';

export interface ClassifyInput {
  pdfText: string;
  businessProfile: BusinessProfile | null;
  emailMetadata?: {
    senderEmail?: string;
    senderName?: string;
  };
  fileMetadata?: {
    fileName?: string;
  };
  /** Pre-extracted fields from AI/regex if available */
  extractedFields?: {
    issuerName?: string;
    issuerTaxId?: string;
    receiverName?: string;
    receiverTaxId?: string;
    isIncome?: boolean;
  };
  userId?: string;
}

export interface ClassifyResult {
  documentType: DocumentType;
  confidence: number;
  reasons: string[];
}

const PAYMENT_REPORT_PATTERNS = [
  'דוח על תשלומים',
  'ניכוי במקור',
  'ניכוי מס במקור',
  'אישור ניכוי מס',
  'דוח ניכויים',
  'withholding tax',
  'withholding certificate',
];

const RECEIPT_PATTERNS = [
  'קבלה',
  'receipt',
  'תקבול',
];

/** Classify a document based on PDF text and business profile context. */
export async function classifyDocument(input: ClassifyInput): Promise<ClassifyResult> {
  const {
    pdfText,
    businessProfile,
    emailMetadata,
    extractedFields,
    userId,
  } = input;

  const lowerText = pdfText.toLowerCase();
  const reasons: string[] = [];

  // --- Rule 1: Payment report detection (strongest signal) ---
  const isPaymentReport = PAYMENT_REPORT_PATTERNS.some((p) => pdfText.includes(p));
  if (isPaymentReport) {
    reasons.push('Payment report keywords detected in document text');
    return { documentType: 'payment_report', confidence: 0.92, reasons };
  }

  // --- Rule 2: Tax ID based income/expense classification ---
  const ownerTaxId = businessProfile?.taxId;
  if (ownerTaxId && extractedFields) {
    const { issuerTaxId, receiverTaxId } = extractedFields;

    if (issuerTaxId && issuerTaxId === ownerTaxId) {
      reasons.push('Issuer tax ID matches business owner — income invoice');
      return { documentType: 'income_invoice', confidence: 0.95, reasons };
    }

    if (receiverTaxId && receiverTaxId === ownerTaxId) {
      reasons.push('Receiver tax ID matches business owner — expense invoice');
      return { documentType: 'expense_invoice', confidence: 0.95, reasons };
    }
  }

  // --- Rule 3: Receipt detection ---
  const isReceipt = RECEIPT_PATTERNS.some((p) => lowerText.includes(p.toLowerCase()));
  const isInvoice = lowerText.includes('חשבונית') || lowerText.includes('invoice');
  if (isReceipt && !isInvoice) {
    reasons.push('Receipt keywords detected without invoice keywords');
    return { documentType: 'receipt', confidence: 0.75, reasons };
  }

  // --- Rule 4: Canonical classifier using existing AI/text logic ---
  if (businessProfile) {
    const userNames: string[] = [
      businessProfile.businessNameHe,
      businessProfile.businessNameEn,
    ].filter(Boolean) as string[];

    try {
      const kind = await canonicalClassifyRecord({
        senderEmail: emailMetadata?.senderEmail,
        senderName: emailMetadata?.senderName ?? extractedFields?.issuerName,
        senderTaxId: extractedFields?.issuerTaxId,
        issuerName: extractedFields?.issuerName,
        recipientName: extractedFields?.receiverName,
        isIncome: extractedFields?.isIncome,
        rawText: pdfText,
        ctx: {
          ownerTaxId: businessProfile.taxId,
          userNames,
        },
        userId,
      });

      if (kind === 'income') {
        reasons.push('Canonical classifier determined income');
        return { documentType: 'income_invoice', confidence: 0.80, reasons };
      }
      reasons.push('Canonical classifier determined expense');
      return { documentType: 'expense_invoice', confidence: 0.80, reasons };
    } catch {
      reasons.push('Canonical classifier failed — falling back to unknown');
    }
  }

  // --- Fallback: unknown ---
  reasons.push('Unable to determine document type from available signals');
  return { documentType: 'unknown', confidence: 0.0, reasons };
}
