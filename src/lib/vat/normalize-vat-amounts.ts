/**
 * Correct common Israeli invoice mistakes:
 * - Model/OCR treats סה"כ כולל מע"מ as "total" but sets מע"מ = 18% of that gross (wrong).
 *   Correct VAT from gross: vat = total × (r / (1+r)), base = total − vat.
 */

export type MoneyLineInput = {
  amount: number;
  vat: number;
  totalAmount: number;
  currency?: string | null;
};

const EPS = 0.08;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** VAT rate as fraction, e.g. 0.18 */
export function normalizeIsraeliVatLine(line: MoneyLineInput, vatRate = 0.18): MoneyLineInput {
  const cur = String(line.currency || 'ILS').toUpperCase();
  if (cur !== 'ILS' && cur !== '₪') {
    return { ...line, currency: line.currency ?? 'ILS' };
  }

  let amount = Number(line.amount) || 0;
  let vat = Number(line.vat) || 0;
  let totalAmount = Number(line.totalAmount) || 0;

  if (totalAmount <= 0 && amount > 0) {
    totalAmount = round2(amount + vat);
  }
  if (totalAmount <= 0) {
    return { amount, vat, totalAmount, currency: line.currency ?? 'ILS' };
  }

  const vatFromInclusiveGross = round2((totalAmount * vatRate) / (1 + vatRate));
  const baseFromInclusiveGross = round2(totalAmount - vatFromInclusiveGross);

  const sumParts = round2(amount + vat);
  const sumOk = Math.abs(sumParts - totalAmount) <= Math.max(EPS, totalAmount * 0.015);

  // Trust explicit breakdown when it adds up
  if (sumOk && vat >= 0 && amount >= 0) {
    return { amount, vat, totalAmount, currency: line.currency ?? 'ILS' };
  }

  const naiveOnGross = round2(totalAmount * vatRate);
  const looksLikeWrongVatOnGross =
    vat > 0 &&
    Math.abs(vat - naiveOnGross) <= Math.max(0.5, totalAmount * 0.02) &&
    Math.abs(vat - vatFromInclusiveGross) > Math.max(0.5, totalAmount * 0.02);

  // VAT almost entire total — bad extraction
  const vatDominatesTotal = vat > totalAmount * 0.45;

  if (looksLikeWrongVatOnGross || vatDominatesTotal) {
    return {
      amount: baseFromInclusiveGross,
      vat: vatFromInclusiveGross,
      totalAmount,
      currency: line.currency ?? 'ILS',
    };
  }

  // Only total known / usable
  if (totalAmount > 0 && amount <= EPS && vat <= EPS) {
    return {
      amount: baseFromInclusiveGross,
      vat: vatFromInclusiveGross,
      totalAmount,
      currency: line.currency ?? 'ILS',
    };
  }

  return { amount, vat, totalAmount, currency: line.currency ?? 'ILS' };
}

export function periodToDateRange(period: string): { gte: Date; lt: Date } {
  const trimmed = period.trim();
  if (/^\d{4}$/.test(trimmed)) {
    const year = Number(trimmed);
    return {
      gte: new Date(year, 0, 1),
      lt: new Date(year + 1, 0, 1),
    };
  }

  const parts = period.split('-').map(Number);
  const isBimonthly = parts.length === 3;
  if (isBimonthly) {
    const [year, month1, month2] = parts;
    return {
      gte: new Date(year, month1 - 1, 1),
      lt: new Date(year, month2, 1),
    };
  }
  const [year, month] = parts;
  return {
    gte: new Date(year, month - 1, 1),
    lt: new Date(year, month, 1),
  };
}

export function dateToPeriod(dateInput: Date | string, isBimonthly = true): string {
  const d = new Date(dateInput);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  
  if (!isBimonthly) {
    return `${year}-${month.toString().padStart(2, '0')}`;
  }
  
  // Bi-monthly logic (Jan-Feb, Mar-Apr, ...)
  const startMonth = month % 2 === 0 ? month - 1 : month;
  const endMonth = startMonth + 1;
  return `${year}-${startMonth.toString().padStart(2, '0')}-${endMonth.toString().padStart(2, '0')}`;
}
