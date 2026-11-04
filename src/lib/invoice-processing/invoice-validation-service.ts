import { findDuplicateDocumentFirebase } from '@/lib/firebase/app-data';
import { buildEmbeddingText, findSimilarDocuments, generateEmbedding } from '@/lib/ai/rag';
import { getSupplierInvoiceHint } from '@/lib/ai/upload-hints';
import { measureAsync } from '@/lib/performance/server-timing';
import type {
  FinalRecordKind,
  NormalizedInvoice,
  ValidationMessage,
  ValidationResult,
} from '@/lib/invoice-processing/types';

export interface ValidationOutcome {
  validation: ValidationResult;
  missing: {
    totalAmount: boolean;
    invoiceNumber: boolean;
  };
  duplicateWarning: string | null;
  hintInvoiceNumber: string | null;
}

function addIssue(list: ValidationMessage[], code: string, message: string) {
  list.push({ code, message });
}

function calculateLineItemsTotal(invoice: NormalizedInvoice) {
  return invoice.lineItems.reduce((sum, item) => sum + (item.amount || 0), 0);
}

function normalizedTaxId(value: string | null | undefined) {
  return String(value || '').replace(/\D/g, '');
}

async function findNearDuplicate(params: {
  userId: string;
  invoice: NormalizedInvoice;
  kind: FinalRecordKind;
  knownNearDuplicate?: Awaited<ReturnType<typeof findDuplicateDocumentFirebase>>['near'];
}): Promise<string | null> {
  const total = params.invoice.totalAmount || 0;
  if (total <= 0 || !params.invoice.supplierName) return null;

  const match = params.knownNearDuplicate;

  if (!match) {
    try {
      const embedding = await generateEmbedding(
        buildEmbeddingText({
          senderName: params.invoice.supplierName || '',
          taxId: params.invoice.issuerTaxId || '',
          isIncome: params.kind === 'invoice',
          category: params.invoice.category || '',
          totalAmount: params.invoice.totalAmount || 0,
          currency: params.invoice.currency || 'ILS',
          period: params.invoice.invoiceDate?.slice(0, 7) || '',
          invoiceNumber: params.invoice.invoiceNumber || '',
        }),
      );

      const similar = await findSimilarDocuments(embedding, params.userId, 3);
      const m = similar.find((row) => {
        if (row.similarity < 0.94) return false;
        const amountDiff = Math.abs(row.totalAmount - total);
        return amountDiff <= total * 0.02 + 1;
      });

      if (!m) return null;
      return `מסמך דומה כבר קיים: ${m.senderName} — ${m.totalAmount} ₪ (${String(m.date).slice(0, 10)})`;
    } catch {
      return null;
    }
  }

  return `מסמך דומה כבר קיים: ${match.name} — ${match.totalAmount} ₪`;
}

