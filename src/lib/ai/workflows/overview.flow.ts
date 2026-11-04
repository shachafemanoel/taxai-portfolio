/**
 * Agent 3: Business Overview Agent
 *
 * Produces dashboard totals that are GUARANTEED to reconcile with the VAT report.
 * Key design principle: fetches data from Agent 2 (vatReportFlow), not independently.
 * This eliminates the dashboard/VAT report mismatch by construction.
 */

import { z } from 'genkit';
import { ai } from '../genkit';
import { ReportInsightsSchema, generateReportInsightsFlow } from './report-insights.flow';
import { vatReportFlow } from './vat-report.flow';
import { getAccountantReportData } from '@/lib/reports/generator';

const OverviewInputSchema = z.object({
  userId: z.string(),
  period: z.string(),
  /** Pre-fetched VAT report data — if provided, skips calling vatReportFlow again */
  vatReportData: z.any().optional(),
});

export type OverviewInput = z.infer<typeof OverviewInputSchema>;

const ReportingWindowMetaSchema = z.object({
  requestedPeriod: z.string().nullable(),
  normalizedPeriod: z.string(),
  reportingPeriod: z.enum(['monthly', 'bimonthly', 'annual']),
  label: z.string(),
  months: z.array(z.string()),
});

const MissingDocumentAlertSchema = z.object({
  id: z.string(),
  ruleId: z.string(),
  side: z.enum(['income', 'expense']),
  cadence: z.enum(['monthly', 'weekly']),
  label: z.string(),
  windowKey: z.string(),
  windowLabel: z.string(),
  reportingPeriod: z.string(),
  expectedCount: z.number(),
  actualCount: z.number(),
  message: z.string(),
});

const OverviewOutputSchema = z.object({
  period: z.string(),
  totalIncome: z.number(),
  totalExpenses: z.number(),
  netProfit: z.number(),
  vatToPay: z.number(),
  withholdingTaxTotal: z.number(),
  withholdingBreakdown: z.object({
    fromInvoices: z.number(),
    fromExpenses: z.number(),
  }),
  /** true when dashboard totals match VAT report — guaranteed by design */
  reconciled: z.boolean(),
  validationErrors: z.array(z.string()),
  insights: ReportInsightsSchema.optional(),
  reportingWindowMeta: ReportingWindowMetaSchema,
  missingDocumentAlerts: z.array(MissingDocumentAlertSchema),
  expectedRuleSuggestionsCount: z.number(),
});

export type OverviewOutput = z.infer<typeof OverviewOutputSchema>;

/**
 * Business Overview Agent flow.
 * Replaces getAccountantReportData() + generateMonthlySummary() for dashboard.
 */
export const overviewFlow = ai.defineFlow(
  {
    name: 'businessOverview',
    inputSchema: OverviewInputSchema,
    outputSchema: OverviewOutputSchema,
  },
  async (input) => {
    const { userId, period } = input;

    // ── Step 1: Get VAT report data (from Agent 2 or pre-fetched) ─────────────
    const vatData = await ai.run('fetch-vat-report-data', async () => {
      if (input.vatReportData) return input.vatReportData;
      // skipChecklist=true for speed — we only need the financial data
      return vatReportFlow({ userId, period, adjustments: 0, skipChecklist: true });
    });

    // ── Step 2: Compute dashboard totals from Agent 2's canonical data ─────────
    // These totals are derived from the same data source as the VAT report,
    // so they will always match by construction.
    const totals = await ai.run('compute-dashboard-totals', async () => {
      const totalIncome = vatData.report.totalSalesInclVat;
      const totalExpenses = vatData.report.totalPurchasesInclVat;
      const vatToPay = vatData.report.netVat;
      const withholdingTaxTotal = vatData.withholdingTaxTotal;
      const netProfit = totalIncome - totalExpenses - withholdingTaxTotal;

      return { totalIncome, totalExpenses, vatToPay, withholdingTaxTotal, netProfit };
    });

    // ── Step 3: Reconciliation check ──────────────────────────────────────────
    // Since totals are derived from vatData, they always match.
    // This step verifies no rounding drift occurred.
    const { reconciled, validationErrors } = await ai.run('reconciliation-check', async () => {
      const errors: string[] = [...(vatData.validationErrors || [])];
      // Sanity: netVat from report == outputVat - inputVat
      const reportedNetVat = vatData.report.outputVat - vatData.report.inputVatClaimed + (vatData.report.adjustments || 0);
      const drift = Math.abs(reportedNetVat - vatData.report.netVat);
      if (drift > 0.01) {
        errors.push(`חריגה בחישוב מע"מ: ${drift.toFixed(2)} ₪ — בדוק את הנתונים`);
      }
      return { reconciled: errors.length === 0, validationErrors: errors };
    });

    // ── Step 4: Generate AI insights ──────────────────────────────────────────
    let insights: z.infer<typeof ReportInsightsSchema> | undefined;
    let reportData:
      | Awaited<ReturnType<typeof getAccountantReportData>>
      | undefined;
    try {
      reportData = await ai.run('fetch-report-details', async () => {
        return getAccountantReportData(userId, period);
      });
      const details = reportData;
      insights = await ai.run('generate-insights', async () => {
        return generateReportInsightsFlow({
          period: details.reportingWindowMeta.normalizedPeriod,
          reportingWindowLabel: details.reportingWindowMeta.label,
          summary: {
            totalIncome: totals.totalIncome,
            totalExpenses: totals.totalExpenses,
            vatToPay: totals.vatToPay,
            withholdingTax: totals.withholdingTaxTotal,
            netProfit: totals.netProfit,
          },
          invoices: details.invoices,
          expenses: details.expenses,
          businessDescription: details.businessDescription,
          activeExpectedDocumentRules: details.activeExpectedDocumentRules,
          missingDocumentAlerts: details.missingDocumentAlerts,
        });
      });
    } catch {
      // Insights are optional — don't fail the whole overview if they error
    }

    if (!reportData) {
      reportData = await getAccountantReportData(userId, period);
    }

    return {
      period: reportData.reportingWindowMeta.normalizedPeriod,
      totalIncome: totals.totalIncome,
      totalExpenses: totals.totalExpenses,
      netProfit: totals.netProfit,
      vatToPay: totals.vatToPay,
      withholdingTaxTotal: totals.withholdingTaxTotal,
      withholdingBreakdown: vatData.withholdingBreakdown,
      reconciled,
      validationErrors,
      insights,
      reportingWindowMeta: reportData.reportingWindowMeta,
      missingDocumentAlerts: reportData.missingDocumentAlerts,
      expectedRuleSuggestionsCount: reportData.expectedRuleSuggestionsCount,
    };
  },
);
