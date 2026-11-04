/**
 * Israeli VAT period utilities for עוסק מורשה (VAT-registered business).
 *
 * Default: bi-monthly (דו-חודשי)
 * Monthly: for businesses with annual turnover > ~1.5M ILS
 *
 * Bi-monthly period keys (YYYY-MM-MM format from calculator.ts):
 *   Jan-Feb → "YYYY-01-02"
 *   Mar-Apr → "YYYY-03-04"
 *   May-Jun → "YYYY-05-06"
 *   Jul-Aug → "YYYY-07-08"
 *   Sep-Oct → "YYYY-09-10"
 *   Nov-Dec → "YYYY-11-12"
 *
 * Monthly period keys: "YYYY-MM"
 */

export type VatReportingPeriod = 'bimonthly' | 'monthly';

/** Returns bi-monthly period start/end dates for a given period key. */
export function getBimonthlyBounds(periodKey: string): { start: Date; end: Date } | null {
  // Format: "YYYY-MM-MM" (e.g. "2025-01-02")
  const bimonthlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(periodKey);
  if (bimonthlyMatch) {
    const year = parseInt(bimonthlyMatch[1], 10);
    const startMonth = parseInt(bimonthlyMatch[2], 10);
    const endMonth = parseInt(bimonthlyMatch[3], 10);
    const start = new Date(year, startMonth - 1, 1);
    const end = new Date(year, endMonth, 0); // last day of endMonth
    return { start, end };
  }

  // Format: "YYYY-MM" (monthly)
  const monthlyMatch = /^(\d{4})-(\d{2})$/.exec(periodKey);
  if (monthlyMatch) {
    const year = parseInt(monthlyMatch[1], 10);
    const month = parseInt(monthlyMatch[2], 10);
    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 0);
    return { start, end };
  }

  return null;
}

/**
 * Filing deadline: 19th of the month following the end of the VAT period.
 * (Israeli VAT Authority allows digital filing until the 19th.)
 */
export function getFilingDeadline(periodKey: string): Date | null {
  const bounds = getBimonthlyBounds(periodKey);
  if (!bounds) return null;
  const { end } = bounds;
  return new Date(end.getFullYear(), end.getMonth() + 1, 19);
}

/** Returns true if today is within 3 days of the filing deadline. */
export function isFilingDeadlineApproaching(periodKey: string, today: Date = new Date()): boolean {
  const deadline = getFilingDeadline(periodKey);
  if (!deadline) return false;
  const daysUntil = Math.ceil((deadline.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  return daysUntil >= 0 && daysUntil <= 3;
}

/** Human-readable Hebrew label for a VAT period. */
export function formatVatPeriodHebrew(periodKey: string): string {
  const hebrewMonths: Record<number, string> = {
    1: 'ינואר', 2: 'פברואר', 3: 'מרץ', 4: 'אפריל',
    5: 'מאי', 6: 'יוני', 7: 'יולי', 8: 'אוגוסט',
    9: 'ספטמבר', 10: 'אוקטובר', 11: 'נובמבר', 12: 'דצמבר',
  };

  const bimonthlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(periodKey);
  if (bimonthlyMatch) {
    const year = bimonthlyMatch[1];
    const startM = parseInt(bimonthlyMatch[2], 10);
    const endM = parseInt(bimonthlyMatch[3], 10);
    return `${hebrewMonths[startM]}-${hebrewMonths[endM]} ${year}`;
  }

  const monthlyMatch = /^(\d{4})-(\d{2})$/.exec(periodKey);
  if (monthlyMatch) {
    const year = monthlyMatch[1];
    const month = parseInt(monthlyMatch[2], 10);
    return `${hebrewMonths[month]} ${year}`;
  }

  return periodKey;
}
