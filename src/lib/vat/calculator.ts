/**
 * Israeli VAT Calculator
 * Implements Form 874 calculation logic
 * Based on israeli-vat-reporting skill
 */

import { VATReport, VATTransaction, VAT_DEDUCTION_RULES, type DeductionRule } from './types';

const VAT_RATE = 0.18; // 18% as of 2025

/**
 * Calculate output VAT from sales transactions
 */
export function calculateOutputVat(sales: VATTransaction[]): {
  totalSalesInclVat: number;
  zeroRatedSales: number;
  exemptSales: number;
  outputVat: number;
} {
  let totalSalesInclVat = 0;
  let zeroRatedSales = 0;
  let exemptSales = 0;
  let outputVat = 0;

  for (const sale of sales) {
    // Bug 6 fix: use stored totalAmount for Field 1, stored vat for Field 4.
    // Do not recalculate vat from amount — the stored values are already normalized.
    const { amount, vat, totalAmount, type } = sale;

    if (Math.abs(totalAmount - amount - vat) > 1.0) {
      console.warn(`[VAT] Sale ${sale.id} triple mismatch: totalAmount=${totalAmount}, amount+vat=${amount + vat} — using totalAmount`);
    }

    if (type === 'zero_rated') {
      zeroRatedSales += totalAmount;
      totalSalesInclVat += totalAmount;
    } else if (type === 'exempt') {
      exemptSales += totalAmount;
      totalSalesInclVat += totalAmount;
    } else {
      // Standard rate — use stored VAT, not recalculated
      outputVat += vat;
      totalSalesInclVat += totalAmount;
    }
  }

  return {
    totalSalesInclVat: Math.round(totalSalesInclVat * 100) / 100,
    zeroRatedSales: Math.round(zeroRatedSales * 100) / 100,
    exemptSales: Math.round(exemptSales * 100) / 100,
    outputVat: Math.round(outputVat * 100) / 100,
  };
}

/**
 * Calculate deductible input VAT from purchase transactions
 * Applies Israeli deduction rules
 */
export function calculateInputVat(
  purchases: VATTransaction[],
  // Optional per-user deduction rules (see deduction-config-repository).
  // Omitted ⇒ identical behavior to the hardcoded VAT_DEDUCTION_RULES.
  rules: Record<string, DeductionRule> = VAT_DEDUCTION_RULES,
): {
  totalPurchasesInclVat: number;
  inputVatClaimed: number;
} {
  let totalPurchasesInclVat = 0;
  let inputVatClaimed = 0;

  for (const purchase of purchases) {
    const { totalAmount, category = 'other', vat } = purchase;
    totalPurchasesInclVat += totalAmount;

    const deductibleVat =
      typeof purchase.deductibleVat === 'number'
        ? purchase.deductibleVat
        : vat * (rules[category] || rules.other || VAT_DEDUCTION_RULES.other).deductibleRatio;
    inputVatClaimed += deductibleVat;
  }

  return {
    totalPurchasesInclVat: Math.round(totalPurchasesInclVat * 100) / 100,
    inputVatClaimed: Math.round(inputVatClaimed * 100) / 100,
  };
}

/**
 * Calculate filing deadline for a given period
 * Deadline is 15th of the following month
 */
export function calculateDeadline(period: string): Date {
  const [year, month] = period.split('-').map(Number);

  // For bi-monthly: period format is "2026-01-02" (Jan-Feb)
  // For monthly: period format is "2026-01"
  const lastMonth = period.includes('-') && period.split('-').length === 3
    ? parseInt(period.split('-')[2])
    : month;

  // Deadline is 15th of the month following the last month of the period
  const deadlineMonth = lastMonth === 12 ? 1 : lastMonth + 1;
  const deadlineYear = lastMonth === 12 ? year + 1 : year;

  // Use noon UTC so JSON serialization and client parsing do not shift the
  // calendar date backward for common negative-offset timezones.
  return new Date(Date.UTC(deadlineYear, deadlineMonth - 1, 15, 12, 0, 0));
}

export function calculateFilingDeadlines(period: string): {
  manual: Date;
  online: Date;
  detailedPayment: Date;
} {
  const manual = calculateDeadline(period);
  const online = new Date(manual.getTime());
  online.setUTCDate(19);
  const detailedPayment = new Date(manual.getTime());
  detailedPayment.setUTCDate(23);
  return { manual, online, detailedPayment };
}

