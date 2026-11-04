import type { AccountantReportData } from '@/lib/reports/generator';
import { getSettingsFirebase, listInvoicesFirebase } from '@/lib/firebase/app-data';
import { isSoftDeletedRecord } from '@/lib/records/soft-delete';
import { buildInvoiceAgingSummary } from './summary';
import { normalizeFreelancerOpsProfile } from './profile';

export interface FreelancerOpsAccountantPackage {
  period: string;
  coverSheet: {
    totalRevenue: number;
    totalExpenses: number;
    netIncome: number;
    vatCollected: number;
    vatPaidOnExpenses: number;
    netVatPayable: number;
    annualRevenueTotal: number;
    invoiceCount: number;
    expenseCount: number;
    missingDocumentsCount: number;
    outstandingInvoicesTotal: number;
    overdueInvoicesTotal: number;
  };
  missingDocuments: AccountantReportData['missingDocumentAlerts'];
  sourceLinks: Array<{
    kind: 'invoice' | 'expense';
    date: string;
    label: string;
    link: string | null;
  }>;
}

function toYear(value: string | null | undefined) {
  const match = String(value || '').match(/^(\d{4})/);
  return match ? Number(match[1]) : new Date().getUTCFullYear();
}

export async function buildFreelancerOpsAccountantPackage(
  userId: string,
  period?: string | null,
): Promise<FreelancerOpsAccountantPackage> {
  const { getAccountantReportData } = await import('@/lib/reports/generator');
  const report = await getAccountantReportData(userId, period);
  const settings = (await getSettingsFirebase(userId)) as Record<string, unknown> | null;
  const profile = normalizeFreelancerOpsProfile(settings);
  const year = toYear(report.summary.period);
  const { invoices } = await listInvoicesFirebase(userId, { page: 1, limit: 10_000 });
  const annualRevenueTotal = invoices.reduce((sum, invoice) => {
    const date = new Date(String(invoice.date || ''));
    if (Number.isNaN(date.getTime()) || date.getUTCFullYear() !== year) return sum;
    if (isSoftDeletedRecord(invoice)) return sum;
    return sum + Number(invoice.totalAmount || 0);
  }, 0);
  const aging = buildInvoiceAgingSummary(invoices, profile.businessType);

  return {
    period: report.summary.period,
    coverSheet: {
      totalRevenue: report.summary.totalIncome,
      totalExpenses: report.summary.totalExpenses,
      netIncome: report.summary.netProfit,
      vatCollected: report.summary.vatIncome,
      vatPaidOnExpenses: report.summary.vatExpenses,
      netVatPayable: report.summary.vatToPay,
      annualRevenueTotal: Math.round(annualRevenueTotal * 100) / 100,
      invoiceCount: report.invoices.length,
      expenseCount: report.expenses.length,
      missingDocumentsCount: report.missingDocumentAlerts.length,
      outstandingInvoicesTotal: aging.totalOutstanding,
      overdueInvoicesTotal: aging.overdueTotal,
    },
    missingDocuments: report.missingDocumentAlerts,
    sourceLinks: [
      ...report.invoices.map((invoice) => ({
        kind: 'invoice' as const,
        date: invoice.date,
        label: invoice.sender,
        link: invoice.link,
      })),
      ...report.expenses.map((expense) => ({
        kind: 'expense' as const,
        date: expense.date,
        label: expense.description,
        link: expense.link,
      })),
    ],
  };
}
