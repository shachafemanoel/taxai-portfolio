import { overviewFlow } from '@/lib/ai/workflows/overview.flow';
import { getProductState } from '@/lib/product/state';
import { getReportingWindowMeta } from '@/lib/reporting/windows';
import { buildAssistantDashboardData } from '@/lib/dashboard/assistant-widgets';
import type { AssistantDashboardData } from '@/lib/dashboard/assistant-types';
import type { ReportingPeriod } from '@/lib/vat/types';

export async function loadAssistantDashboardData(
  userId: string,
  requestedPeriod?: string | null,
  reportingPeriod: ReportingPeriod = 'bimonthly',
): Promise<AssistantDashboardData> {
  const meta = getReportingWindowMeta(requestedPeriod, reportingPeriod);

  const [overview, productState] = await Promise.all([
    overviewFlow({
      userId,
      period: meta.normalizedPeriod,
    }),
    getProductState(userId, { skipDocumentReport: true }),
  ]);

  const productStateWithReportSummary = {
    ...productState,
    documentSummary: {
      ...productState.documentSummary,
      missingAlerts: overview.missingDocumentAlerts.length,
      expectedRuleSuggestionsCount: overview.expectedRuleSuggestionsCount,
    },
  };

  return buildAssistantDashboardData(
    {
      period: overview.period ?? meta.normalizedPeriod,
      totalIncome: Number(overview.totalIncome ?? 0),
      totalExpenses: Number(overview.totalExpenses ?? 0),
      vatToPay: Number(overview.vatToPay ?? 0),
      netProfit: Number(overview.netProfit ?? 0),
      insights: overview.insights
        ? {
            summary: overview.insights.summary,
            warnings: overview.insights.warnings,
            businessHealthScore: overview.insights.businessHealthScore,
          }
        : null,
    },
    productStateWithReportSummary,
    {
      period: meta.normalizedPeriod,
      periodLabel: meta.label,
      reportingPeriod: meta.reportingPeriod,
      months: meta.months,
    },
  );
}
