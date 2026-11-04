import type { FreelancerBusinessType, FreelancerOpsProfile } from './profile';

export const FREELANCER_OPS_RULE_VERSION = 'IL-2026-v1';
export const OSEK_PATUR_2026_CEILING_ILS = 122_833;
export const DETAILED_VAT_TURNOVER_THRESHOLD_ILS = 500_000;

export type ThresholdBand = 'not_applicable' | 'ok' | 'info_70' | 'warning_85' | 'urgent_95' | 'exceeded';
export type DeadlineType =
  | 'vat'
  | 'bituach_leumi'
  | 'mkdamot'
  | 'annual_report'
  | 'osek_patur_declaration';

export interface AllocationRequirementInput {
  businessType: FreelancerBusinessType;
  amountBeforeVat: number;
  vatAmount: number;
  documentType?: string | null;
  date: Date;
}

export interface ThresholdMonitor {
  applies: boolean;
  annualRevenue: number;
  ceiling: number;
  percentage: number;
  band: ThresholdBand;
  projectedAnnualRevenue: number | null;
  projectionStatus: 'available' | 'projection_unavailable';
}

export interface FreelancerOpsDeadline {
  type: DeadlineType;
  period: string;
  dueDate: string;
  severity: 'info' | 'warning' | 'urgent' | 'overdue';
  preparationNotes: string[];
  sourceRule: string;
}

export function getAllocationThresholdIls(date: Date): number {
  if (date >= new Date(Date.UTC(2026, 5, 1))) return 5_000;
  if (date >= new Date(Date.UTC(2026, 0, 1))) return 10_000;
  return 20_000;
}

function isVatBearingTaxInvoice(documentType: string | null | undefined, vatAmount: number): boolean {
  if (vatAmount <= 0) return false;
  const type = String(documentType || '').trim().toLowerCase();
  if (!type) return true;
  return ['tax_invoice', 'tax_invoice_receipt', 'invoice', 'hashbonit_mas'].includes(type);
}

export function requiresAllocationNumber(input: AllocationRequirementInput): boolean {
  if (input.businessType !== 'osek_murshe') return false;
  if (!isVatBearingTaxInvoice(input.documentType, input.vatAmount)) return false;
  return input.amountBeforeVat > getAllocationThresholdIls(input.date);
}

export function buildThresholdMonitor(input: {
  businessType: FreelancerBusinessType;
  annualRevenue: number;
  now?: Date;
  firstIncomeDate?: Date | null;
}): ThresholdMonitor {
  const annualRevenue = Math.max(0, Number(input.annualRevenue || 0));
  const applies = input.businessType === 'osek_patur' || input.businessType === 'esek_zair';
  const percentage = OSEK_PATUR_2026_CEILING_ILS > 0
    ? Math.round((annualRevenue / OSEK_PATUR_2026_CEILING_ILS) * 10_000) / 100
    : 0;

  const band: ThresholdBand = !applies
    ? 'not_applicable'
    : annualRevenue >= OSEK_PATUR_2026_CEILING_ILS
      ? 'exceeded'
      : percentage >= 95
        ? 'urgent_95'
        : percentage >= 85
          ? 'warning_85'
          : percentage >= 70
            ? 'info_70'
            : 'ok';

  const now = input.now || new Date();
  const firstIncomeDate = input.firstIncomeDate || null;
  let projectedAnnualRevenue: number | null = null;

  if (applies && firstIncomeDate && annualRevenue > 0 && firstIncomeDate <= now) {
    const startOfYear = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
    const effectiveStart = firstIncomeDate > startOfYear ? firstIncomeDate : startOfYear;
    const elapsedDays = Math.max(
      1,
      Math.ceil((now.getTime() - effectiveStart.getTime()) / 86_400_000) + 1,
    );
    const daysInYear = isLeapYear(now.getUTCFullYear()) ? 366 : 365;
    projectedAnnualRevenue = Math.round((annualRevenue / elapsedDays) * daysInYear * 100) / 100;
  }

  return {
    applies,
    annualRevenue,
    ceiling: OSEK_PATUR_2026_CEILING_ILS,
    percentage,
    band,
    projectedAnnualRevenue,
    projectionStatus: projectedAnnualRevenue === null ? 'projection_unavailable' : 'available',
  };
}

function isLeapYear(year: number) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function adjustDeadlineForShabbat(date: Date): Date {
  const adjusted = new Date(date.getTime());
  if (adjusted.getUTCDay() === 6) adjusted.setUTCDate(adjusted.getUTCDate() + 1);
  return adjusted;
}

