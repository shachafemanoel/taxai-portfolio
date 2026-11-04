import { getMonthlyReportFromFirebase } from '@/lib/firebase/app-data';
import {
  evaluateMissingDocumentAlerts,
  type ExpectedDocumentRule,
} from '@/lib/expected-documents';
import { getUserSettingsConfig } from '@/lib/settings/user-config';
import { getReportingWindowMeta } from '@/lib/reporting/windows';

export interface MonthlySummary {
  period: string;
  totalIncome: number;
  totalExpenses: number;
  vatIncome: number;
  vatExpenses: number;
  withholdingTax: number;
  netProfit: number;
  vatToPay: number;
}

export interface AccountantReportData {
  summary: MonthlySummary;
  invoices: Array<{
    date: string;
    sender: string;
    senderEmail?: string | null;
    total: number;
    vat: number;
    withholdingTax: number;
    invoiceNumber: string | null;
    senderTaxId: string | null;
    category?: string | null;
    link: string | null;
  }>;
  expenses: Array<{
    date: string;
    description: string;
    senderEmail?: string | null;
    total: number;
    vat: number;
    invoiceNumber: string | null;
    supplierTaxId: string | null;
    category?: string | null;
    link: string | null;
  }>;
  reportingWindowMeta: ReturnType<typeof getReportingWindowMeta>;
  missingDocumentAlerts: ReturnType<typeof evaluateMissingDocumentAlerts>;
  businessDescription: string;
  activeExpectedDocumentRules: ExpectedDocumentRule[];
  expectedRuleSuggestionsCount: number;
}

export const getAccountantReportData = async (
  userId: string,
  requestedPeriod?: string | null,
): Promise<AccountantReportData> => {
  const settings = await getUserSettingsConfig(userId);
  const reportingWindowMeta = getReportingWindowMeta(requestedPeriod, settings.reportingPeriod);
  const period = reportingWindowMeta.normalizedPeriod;

  const report = await getMonthlyReportFromFirebase(userId, period);
  const invoices = report.invoices.map((inv) => ({
    ...inv,
    senderEmail: null,
    category: null,
  }));
  const expenses = report.expenses.map((exp) => ({
    ...exp,
    senderEmail: null,
    category: null,
  }));

  return {
    ...report,
    reportingWindowMeta,
    missingDocumentAlerts: evaluateMissingDocumentAlerts({
      reportingWindow: reportingWindowMeta,
      rules: settings.expectedDocumentRules,
      invoices: invoices.map((inv) => ({
        date: inv.date,
        senderName: inv.sender,
        senderEmail: inv.senderEmail,
        category: inv.category,
      })),
      expenses: expenses.map((exp) => ({
        date: exp.date,
        description: exp.description,
        senderEmail: exp.senderEmail,
        category: exp.category,
      })),
    }),
    businessDescription: settings.businessDescription,
    activeExpectedDocumentRules: settings.expectedDocumentRules.filter((rule) => rule.status === 'active'),
    expectedRuleSuggestionsCount: settings.expectedDocumentRules.filter((rule) => rule.status === 'suggested').length,
  };
};
