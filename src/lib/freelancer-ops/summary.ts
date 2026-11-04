import { getSettingsFirebase, listInvoicesFirebase } from '@/lib/firebase/app-data';
import { isSoftDeletedRecord } from '@/lib/records/soft-delete';
import { ISRAELI_UTILITY_QUERIES } from '@/lib/gmail/utility-bills';
import { normalizeFreelancerOpsProfile, type FreelancerBusinessType } from './profile';
import {
  buildThresholdMonitor,
  buildUpcomingDeadlines,
  requiresAllocationNumber,
  requiresDetailedVatReporting,
  type FreelancerOpsDeadline,
  type ThresholdMonitor,
} from './rules';

export interface InvoiceAgingBucket {
  count: number;
  totalOutstanding: number;
}

export interface InvoiceAgingSummary {
  current: InvoiceAgingBucket;
  days30: InvoiceAgingBucket;
  days60: InvoiceAgingBucket;
  days90Plus: InvoiceAgingBucket;
  totalOutstanding: number;
  overdueTotal: number;
  byClient: Array<{ clientName: string; count: number; totalOutstanding: number }>;
  allocationIssues: Array<{
    invoiceId: string;
    clientName: string;
    amountBeforeVat: number;
    invoiceDate: string;
  }>;
}

export interface UtilityBillStatus {
  provider: string;
  status: 'tracked' | 'missing' | 'not_tracked';
  missingCount: number;
  messages: string[];
}

export interface FreelancerOpsSummary {
  generatedAt: string;
  profile: ReturnType<typeof normalizeFreelancerOpsProfile>;
  annualRevenue: number;
  detailedVatRequired: boolean;
  thresholdMonitor: ThresholdMonitor;
  deadlines: FreelancerOpsDeadline[];
  invoiceAging: InvoiceAgingSummary;
  utilityBills: UtilityBillStatus[];
  accountantPackage: {
    period: string;
    missingDocumentsCount: number;
    invoiceCount: number;
    expenseCount: number;
    totalIncome: number;
    totalExpenses: number;
    vatToPay: number;
  };
}

type InvoiceLike = Record<string, unknown>;