function severityForDueDate(dueDate: Date, now: Date): FreelancerOpsDeadline['severity'] {
  const days = Math.ceil((dueDate.getTime() - startOfUtcDay(now).getTime()) / 86_400_000);
  if (days < 0) return 'overdue';
  if (days <= 3) return 'urgent';
  if (days <= 7) return 'warning';
  return 'info';
}

function startOfUtcDay(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function makeDeadline(
  type: DeadlineType,
  period: string,
  dueDate: Date,
  now: Date,
  preparationNotes: string[],
  sourceRule: string,
): FreelancerOpsDeadline {
  const adjusted = adjustDeadlineForShabbat(dueDate);
  return {
    type,
    period,
    dueDate: isoDate(adjusted),
    severity: severityForDueDate(adjusted, now),
    preparationNotes,
    sourceRule,
  };
}

function monthPeriod(year: number, monthIndex: number) {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
}

function bimonthlyPeriod(year: number, startMonthIndex: number) {
  return `${year}-${String(startMonthIndex + 1).padStart(2, '0')}-${String(startMonthIndex + 2).padStart(2, '0')}`;
}

export function buildUpcomingDeadlines(
  profile: FreelancerOpsProfile,
  now: Date = new Date(),
  limit = 8,
): FreelancerOpsDeadline[] {
  const year = now.getUTCFullYear();
  const deadlines: FreelancerOpsDeadline[] = [];
  const years = [year, year + 1];
  const isDetailed = profile.vatFilingFrequency === 'detailed';

  for (const candidateYear of years) {
    if (profile.businessType === 'osek_murshe') {
      if (profile.vatFilingFrequency === 'monthly' || isDetailed) {
        for (let month = 0; month < 12; month += 1) {
          const dueDay = isDetailed ? 23 : 15;
          deadlines.push(makeDeadline(
            'vat',
            monthPeriod(candidateYear, month),
            new Date(Date.UTC(month === 11 ? candidateYear + 1 : candidateYear, month === 11 ? 0 : month + 1, dueDay)),
            now,
            ['Prepare sales invoices, purchase invoices, and review blocked input VAT before filing.'],
            isDetailed ? 'detailed_vat_monthly_23' : 'standard_vat_monthly_15',
          ));
        }
      } else {
        for (let month = 0; month < 12; month += 2) {
          deadlines.push(makeDeadline(
            'vat',
            bimonthlyPeriod(candidateYear, month),
            new Date(Date.UTC(month >= 10 ? candidateYear + 1 : candidateYear, month >= 10 ? 0 : month + 2, 15)),
            now,
            ['Prepare sales and purchase invoices, calculate output VAT minus claimable input VAT.'],
            'standard_vat_bimonthly_15',
          ));
        }
      }
    }

    for (let month = 0; month < 12; month += 1) {
      deadlines.push(makeDeadline(
        'bituach_leumi',
        monthPeriod(candidateYear, month),
        new Date(Date.UTC(month === 11 ? candidateYear + 1 : candidateYear, month === 11 ? 0 : month + 1, 15)),
        now,
        ['Verify the monthly advance amount from the latest Bituach Leumi assessment.'],
        'bituach_leumi_monthly_15',
      ));
    }

    if (profile.businessType === 'osek_murshe') {
      for (let month = 0; month < 12; month += 2) {
        deadlines.push(makeDeadline(
          'mkdamot',
          bimonthlyPeriod(candidateYear, month),
          new Date(Date.UTC(month >= 10 ? candidateYear + 1 : candidateYear, month >= 10 ? 0 : month + 2, 15)),
          now,
          ['Check the Tax Authority assessment letter for advance payment coupon amounts.'],
          'mkdamot_bimonthly_15',
        ));
      }
    }

    deadlines.push(makeDeadline(
      'annual_report',
      String(candidateYear - 1),
      new Date(Date.UTC(candidateYear, 3, 30)),
      now,
      ['Coordinate with the accountant and ensure all period packages are complete.'],
      'annual_report_april_30',
    ));

    if (profile.businessType === 'osek_patur' || profile.businessType === 'esek_zair') {
      deadlines.push(makeDeadline(
        'osek_patur_declaration',
        String(candidateYear - 1),
        new Date(Date.UTC(candidateYear, 0, 31)),
        now,
        ['Report previous year turnover to VAT and confirm the annual ceiling was not exceeded.'],
        'osek_patur_declaration_jan_31',
      ));
    }
  }

  return deadlines
    .filter((deadline) => new Date(`${deadline.dueDate}T00:00:00Z`) >= startOfUtcDay(now))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, limit);
}

export function requiresDetailedVatReporting(annualTurnover: number): boolean {
  return Number(annualTurnover || 0) > DETAILED_VAT_TURNOVER_THRESHOLD_ILS;
}