/**
 * Prepare complete VAT report (Form 874)
 */
export function prepareVatReport(
  period: string,
  sales: VATTransaction[],
  purchases: VATTransaction[],
  adjustments: number = 0,
  deductionRules?: Record<string, DeductionRule>,
): VATReport {
  const { totalSalesInclVat, zeroRatedSales, exemptSales, outputVat } = calculateOutputVat(sales);
  const { totalPurchasesInclVat, inputVatClaimed } = calculateInputVat(purchases, deductionRules);

  const netVat = Math.round((outputVat - inputVatClaimed + adjustments) * 100) / 100;
  const deadline = calculateDeadline(period);

  return {
    period,
    totalSalesInclVat,
    zeroRatedSales,
    exemptSales,
    outputVat,
    totalPurchasesInclVat,
    inputVatClaimed,
    netVat,
    adjustments,
    amountDue: netVat,
    deadline,
    filingStatus: 'draft',
  };
}

/**
 * Validate transactions before report generation
 */
export function validateTransactions(
  transactions: VATTransaction[]
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  for (const tx of transactions) {
    if (!tx.date) {
      errors.push(`Transaction ${tx.id} missing date`);
    }
    if (tx.amount < 0) {
      errors.push(`Transaction ${tx.id} has negative amount`);
    }
    if (tx.vat < 0) {
      errors.push(`Transaction ${tx.id} has negative VAT`);
    }
    // Check if VAT calculation is roughly correct for standard transactions
    if (tx.type === 'standard') {
      const expectedVat = Math.round(tx.amount * VAT_RATE * 100) / 100;
      const diff = Math.abs(tx.vat - expectedVat);
      if (diff > 1) { // Allow 1 NIS tolerance for rounding
        errors.push(
          `Transaction ${tx.id} VAT mismatch: expected ${expectedVat}, got ${tx.vat}`
        );
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Get bi-monthly period from a date
 * Returns format: "2026-01-02" for Jan-Feb period
 */
export function getBimonthlyPeriod(date: Date): string {
  const year = date.getFullYear();
  const month = date.getMonth() + 1; // 1-12

  const periodMap: Record<number, string> = {
    1: '01-02', 2: '01-02',
    3: '03-04', 4: '03-04',
    5: '05-06', 6: '05-06',
    7: '07-08', 8: '07-08',
    9: '09-10', 10: '09-10',
    11: '11-12', 12: '11-12',
  };

  return `${year}-${periodMap[month]}`;
}

/**
 * After JSON (fetch/API) `Date` fields arrive as ISO strings — normalize for display and math.
 */
export function normalizeVatReportDeadline(deadline: Date | string | number): Date {
  if (deadline instanceof Date && !Number.isNaN(deadline.getTime())) {
    return deadline;
  }
  const parsed = new Date(deadline);
  return parsed;
}

/**
 * Format VAT report for display
 */
export function formatVatReport(report: VATReport): string {
  const direction = report.amountDue > 0 ? 'TO PAY' : 'REFUND DUE';
  const formatter = new Intl.NumberFormat('he-IL', {
    style: 'currency',
    currency: 'ILS',
  });

  const deadlineDate = normalizeVatReportDeadline(
    report.deadline as Date | string | number
  );
  const deadlineLabel = Number.isNaN(deadlineDate.getTime())
    ? String(report.deadline)
    : deadlineDate.toLocaleDateString('he-IL');

  return `
=== Israeli VAT Report (Form 874) ===
Period: ${report.period}

Field 1 - Total Sales (incl VAT):      ${formatter.format(report.totalSalesInclVat)}
Field 2 - Zero-Rated Sales:            ${formatter.format(report.zeroRatedSales)}
Field 3 - Exempt Sales:                ${formatter.format(report.exemptSales)}
Field 4 - Output VAT:                  ${formatter.format(report.outputVat)}
Field 5 - Total Purchases (incl VAT):  ${formatter.format(report.totalPurchasesInclVat)}
Field 6 - Input VAT Claimed:           ${formatter.format(report.inputVatClaimed)}
Field 7 - Net VAT:                     ${formatter.format(report.netVat)}
Field 8 - Adjustments:                 ${formatter.format(report.adjustments)}
Field 9 - Amount Due:                  ${formatter.format(report.amountDue)} (${direction})

Deadline: ${deadlineLabel}
Status: ${report.filingStatus}

NOTE: This is a calculation estimate. Verify with your accountant.
  `.trim();
}