export class InvoiceValidationService {
  async validate(params: {
    userId: string;
    invoice: NormalizedInvoice;
    kind: FinalRecordKind;
    invoiceNumberSkipped?: boolean;
  }): Promise<ValidationOutcome> {
    const issues: ValidationMessage[] = [];
    const warnings: ValidationMessage[] = [];

    if (!params.invoice.supplierName) {
      addIssue(issues, 'missing_supplier_name', 'Missing supplier or counterparty name');
    }

    if (!normalizedTaxId(params.invoice.issuerTaxId)) {
      addIssue(warnings, 'missing_supplier_tax_id', 'Missing supplier tax ID');
    }

    const missingTotal = !params.invoice.totalAmount || params.invoice.totalAmount <= 0;
    if (missingTotal) {
      addIssue(issues, 'missing_total_amount', 'Missing or invalid total amount');
    }

    const missingInvoiceNumber = !params.invoice.invoiceNumber && !params.invoiceNumberSkipped;
    if (missingInvoiceNumber) {
      addIssue(issues, 'missing_invoice_number', 'Missing invoice or reference number');
    }

    if (!params.invoice.invoiceDate) {
      addIssue(issues, 'invalid_invoice_date', 'Missing or invalid invoice date');
    }

    if (params.invoice.documentType === 'other') {
      addIssue(issues, 'unsupported_document_type', 'The uploaded document is not an invoice, receipt, or credit note');
    }

    if (params.invoice.currency && !['ILS', 'USD', 'EUR'].includes(params.invoice.currency)) {
      addIssue(issues, 'unsupported_currency', `Unsupported currency: ${params.invoice.currency}`);
    }

    const subtotal = params.invoice.subtotal ?? 0;
    const vat = params.invoice.taxAmount ?? 0;
    const withholding = params.invoice.withholdingTax ?? 0;
    const totalAmount = params.invoice.totalAmount ?? null;
    if (totalAmount != null && Math.abs(subtotal + vat - withholding - totalAmount) > 1.5) {
      addIssue(warnings, 'vat_total_mismatch', 'Subtotal + VAT - withholding does not match total amount');
    }

    if (params.invoice.isIncome == null) {
      addIssue(warnings, 'unknown_income_or_expense', 'Could not determine whether the document is income or expense');
    }

    const lineItemsTotal = calculateLineItemsTotal(params.invoice);
    if (
      params.invoice.lineItems.length > 0 &&
      params.invoice.totalAmount &&
      Math.abs(lineItemsTotal - params.invoice.totalAmount) > 1.5
    ) {
      addIssue(issues, 'line_items_total_mismatch', 'Line items do not match the document total');
    }

    if (typeof params.invoice.confidence.ocr === 'number' && params.invoice.confidence.ocr < 0.55) {
      addIssue(issues, 'low_ocr_confidence', 'OCR confidence is low');
    }

    if (
      typeof params.invoice.confidence.postProcess === 'number' &&
      params.invoice.confidence.postProcess < 0.55
    ) {
      addIssue(warnings, 'low_post_process_confidence', 'Post-processing confidence is low');
    }

    const duplicateLookup = await measureAsync(
      'invoice-validation.duplicate-lookup',
      () => findDuplicateDocumentFirebase(params.userId, {
        invoiceNumber: params.invoice.invoiceNumber,
        supplierName: params.invoice.supplierName,
        supplierTaxId: params.invoice.issuerTaxId,
        totalAmount: params.invoice.totalAmount,
      }),
      { thresholdMs: 300 },
    );
    const exactDuplicate = duplicateLookup.exact;
    if (exactDuplicate) {
      addIssue(
        warnings,
        'duplicate_invoice_number',
        `חשבונית מספר ${params.invoice.invoiceNumber} של ${params.invoice.supplierName} כבר קיימת`,
      );
    }

    const nearDuplicate = !exactDuplicate
      ? await findNearDuplicate({ ...params, knownNearDuplicate: duplicateLookup.near })
      : null;
    if (nearDuplicate) {
      addIssue(warnings, 'near_duplicate', nearDuplicate);
    }

    const hintInvoiceNumber = await getSupplierInvoiceHint(
      params.userId,
      params.invoice.supplierName,
      params.invoice.issuerTaxId,
    );

    // ── Unrealistic amount guards ─────────────────────────────────────────────
    const UNREALISTIC_REJECT_THRESHOLD = 500_000;
    const UNREALISTIC_REVIEW_THRESHOLD = 100_000;

    const total = params.invoice.totalAmount;
    if (total != null && total > UNREALISTIC_REJECT_THRESHOLD) {
      addIssue(
        issues,
        'unrealistic_total_amount',
        `סכום ${total.toLocaleString('he-IL')} ₪ חורג מהסף המרבי (${UNREALISTIC_REJECT_THRESHOLD.toLocaleString('he-IL')} ₪) — נדחה אוטומטית`,
      );
    } else if (total != null && total > UNREALISTIC_REVIEW_THRESHOLD) {
      addIssue(
        warnings,
        'large_total_amount',
        `סכום גדול (${total.toLocaleString('he-IL')} ₪) — נדרשת בדיקה ידנית`,
      );
    } else if (total != null && total <= 0) {
      addIssue(warnings, 'zero_or_negative_amount', 'הסכום הכולל הוא אפס או שלילי');
    }

    let status: ValidationResult['status'] = 'approved';
    const blockingCodes = new Set([
      'unsupported_document_type',
      'unsupported_currency',
      'unrealistic_total_amount',
    ]);
    if (issues.some((issue) => blockingCodes.has(issue.code))) {
      status = 'rejected';
    } else if (issues.length > 0 || warnings.length > 0) {
      status = 'needs_review';
    }

    return {
      validation: {
        status,
        issues,
        warnings,
      },
      missing: {
        totalAmount: missingTotal,
        invoiceNumber: missingInvoiceNumber,
      },
      duplicateWarning:
        warnings.find((warning) => warning.code === 'duplicate_invoice_number' || warning.code === 'near_duplicate')
          ?.message || null,
      hintInvoiceNumber,
    };
  }
}
