import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { listExpensesFirebase, listInvoicesFirebase } from '@/lib/firebase/app-data';
import { getUserSettingsConfig } from '@/lib/settings/user-config';
import { getDateRangeForReportingWindow, getReportingWindowMeta } from '@/lib/reporting/windows';
import { suggestExpectedDocumentRules } from '@/lib/expected-documents';

function clampLookbackMonths(value: unknown) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 6;
  return Math.min(Math.max(Math.round(parsed), 2), 18);
}

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export const POST = withTaxContextEnvelope(async (context, req) => {
    const user = { id: context.userId };

    const body =
      req.headers.get('content-type')?.includes('application/json') ? await req.json() : {};
    const settings = await getUserSettingsConfig(user.id);
    const reportingWindowMeta = getReportingWindowMeta(
      typeof body?.period === 'string' ? body.period : null,
      settings.reportingPeriod,
    );
    const lookbackMonths = clampLookbackMonths(body?.lookbackMonths);
    const { endExclusive } = getDateRangeForReportingWindow(reportingWindowMeta.normalizedPeriod);
    const lookbackStart = new Date(
      endExclusive.getFullYear(),
      endExclusive.getMonth() - lookbackMonths,
      1,
      12,
      0,
      0,
      0,
    );

    const monthlyPeriods = Array.from({ length: lookbackMonths }, (_, index) => {
      const cursor = new Date(endExclusive.getFullYear(), endExclusive.getMonth() - index - 1, 1, 12, 0, 0, 0);
      return monthKey(cursor);
    });

    const invoicePages = await Promise.all(
      monthlyPeriods.map((period) => listInvoicesFirebase(user.id, { period, page: 1, limit: 1000 })),
    );
    const expensePages = await Promise.all(
      monthlyPeriods.map((period) => listExpensesFirebase(user.id, { period, page: 1, limit: 1000 })),
    );

    const invoices = invoicePages.flatMap((page) =>
      page.invoices.map((invoice: Record<string, unknown>) => ({
        date: typeof invoice.date === 'string' ? invoice.date : String(invoice.date || ''),
        senderName: typeof invoice.senderName === 'string' ? invoice.senderName : null,
        senderEmail: typeof invoice.senderEmail === 'string' ? invoice.senderEmail : null,
      })),
    );
    const expenses = expensePages.flatMap((page) =>
      page.expenses.map((expense: Record<string, unknown>) => ({
        date: typeof expense.date === 'string' ? expense.date : String(expense.date || ''),
        description: typeof expense.description === 'string' ? expense.description : null,
        senderEmail: typeof expense.senderEmail === 'string' ? expense.senderEmail : null,
        category: typeof expense.category === 'string' ? expense.category : null,
      })),
    );

    const suggestions = suggestExpectedDocumentRules({
      businessDescription: settings.businessDescription,
      invoices,
      expenses,
      existingRules: settings.expectedDocumentRules,
      lookbackMonths,
    });

    return {
      reportingWindowMeta,
      lookbackMonths,
      suggestions,
    };
});
