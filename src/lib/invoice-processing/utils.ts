import type {
  DocumentLanguage,
  NormalizedInvoice,
  RawProcessingResult,
  UploadAiPreview,
} from '@/lib/invoice-processing/types';
import { parseMoney } from '@/lib/accounting/parse-money';

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Parse an amount string into a number, correctly handling Israeli and
 * European number formats without destroying decimal values.
 *
 * Supported formats:
 *   123.45        → 123.45   (standard decimal point)
 *   123,45        → 123.45   (comma as decimal — Israeli/European, ≤2 digits after comma)
 *   1,234.56      → 1234.56  (Anglo thousands + decimal point)
 *   1.234,56      → 1234.56  (European thousands + decimal comma)
 *   1,234         → 1234     (thousands only, no decimal)
 *   1.234         → 1234     (European thousands only — 3 digits after dot)
 *   ₪123.45       → 123.45   (currency prefix stripped)
 *
 * Rule: when both separators appear, the LAST one is the decimal separator.
 * When only one separator appears:
 *   - comma with ≤2 digits following → decimal comma
 *   - comma with 3 digits following  → thousands comma
 *   - dot  with exactly 3 digits following (no other dot) → thousands dot
 *   - otherwise                       → decimal dot
 */
export function parseNullableNumber(value: unknown): number | null {
  return parseMoney(value);
}


export function normalizeDateInput(value: unknown): string | null {
  if (value == null || value === '') return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }

  const raw = String(value).trim();
  if (!raw) return null;

  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return raw;

  const local = raw.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
  if (!local) return null;

  const day = Number(local[1]);
  const month = Number(local[2]);
  const yearValue = Number(local[3]);
  const year = local[3].length === 2 ? 2000 + yearValue : yearValue;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const date = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

export function normalizeCurrency(value: unknown): string | null {
  if (value == null || value === '') return null;

  const raw = String(value).trim().toUpperCase();
  if (!raw) return null;
  if (raw === '₪' || raw === 'NIS') return 'ILS';
  if (raw.includes('USD') || raw === '$') return 'USD';
  if (raw.includes('EUR') || raw === '€') return 'EUR';
  return raw;
}

export function normalizeTaxId(value: unknown): string | null {
  if (value == null || value === '') return null;

  const digits = String(value).replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 9) return null;
  return digits.slice(-9).padStart(9, '0');
}

export function detectDocumentLanguage(text: string): DocumentLanguage {
  const hebrew = (text.match(/[\u0590-\u05FF]/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  if (hebrew > 0 && latin > 0) return 'mixed';
  if (hebrew > 0) return 'he';
  if (latin > 0) return 'en';
  return 'unknown';
}

export function toUploadAiPreview(invoice: NormalizedInvoice, opts?: { summary?: string | null; verificationCorrections?: UploadAiPreview['verificationCorrections'] }): UploadAiPreview {
  return {
    senderName: invoice.supplierName ?? undefined,
    totalAmount: invoice.totalAmount ?? undefined,
    amount: invoice.subtotal ?? undefined,
    vat: invoice.taxAmount ?? undefined,
    withholdingTax: invoice.withholdingTax,
    date: invoice.invoiceDate ?? undefined,
    category: invoice.category ?? undefined,
    invoiceNumber: invoice.invoiceNumber,
    documentType: invoice.documentType ?? null,
    senderTaxId: invoice.issuerTaxId ?? null,
    paymentMethod: invoice.paymentDetails?.method ?? null,
    cardLastFour: invoice.paymentDetails?.cardLastFour ?? null,
    installments: invoice.paymentDetails?.installments ?? null,
    isIncome: invoice.isIncome,
    summary: opts?.summary ?? null,
    lineItems: invoice.lineItems?.length ? invoice.lineItems.map(li => ({
      description: li.description,
      quantity: li.quantity,
      unitPrice: li.unitPrice,
      amount: li.amount,
    })) : undefined,
    verificationCorrections: opts?.verificationCorrections,
  };
}

export function rawProcessingPreview(rawResult: RawProcessingResult | null): string {
  return rawResult?.rawText?.trim() || '';
}
