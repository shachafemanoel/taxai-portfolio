import { canonicalClassifyRecord } from '@/lib/ai/classify-record';
import { issuerLooksLikeOwner } from '@/lib/ai/upload-classification';
import { DocumentAiAdapter } from '@/lib/invoice-processing/adapters/document-ai-adapter';
import { InvoiceNormalizationService } from '@/lib/invoice-processing/invoice-normalization-service';
import { InvoiceValidationService } from '@/lib/invoice-processing/invoice-validation-service';
import type {
  FinalRecordKind,
  NormalizedInvoice,
  RawProcessingResult,
  UploadUiKind,
} from '@/lib/invoice-processing/types';

function parseDataUrl(dataUrl: string): { mimeType: string; buffer: Buffer } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Invalid data URL');
  }

  return {
    mimeType: match[1],
    buffer: Buffer.from(match[2], 'base64'),
  };
}

export interface InlineScanInput {
  userId: string;
  requestedKind?: UploadUiKind;
  text: string;
  base64Image?: string;
  imageMimeType?: string;
  pdfDataUrl?: string;
  ownerContext?: {
    userNames: string[];
    ownerTaxId?: string;
  };
}

export interface InlineScanResult {
  normalizedInvoice: NormalizedInvoice;
  resolvedKind: FinalRecordKind;
  validation: Awaited<ReturnType<InvoiceValidationService['validate']>>['validation'];
  classificationHint?: string;
}

export async function processInlineDocumentScan(input: InlineScanInput): Promise<InlineScanResult> {
  const documentAi = new DocumentAiAdapter();
  const normalization = new InvoiceNormalizationService();
  const validationService = new InvoiceValidationService();

  let rawResult: RawProcessingResult;
  if (input.pdfDataUrl) {
    const pdf = parseDataUrl(input.pdfDataUrl);
    rawResult = await documentAi.process({
      buffer: pdf.buffer,
      mimeType: pdf.mimeType,
      fileName: 'document.pdf',
      sourceFileUrl: null,
    });
  } else if (input.base64Image) {
    rawResult = await documentAi.process({
      buffer: Buffer.from(input.base64Image, 'base64'),
      mimeType: input.imageMimeType || 'image/jpeg',
      fileName: 'document.jpg',
      sourceFileUrl: null,
    });
  } else {
    rawResult = {
      rawText: input.text,
      provider: 'invoice_data_extraction',
      detectedDocumentType: null,
      extractedFields: {},
      tables: [],
      confidence: null,
      sourceFileUrl: null,
    };
  }

  if (!rawResult.rawText && input.text) {
    rawResult = {
      ...rawResult,
      rawText: input.text,
    };
  }

  const normalizedInvoice = normalization.normalize({
    rawResult,
    draft: null,
  });
  const classificationSignal =
    input.requestedKind === 'expense'
      ? undefined
      : rawResult.provider === 'invoice_data_extraction'
        ? normalizedInvoice.isIncome === false
          ? false
          : input.ownerContext &&
              issuerLooksLikeOwner(
                normalizedInvoice.supplierName || '',
                normalizedInvoice.issuerTaxId || undefined,
                input.ownerContext,
              )
            ? true
            : undefined
        : normalizedInvoice.isIncome ?? undefined;

  const classifyResult = await canonicalClassifyRecord({
    senderName: normalizedInvoice.supplierName || '',
    senderTaxId: normalizedInvoice.issuerTaxId || undefined,
    issuerName: normalizedInvoice.issuerName ?? undefined,
    recipientName: normalizedInvoice.recipientName ?? undefined,
    recipientTaxId: normalizedInvoice.recipientTaxId ?? undefined,
    isIncome: classificationSignal,
    rawText: rawResult.rawText,
    ctx: input.ownerContext,
    userId: input.userId,
    expenseUiSelected: input.requestedKind === 'expense',
  });

  const resolvedKind: FinalRecordKind =
    input.requestedKind === 'invoice'
      ? 'invoice'
      : classifyResult === 'income'
        ? 'invoice'
        : 'expense';
  const issuerIsUser = input.ownerContext
    ? issuerLooksLikeOwner(
        normalizedInvoice.supplierName || '',
        normalizedInvoice.issuerTaxId || undefined,
        input.ownerContext,
      )
    : false;
  const classificationHint =
    resolvedKind === 'invoice' && input.requestedKind === 'expense'
      ? issuerIsUser
        ? 'סווג אוטומטית כהכנסה: שם/עוסק המנפיק תואמים לעסק שלך — מסמך יציאה, לא הוצאה.'
        : 'סווג אוטומטית כהכנסה לפי ניתוח המסמך.'
      : resolvedKind === 'invoice' && input.requestedKind === 'auto'
        ? 'זוהתה חשבונית הכנסה (יציאה).'
        : resolvedKind === 'expense' && input.requestedKind === 'auto'
          ? 'זוהתה הוצאה / רכישה מספק.'
          : undefined;

  const validation = await validationService.validate({
    userId: input.userId,
    invoice: normalizedInvoice,
    kind: resolvedKind,
  });

  return {
    normalizedInvoice,
    resolvedKind,
    validation: validation.validation,
    classificationHint,
  };
}
