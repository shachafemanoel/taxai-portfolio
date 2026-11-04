import { extractFromText } from '@/lib/ai/text-parser';
import { normalizeIsraeliVatLine } from '@/lib/vat/normalize-vat-amounts';
import type {
  DocumentType,
  NormalizedInvoice,
  NormalizedLineItem,
  PaymentDetails,
  PostProcessedInvoiceDraft,
  RawProcessingResult,
  UploadManualOverrides,
} from '@/lib/invoice-processing/types';
import {
  detectDocumentLanguage,
  normalizeCurrency,
  normalizeDateInput,
  normalizeTaxId,
  parseNullableNumber,
} from '@/lib/invoice-processing/utils';

function flattenValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return flattenValue(value[0]);
  }
  return value;
}

function objectEntriesLowerCase(source: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(source).map(([key, value]) => [key.toLowerCase(), value]),
  );
}

function pickField(source: Record<string, unknown>, keys: string[]) {
  const normalized = objectEntriesLowerCase(source);
  for (const key of keys) {
    const value = normalized[key.toLowerCase()];
    if (value !== undefined && value !== null && value !== '') {
      return flattenValue(value);
    }
  }
  return null;
}

function normalizeLineItems(value: unknown): NormalizedLineItem[] {
  if (!Array.isArray(value)) return [];

  return value
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const row = item as Record<string, unknown>;
      return {
        description:
          typeof row.description === 'string'
            ? row.description.trim() || null
            : typeof row.item === 'string'
              ? row.item.trim() || null
              : null,
        quantity: parseNullableNumber(row.quantity),
        unitPrice: parseNullableNumber(row.unitPrice ?? row.unit_price),
        amount: parseNullableNumber(row.amount ?? row.total),
      };
    })
    .filter((item): item is NormalizedLineItem => Boolean(item));
}

function fallbackDraft(rawResult: RawProcessingResult): PostProcessedInvoiceDraft {
  const extracted = rawResult.extractedFields || {};
  const regex = extractFromText(rawResult.rawText || '');

  const issuerName =
    (pickField(extracted, ['issuer_name', 'seller_name', 'vendor_name']) as string | null) || null;

  const recipientName =
    (pickField(extracted, ['recipient_name', 'customer_name', 'client_name', 'bill_to']) as string | null) || null;

  const recipientTaxId =
    (pickField(extracted, ['recipient_tax_id', 'customer_tax_id', 'client_tax_id']) as string | null) || null;

  const supplierName =
    issuerName ||
    (pickField(extracted, [
      'supplier_name',
      'supplier',
      'receiver_name',
      'receiver',
      'name',
    ]) as string | null) ||
    regex.senderName ||
    null;

  const invoiceNumber =
    (pickField(extracted, ['invoice_id', 'invoice_number', 'receipt_id', 'document_id']) as string | null) ||
    regex.invoiceNumber ||
    null;

  const invoiceDate =
    (pickField(extracted, ['invoice_date', 'date', 'issue_date', 'receipt_date']) as string | null) ||
    regex.date ||
    null;

  const subtotal =
    parseNullableNumber(pickField(extracted, ['net_amount', 'subtotal', 'sub_total', 'amount'])) ??
    regex.amount ??
    null;

  const taxAmount =
    parseNullableNumber(pickField(extracted, ['total_tax_amount', 'tax_amount', 'vat', 'vat_amount'])) ??
    regex.vat ??
    null;

  const totalAmount =
    parseNullableNumber(pickField(extracted, ['total_amount', 'grand_total', 'total', 'amount_due'])) ??
    regex.totalAmount ??
    null;

  return {
    documentType:
      (rawResult.detectedDocumentType as PostProcessedInvoiceDraft['documentType']) ||
      (regex.invoiceNumber ? 'tax_invoice' : null),
    language: detectDocumentLanguage(rawResult.rawText || ''),
    issuerName,
    recipientName,
    recipientTaxId,
    supplierName,
    invoiceNumber,
    invoiceDate,
    currency:
      (pickField(extracted, ['currency', 'currency_code']) as string | null) ||
      regex.currency ||
      null,
    subtotal,
    taxAmount,
    totalAmount,
    withholdingTax:
      parseNullableNumber(pickField(extracted, ['withholding_tax', 'tax_deducted'])) ??
      regex.withholdingTax ??
      null,
    issuerTaxId:
      (pickField(extracted, ['supplier_tax_id', 'tax_id', 'vendor_tax_id', 'seller_tax_id']) as string | null) ||
      regex.senderTaxId ||
      null,
    category: regex.category || null,
    branch: (pickField(extracted, ['branch', 'location_name', 'store_location']) as string | null) || null,
    address: (pickField(extracted, ['address', 'street_address', 'location']) as string | null) || null,
    lineItems: normalizeLineItems(
      pickField(extracted, ['line_items', 'line_item', 'items', 'item_lines']),
    ),
    serviceDescription:
      (pickField(extracted, ['service_description', 'description', 'work_description']) as string | null) || null,
    paymentDetails: normalizePaymentDetails(extracted),
    postProcessConfidence: null,
    issues: [],
    isIncome: regex.isIncome ?? null,
  };
}

const VALID_PAYMENT_METHODS = new Set(['bank_transfer', 'check', 'cash', 'credit_card', 'digital_wallet', 'other']);

