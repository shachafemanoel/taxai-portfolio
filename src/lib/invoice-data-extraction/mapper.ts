import { parseMoneyDetailed } from '@/lib/accounting/parse-money';
import type {
  VendorInvoiceRecord,
} from '@/lib/invoice-data-extraction/types';
import type {
  DocumentLanguage,
  DocumentType,
  PostProcessedInvoiceDraft,
  RawProcessingResult,
} from '@/lib/invoice-processing/types';

function firstRecord(output: unknown): VendorInvoiceRecord {
  if (Array.isArray(output)) {
    const row = output.find((item) => item && typeof item === 'object');
    return (row || {}) as VendorInvoiceRecord;
  }
  if (output && typeof output === 'object') {
    const obj = output as Record<string, unknown>;
    for (const key of ['data', 'rows', 'invoices', 'results', 'documents']) {
      const value = obj[key];
      if (Array.isArray(value)) return firstRecord(value);
    }
    return obj;
  }
  return {};
}

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function pick(source: VendorInvoiceRecord, names: string[]): unknown {
  const normalized = new Map(Object.entries(source).map(([key, value]) => [normalizeKey(key), value]));
  for (const name of names) {
    const value = normalized.get(normalizeKey(name));
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return null;
}

function asString(value: unknown): string | null {
  if (value == null || value === '') return null;
  const text = String(value).trim();
  return text || null;
}

function asBoolean(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  const text = asString(value)?.toLowerCase();
  if (!text) return null;
  if (['true', 'yes', '1', 'כן'].includes(text)) return true;
  if (['false', 'no', '0', 'לא'].includes(text)) return false;
  return null;
}

function parseMoneyField(value: unknown): { value: number | null; issue?: string } {
  const parsed = parseMoneyDetailed(value, { strongContext: true });
  return { value: parsed.value, issue: parsed.reviewReason };
}

function normalizeDocumentType(value: unknown): DocumentType | null {
  const text = asString(value)?.toLowerCase().replace(/\s+/g, '_') || '';
  if (
    text === 'tax_invoice' ||
    text === 'invoice' ||
    text === 'receipt' ||
    text === 'tax_invoice_receipt' ||
    text === 'credit_note' ||
    text === 'other'
  ) {
    return text;
  }
  if (text.includes('credit')) return 'credit_note';
  if (text.includes('receipt') && text.includes('invoice')) return 'tax_invoice_receipt';
  if (text.includes('receipt')) return 'receipt';
  if (text.includes('invoice')) return 'tax_invoice';
  return null;
}

function normalizeIncome(value: unknown): boolean | null {
  const text = asString(value)?.toLowerCase();
  if (!text) return null;
  if (text === 'income' || text === 'הכנסה') return true;
  if (text === 'expense' || text === 'הוצאה') return false;
  return null;
}

function parseLineItems(value: unknown): PostProcessedInvoiceDraft['lineItems'] {
  const raw = typeof value === 'string' ? value.trim() : value;
  let parsed = raw;
  if (typeof raw === 'string' && raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const row = item as Record<string, unknown>;
      return {
        description: asString(row.description ?? row.Description ?? row.item ?? row.Item),
        quantity: parseMoneyDetailed(row.quantity ?? row.Quantity, { allowIdentityLike: true }).value,
        unitPrice: parseMoneyDetailed(row.unitPrice ?? row.unit_price ?? row['Unit Price'], { strongContext: true }).value,
        amount: parseMoneyDetailed(row.amount ?? row.Amount ?? row.total ?? row.Total, { strongContext: true }).value,
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
}

export function mapInvoiceDataExtractionOutputToDraft(output: unknown): {
  draft: PostProcessedInvoiceDraft;
  rawRecord: VendorInvoiceRecord;
  extractionMeta: Record<string, unknown>;
} {
  const rawRecord = firstRecord(output);
  const subtotal = parseMoneyField(pick(rawRecord, ['Subtotal Amount', 'subtotalAmount', 'subtotal']));
  const vat = parseMoneyField(pick(rawRecord, ['VAT Amount', 'vatAmount', 'taxAmount']));
  const total = parseMoneyField(pick(rawRecord, ['Total Amount', 'totalAmount', 'grandTotal']));
  const withholding = parseMoneyField(pick(rawRecord, ['Withholding Tax Amount', 'withholdingTaxAmount', 'withholdingTax']));
  const netPaid = parseMoneyField(pick(rawRecord, ['Net Paid Amount', 'netPaidAmount']));
  const reviewReasons = asString(pick(rawRecord, ['Review Reasons', 'reviewReasons']));
  const parserIssues = [subtotal.issue, vat.issue, total.issue, withholding.issue, netPaid.issue].filter(Boolean) as string[];

  const invoiceNumber =
    asString(pick(rawRecord, ['Invoice Number', 'invoiceNumber'])) ||
    asString(pick(rawRecord, ['Document Number', 'documentNumber'])) ||
    asString(pick(rawRecord, ['Receipt Number', 'receiptNumber']));

  const draft: PostProcessedInvoiceDraft = {
    documentType: normalizeDocumentType(pick(rawRecord, ['Document Type', 'documentType'])),
    language: 'unknown' as DocumentLanguage,
    supplierName: asString(pick(rawRecord, ['Issuer Name', 'issuerName'])),
    issuerName: asString(pick(rawRecord, ['Issuer Name', 'issuerName'])),
    recipientName: asString(pick(rawRecord, ['Recipient Name', 'recipientName'])),
    recipientTaxId: asString(pick(rawRecord, ['Recipient Tax ID', 'recipientTaxId'])),
    invoiceNumber,
    invoiceDate: asString(pick(rawRecord, ['Document Date', 'documentDate', 'invoiceDate'])),
    currency: asString(pick(rawRecord, ['Currency', 'currency'])) || 'ILS',
    subtotal: subtotal.value,
    taxAmount: vat.value,
    totalAmount: total.value,
    withholdingTax: withholding.value,
    issuerTaxId: asString(pick(rawRecord, ['Issuer Tax ID', 'issuerTaxId', 'senderTaxId'])),
    category: asString(pick(rawRecord, ['Suggested Category', 'suggestedCategory'])),
    branch: null,
    address: null,
    lineItems: parseLineItems(pick(rawRecord, ['Line Items', 'lineItems'])),
    serviceDescription: null,
    paymentDetails: null,
    postProcessConfidence: asBoolean(pick(rawRecord, ['Needs Review', 'needsReview'])) ? 0.75 : 0.95,
    issues: [
      ...(asBoolean(pick(rawRecord, ['Needs Review', 'needsReview'])) ? ['vendor_needs_review'] : []),
      ...parserIssues,
      ...(reviewReasons ? [reviewReasons] : []),
    ],
    isIncome: normalizeIncome(pick(rawRecord, ['Income Or Expense', 'incomeOrExpense'])),
  };

  return {
    draft,
    rawRecord,
    extractionMeta: {
      classificationEvidence: asString(pick(rawRecord, ['Classification Evidence', 'classificationEvidence', 'Extraction Evidence', 'extractionEvidence'])),
      amountsEvidence: asString(pick(rawRecord, ['Amounts Evidence', 'amountsEvidence', 'Extraction Evidence', 'extractionEvidence'])),
      withholdingEvidence: asString(pick(rawRecord, ['Withholding Evidence', 'withholdingEvidence', 'Extraction Evidence', 'extractionEvidence'])),
      extractionEvidence: asString(pick(rawRecord, ['Extraction Evidence', 'extractionEvidence'])),
      netPaidAmount: netPaid.value,
      reviewReasons,
    },
  };
}

export function buildInvoiceDataExtractionRawResult(params: {
  output: unknown;
  extractionId?: string;
  uploadSessionId?: string;
  sourceFileUrl?: string | null;
}): RawProcessingResult {
  const mapped = mapInvoiceDataExtractionOutputToDraft(params.output);
  return {
    rawText: `Structured Extraction (InvoiceDataExtraction): ${JSON.stringify(mapped.rawRecord)}`,
    provider: 'invoice_data_extraction',
    rawJson: params.output,
    extractionMeta: {
      ...mapped.extractionMeta,
      extractionId: params.extractionId,
      uploadSessionId: params.uploadSessionId,
    },
    detectedDocumentType: mapped.draft.documentType,
    extractedFields: {
      ...mapped.rawRecord,
      issuer_name: mapped.draft.issuerName,
      issuer_tax_id: mapped.draft.issuerTaxId,
      recipient_name: mapped.draft.recipientName,
      recipient_tax_id: mapped.draft.recipientTaxId,
      invoice_number: mapped.draft.invoiceNumber,
      invoice_date: mapped.draft.invoiceDate,
      net_amount: mapped.draft.subtotal,
      subtotal: mapped.draft.subtotal,
      total_tax_amount: mapped.draft.taxAmount,
      vat_amount: mapped.draft.taxAmount,
      total_amount: mapped.draft.totalAmount,
      withholding_tax: mapped.draft.withholdingTax,
      line_items: mapped.draft.lineItems,
      documentType: mapped.draft.documentType,
      issuerName: mapped.draft.issuerName,
      issuerTaxId: mapped.draft.issuerTaxId,
      recipientName: mapped.draft.recipientName,
      recipientTaxId: mapped.draft.recipientTaxId,
      invoiceNumber: mapped.draft.invoiceNumber,
      invoiceDate: mapped.draft.invoiceDate,
      currency: mapped.draft.currency,
      vatAmount: mapped.draft.taxAmount,
      totalAmount: mapped.draft.totalAmount,
      withholdingTax: mapped.draft.withholdingTax,
      lineItems: mapped.draft.lineItems,
      isIncome: mapped.draft.isIncome,
    },
    tables: [],
    confidence: mapped.draft.postProcessConfidence,
    sourceFileUrl: params.sourceFileUrl ?? null,
  };
}
