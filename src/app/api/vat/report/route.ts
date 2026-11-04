/**
 * VAT Report API
 * Generate VAT reports for specified periods.
 * Responses use the unified ApiEnvelope: { success, data, error, meta }.
 */

import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { httpError } from '@/lib/api/respond';
import { getVatSummary, getPendingVatPeriods } from '@/lib/vat/service';
import { formatVatReport } from '@/lib/vat/calculator';
import { vatReportFlow } from '@/lib/ai/workflows/vat-report.flow';
import { coerceCanonicalVatReadiness, coerceCanonicalVatReport } from '@/lib/vat/canonical';
import type { ReportingPeriod } from '@/lib/vat/types';

export const GET = withTaxContextEnvelope(async (context, req) => {
  const { searchParams } = new URL(req.url);
  const period = searchParams.get('period');
  const action = searchParams.get('action');

  if (action === 'summary') {
    return getVatSummary(context.userId, period);
  }

  if (action === 'pending') {
    const reportingPeriod =
      (searchParams.get('reportingPeriod') as ReportingPeriod | null) ?? 'bimonthly';
    const periods = await getPendingVatPeriods(context.userId, reportingPeriod);
    return { periods };
  }

  if (!period) {
    throw httpError('validation_error', 'Period parameter required', 400);
  }

  const adjustments = parseFloat(searchParams.get('adjustments') || '0');
  const result = await vatReportFlow({
    userId: context.userId,
    period,
    adjustments,
    skipChecklist: false,
  });

  const report = coerceCanonicalVatReport(result.period, result.report as Record<string, unknown>);
  const readiness = coerceCanonicalVatReadiness(result.readiness as Record<string, unknown>);

  return {
    report,
    validation: {
      valid: result.validationErrors.length === 0,
      errors: result.validationErrors,
    },
    readiness,
    checklist: result.checklist,
    formatted: formatVatReport(report),
  };
});

export const POST = withTaxContextEnvelope(async (context, req) => {
  const body = await req.json();
  const { period, adjustments = 0, action } = body;

  if (action === 'validate') {
    const result = await vatReportFlow({
      userId: context.userId,
      period,
      adjustments,
      skipChecklist: false,
    });
    return {
      valid: result.validationErrors.length === 0,
      errors: result.validationErrors,
      readiness: coerceCanonicalVatReadiness(result.readiness as Record<string, unknown>),
    };
  }

  if (action === 'submit') {
    const result = await vatReportFlow({
      userId: context.userId,
      period,
      adjustments,
      skipChecklist: false,
    });

    const readiness = coerceCanonicalVatReadiness(result.readiness as Record<string, unknown>);

    if (!readiness.ready) {
      throw httpError(
        'not_ready',
        'Cannot submit VAT report because the session is not ready.',
        409,
      );
    }

    const report = coerceCanonicalVatReport(result.period, result.report as Record<string, unknown>);

    // User-triggered SHAAM submission (the automated cron only drafts; see vat-auto-draft).
    const { submitVatReportToShaam } = await import('@/lib/vat/shaam');
    const shaamResult = await submitVatReportToShaam(context.userId, period, report);

    if (shaamResult.success && shaamResult.confirmationNumber) {
      const { findOpenTaxSessionForContext, updateTaxSessionStatusForContext } = await import(
        '@/lib/session/tax-session-service'
      );
      const { updateFirestoreTaxSession } = await import('@/lib/session/firestore-tax-session-store');

      const sessionContext = {
        userId: context.userId,
        business: { businessId: context.userId, country: 'IL' },
      };
      const openSession = await findOpenTaxSessionForContext(sessionContext);

      if (openSession) {
        await updateFirestoreTaxSession(context.userId, openSession.id, {
          shaamConfirmationNumber: shaamResult.confirmationNumber,
          shaamSubmittedAt: new Date(shaamResult.timestamp || Date.now()),
        });
        await updateTaxSessionStatusForContext(sessionContext, openSession.id, 'closed');
      }
    }

    return shaamResult;
  }

  throw httpError('validation_error', 'Invalid action', 400);
});