function normalizePaymentDetails(source: Record<string, unknown>): PaymentDetails | null {
  const raw = source.payment_details;
  if (!raw || typeof raw !== 'object') return null;
  const pd = raw as Record<string, unknown>;

  const method = typeof pd.method === 'string' && VALID_PAYMENT_METHODS.has(pd.method)
    ? (pd.method as PaymentDetails['method'])
    : null;
  const bankName = typeof pd.bank_name === 'string' ? pd.bank_name.trim() || null : null;
  const bankBranch = typeof pd.bank_branch === 'string' ? pd.bank_branch.trim() || null : null;
  const bankAccount = typeof pd.bank_account === 'string' ? pd.bank_account.trim() || null : null;
  const bankIban = typeof pd.bank_iban === 'string' ? pd.bank_iban.trim() || null : null;
  const paymentReference = typeof pd.payment_reference === 'string' ? pd.payment_reference.trim() || null : null;
  const cardLastFour = typeof pd.card_last_four === 'string' ? pd.card_last_four.trim() || null : null;
  const installments = parseNullableNumber(pd.installments);

  if (!method && !bankName && !bankBranch && !bankAccount && !bankIban && !paymentReference && !cardLastFour) {
    return null;
  }

  return { method, bankName, bankBranch, bankAccount, bankIban, paymentReference, cardLastFour, installments };
}

function normalizeDocumentType(docType: string | null | undefined): DocumentType {
  return docType === 'tax_invoice' || docType === 'invoice' || docType === 'receipt' || docType === 'tax_invoice_receipt' || docType === 'credit_note' || docType === 'other'
    ? (docType as DocumentType)
    : 'other';
}

function normalizeLanguage(value: string | null | undefined, rawText: string): NormalizedInvoice['language'] {
  if (value === 'he' || value === 'en' || value === 'mixed' || value === 'unknown') {
    return value;
  }
  return detectDocumentLanguage(rawText);
}

export class InvoiceNormalizationService {
  normalize(params: {
    rawResult: RawProcessingResult;
    draft: PostProcessedInvoiceDraft | null;
    overrides?: UploadManualOverrides;
  }): NormalizedInvoice {
    const base = params.draft || fallbackDraft(params.rawResult);
    const issues = [...(base.issues || [])];

    const currency = normalizeCurrency(base.currency);
    let subtotal = parseNullableNumber(base.subtotal);
    let taxAmount = parseNullableNumber(base.taxAmount);
    let totalAmount = parseNullableNumber(base.totalAmount);

    if (params.overrides?.manualTotalAmount != null && params.overrides.manualTotalAmount > 0) {
      totalAmount = params.overrides.manualTotalAmount;
    }

    if (currency === 'ILS' && totalAmount != null) {
      const normalized = normalizeIsraeliVatLine({
        amount: subtotal ?? 0,
        vat: taxAmount ?? 0,
        totalAmount,
        currency,
      });
      subtotal = normalized.amount || subtotal;
      taxAmount = normalized.vat || taxAmount;
      totalAmount = normalized.totalAmount || totalAmount;
    }

    let invoiceNumber = base.invoiceNumber?.trim() || null;
    if (params.overrides?.manualInvoiceNumber?.trim()) {
      invoiceNumber = params.overrides.manualInvoiceNumber.trim();
    } else if (params.overrides?.invoiceNumberSkipped) {
      invoiceNumber = null;
    }

    // Normalize payment details — prefer the draft (post-processed) value, fall back to raw fields.
    const paymentDetails: PaymentDetails | null =
      base.paymentDetails ??
      normalizePaymentDetails(params.rawResult.extractedFields || {});

    const normalizedInvoice: NormalizedInvoice = {
      documentType: normalizeDocumentType(base.documentType),
      language: normalizeLanguage(base.language, params.rawResult.rawText || ''),
      issuerName: base.issuerName?.trim() || null,
      recipientName: base.recipientName?.trim() || null,
      recipientTaxId: base.recipientTaxId?.trim() || null,
      supplierName: base.supplierName?.trim() || null,
      invoiceNumber,
      invoiceDate: normalizeDateInput(base.invoiceDate),
      currency,
      subtotal,
      taxAmount,
      totalAmount,
      withholdingTax: parseNullableNumber(base.withholdingTax),
      issuerTaxId: normalizeTaxId(base.issuerTaxId),
      category: base.category?.trim() || null,
      branch: base.branch?.trim() || null,
      address: base.address?.trim() || null,
      lineItems: normalizeLineItems(base.lineItems),
      serviceDescription: base.serviceDescription?.trim() || null,
      paymentDetails,
      confidence: {
        ocr: params.rawResult.confidence ?? null,
        postProcess: parseNullableNumber(base.postProcessConfidence),
      },
      issues,
      isIncome: base.isIncome,
    };

    if (!params.draft) {
      normalizedInvoice.issues.push('gemini_unavailable');
    }

    if (!normalizedInvoice.supplierName) {
      normalizedInvoice.issues.push('missing_supplier_name');
    }
    if (!normalizedInvoice.totalAmount || normalizedInvoice.totalAmount <= 0) {
      normalizedInvoice.issues.push('missing_total_amount');
    }
    if (!normalizedInvoice.invoiceDate) {
      normalizedInvoice.issues.push('missing_invoice_date');
    }

    return normalizedInvoice;
  }
}