function asNumber(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function asDate(value: unknown): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

function daysBetween(start: Date, end: Date): number {
  return Math.max(0, Math.floor((end.getTime() - start.getTime()) / 86_400_000));
}

function bucketForAge(ageDays: number): keyof Omit<InvoiceAgingSummary, 'totalOutstanding' | 'overdueTotal' | 'byClient' | 'allocationIssues'> {
  if (ageDays >= 90) return 'days90Plus';
  if (ageDays >= 60) return 'days60';
  if (ageDays >= 30) return 'days30';
  return 'current';
}

export function buildInvoiceAgingSummary(
  invoices: InvoiceLike[],
  businessType: FreelancerBusinessType,
  now: Date = new Date(),
): InvoiceAgingSummary {
  const summary: InvoiceAgingSummary = {
    current: { count: 0, totalOutstanding: 0 },
    days30: { count: 0, totalOutstanding: 0 },
    days60: { count: 0, totalOutstanding: 0 },
    days90Plus: { count: 0, totalOutstanding: 0 },
    totalOutstanding: 0,
    overdueTotal: 0,
    byClient: [],
    allocationIssues: [],
  };
  const byClient = new Map<string, { count: number; totalOutstanding: number }>();

  for (const invoice of invoices) {
    if (isSoftDeletedRecord(invoice)) continue;
    const totalAmount = asNumber(invoice.totalAmount);
    const paidAmount = asNumber(invoice.paidAmount);
    const outstanding = roundCurrency(Math.max(0, totalAmount - paidAmount));
    if (outstanding <= 0 || invoice.paymentStatus === 'paid') continue;

    const date = asDate(invoice.dueDate) || asDate(invoice.date) || now;
    const ageDays = daysBetween(date, now);
    const bucket = bucketForAge(ageDays);
    const clientName = String(invoice.senderName || invoice.customerName || 'Unknown');

    summary[bucket].count += 1;
    summary[bucket].totalOutstanding = roundCurrency(summary[bucket].totalOutstanding + outstanding);
    summary.totalOutstanding = roundCurrency(summary.totalOutstanding + outstanding);
    if (date < now) summary.overdueTotal = roundCurrency(summary.overdueTotal + outstanding);

    const client = byClient.get(clientName) || { count: 0, totalOutstanding: 0 };
    client.count += 1;
    client.totalOutstanding = roundCurrency(client.totalOutstanding + outstanding);
    byClient.set(clientName, client);

    const invoiceDate = asDate(invoice.date) || now;
    if (requiresAllocationNumber({
      businessType,
      amountBeforeVat: asNumber(invoice.amount),
      vatAmount: asNumber(invoice.vat),
      documentType: String(invoice.documentType || ''),
      date: invoiceDate,
    }) && !String(invoice.allocationNumber || '').trim()) {
      summary.allocationIssues.push({
        invoiceId: String(invoice.id || ''),
        clientName,
        amountBeforeVat: asNumber(invoice.amount),
        invoiceDate: invoiceDate.toISOString().slice(0, 10),
      });
    }
  }

  summary.byClient = Array.from(byClient.entries())
    .map(([clientName, value]) => ({ clientName, ...value }))
    .sort((a, b) => b.totalOutstanding - a.totalOutstanding);
  return summary;
}

export function buildUtilityBillStatus(
  missingDocumentAlerts: Array<{ label?: string; message?: string }>,
  enabled = true,
): UtilityBillStatus[] {
  return ISRAELI_UTILITY_QUERIES.map((provider) => {
    if (!enabled) {
      return { provider: provider.name, status: 'not_tracked', missingCount: 0, messages: [] };
    }
    const matches = missingDocumentAlerts.filter((alert) => {
      const text = `${alert.label || ''} ${alert.message || ''}`.toLowerCase();
      return text.includes(provider.name.toLowerCase());
    });
    return {
      provider: provider.name,
      status: matches.length > 0 ? 'missing' : 'tracked',
      missingCount: matches.length,
      messages: matches.map((alert) => String(alert.message || alert.label || '')),
    };
  });
}

export async function buildFreelancerOpsSummary(
  userId: string,
  now: Date = new Date(),
): Promise<FreelancerOpsSummary> {
  const settings = (await getSettingsFirebase(userId)) as Record<string, unknown> | null;
  const profile = normalizeFreelancerOpsProfile(settings);
  const year = now.getUTCFullYear();
  const { invoices } = await listInvoicesFirebase(userId, { page: 1, limit: 10_000 });
  const yearInvoices = invoices.filter((invoice) => {
    const date = asDate(invoice.date);
    return date && date.getUTCFullYear() === year;
  });
  const annualRevenue = roundCurrency(
    yearInvoices.reduce((sum, invoice) => {
      if (isSoftDeletedRecord(invoice)) return sum;
      return sum + asNumber(invoice.totalAmount);
    }, 0),
  );
  const firstIncomeDate = yearInvoices
    .map((invoice) => asDate(invoice.date))
    .filter((date): date is Date => Boolean(date))
    .sort((a, b) => a.getTime() - b.getTime())[0] || null;
  const { getAccountantReportData } = await import('@/lib/reports/generator');
  const accountantReport = await getAccountantReportData(userId, null);

  return {
    generatedAt: now.toISOString(),
    profile,
    annualRevenue,
    detailedVatRequired: requiresDetailedVatReporting(profile.annualTurnoverEstimate ?? annualRevenue),
    thresholdMonitor: buildThresholdMonitor({
      businessType: profile.businessType,
      annualRevenue,
      firstIncomeDate,
      now,
    }),
    deadlines: buildUpcomingDeadlines(profile, now),
    invoiceAging: buildInvoiceAgingSummary(invoices, profile.businessType, now),
    utilityBills: buildUtilityBillStatus(
      accountantReport.missingDocumentAlerts,
      profile.utilityBillTrackingEnabled,
    ),
    accountantPackage: {
      period: accountantReport.summary.period,
      missingDocumentsCount: accountantReport.missingDocumentAlerts.length,
      invoiceCount: accountantReport.invoices.length,
      expenseCount: accountantReport.expenses.length,
      totalIncome: accountantReport.summary.totalIncome,
      totalExpenses: accountantReport.summary.totalExpenses,
      vatToPay: accountantReport.summary.vatToPay,
    },
  };
}
