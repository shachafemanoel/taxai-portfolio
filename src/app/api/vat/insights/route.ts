/**
 * VAT Insights API
 * Provides AI-powered insights and analysis.
 * Responses use the unified ApiEnvelope: { success, data, error, meta }.
 */

import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { httpError } from '@/lib/api/respond';
import { analyzeVatReport, askVatAgent, getVatFilingChecklist, readinessToInsights } from '@/lib/vat/ai-agent';
import { VATReport } from '@/lib/vat/types';
import { vatReportFlow } from '@/lib/ai/workflows/vat-report.flow';
import { getVatSummary } from '@/lib/vat/service';
import { coerceCanonicalVatReadiness, coerceCanonicalVatReport } from '@/lib/vat/canonical';

export const POST = withTaxContextEnvelope(async (context, req) => {
  const body = await req.json();
  const { action, report, question, context: questionContext } = body;

  if (action === 'analyze' && report) {
    const vatReport = report as VATReport;
    const canonical = await vatReportFlow({
      userId: context.userId,
      period: vatReport.period,
      adjustments: vatReport.adjustments ?? 0,
      skipChecklist: false,
    });
    const readiness = coerceCanonicalVatReadiness(canonical.readiness as Record<string, unknown>);
    const insights = [
      ...(await analyzeVatReport(vatReport)),
      ...readinessToInsights(readiness),
    ];
    const checklist = getVatFilingChecklist(vatReport);
    return { insights, checklist, readiness };
  }

  if (action === 'ask' && question) {
    const period =
      typeof questionContext?.report?.period === 'string'
        ? questionContext.report.period
        : typeof questionContext?.summary?.period === 'string'
          ? questionContext.summary.period
          : (await getVatSummary(context.userId)).period;
    const [summary, canonical] = await Promise.all([
      getVatSummary(context.userId, period),
      vatReportFlow({
        userId: context.userId,
        period,
        adjustments: questionContext?.report?.adjustments ?? 0,
        skipChecklist: false,
      }),
    ]);
    const answer = await askVatAgent({
      question,
      context: {
        ...questionContext,
        summary,
        report: coerceCanonicalVatReport(
          canonical.period,
          canonical.report as Record<string, unknown>,
        ),
        readiness: coerceCanonicalVatReadiness(
          canonical.readiness as Record<string, unknown>,
        ),
      },
    });
    return { answer };
  }

  throw httpError('validation_error', 'Invalid action', 400);
});
