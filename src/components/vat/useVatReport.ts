'use client';

import { useCallback, useEffect, useState } from 'react';
import { VATSummary, VATReport, VATInsight, VatFilingReadiness } from '@/lib/vat/types';
import { normalizeVatReportDeadline } from '@/lib/vat/calculator';

export interface VatReportState {
  summary: VATSummary | null;
  currentReport: VATReport | null;
  readiness: VatFilingReadiness | null;
  insights: VATInsight[];
  loading: boolean;
  reload: () => void;
}

/**
 * Owns all VAT-report data fetching for the dashboard. Extracted verbatim from
 * the former VATDashboard monolith so the view layer stays declarative.
 *
 * Endpoints + envelope unwrapping + fire-and-forget insights behaviour are
 * preserved exactly; only the location of the code changed.
 */
export function useVatReport(period?: string): VatReportState {
  const [summary, setSummary] = useState<VATSummary | null>(null);
  const [currentReport, setCurrentReport] = useState<VATReport | null>(null);
  const [readiness, setReadiness] = useState<VatFilingReadiness | null>(null);
  const [insights, setInsights] = useState<VATInsight[]>([]);
  const [loading, setLoading] = useState(true);

  const loadDetailedReport = useCallback(async (targetPeriod: string) => {
    const response = await fetch(`/api/vat/report?period=${encodeURIComponent(targetPeriod)}`);
    // Route returns the unified envelope { success, data, error }.
    const data = (await response.json()).data ?? {};
    const report = data.report
      ? {
          ...data.report,
          deadline: normalizeVatReportDeadline(data.report.deadline),
        }
      : null;
    setCurrentReport(report);
    setReadiness(data.readiness || null);

    // AI insights call (Genkit/Gemini) can take 10-30s — fire and forget so
    // it never blocks the dashboard's initial render.
    void fetch('/api/vat/insights', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'analyze', report: data.report }),
    })
      .then((r) => r.json())
      .then((envelope) => setInsights(envelope.data?.insights || []))
      .catch((err) => {
        // Insights are non-critical — log and move on.
        console.warn('VAT insights failed:', err);
      });
  }, []);

  const loadVatSummary = useCallback(async () => {
    try {
      const response = await fetch(
        period
          ? `/api/vat/report?action=summary&period=${encodeURIComponent(period)}`
          : '/api/vat/report?action=summary',
        { credentials: 'same-origin' },
      );
      const envelope = await response.json();
      const data = (envelope.data ?? {}) as Partial<VATSummary> & { error?: string };
      if (!response.ok || typeof data.period !== 'string') {
        setSummary(null);
        return;
      }
      const nextDeadline = new Date(data.nextDeadline as string | Date);
      setSummary({
        period: data.period,
        totalIncome: Number(data.totalIncome ?? 0),
        totalExpenses: Number(data.totalExpenses ?? 0),
        outputVat: Number(data.outputVat ?? 0),
        inputVat: Number(data.inputVat ?? 0),
        netVat: Number(data.netVat ?? 0),
        withholdingTax: Number(data.withholdingTax ?? 0),
        nextDeadline: Number.isNaN(nextDeadline.getTime()) ? new Date() : nextDeadline,
        reportingPeriod: data.reportingPeriod === 'monthly' || data.reportingPeriod === 'bimonthly' || data.reportingPeriod === 'annual'
          ? data.reportingPeriod
          : 'bimonthly',
        isDue: Boolean(data.isDue),
        blockedInputVat: Number(data.blockedInputVat ?? 0),
        blockedExpenseCount: Number(data.blockedExpenseCount ?? 0),
        claimReadyInputVat: Number(data.claimReadyInputVat ?? data.inputVat ?? 0),
      });
      await loadDetailedReport(data.period);
    } catch (error) {
      console.error('Failed to load VAT summary:', error);
      setSummary(null);
      setReadiness(null);
    } finally {
      setLoading(false);
    }
  }, [loadDetailedReport, period]);

  useEffect(() => {
    setLoading(true);
    void loadVatSummary();
  }, [loadVatSummary]);

  const reload = useCallback(() => {
    setLoading(true);
    void loadVatSummary();
  }, [loadVatSummary]);

  return { summary, currentReport, readiness, insights, loading, reload };
}
