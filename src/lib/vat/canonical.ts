import type { ClaimEligibility, VATReport, VatFilingReadiness } from './types';

function asNumber(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asClaimEligibility(value: unknown): ClaimEligibility {
  return value === 'claimable' || value === 'needs_review' || value === 'not_claimable'
    ? value
    : 'needs_review';
}

export function coerceCanonicalVatReport(period: string, raw: Record<string, unknown>): VATReport {
  return {
    period,
    totalSalesInclVat: asNumber(raw.totalSalesInclVat),
    zeroRatedSales: asNumber(raw.zeroRatedSales),
    exemptSales: asNumber(raw.exemptSales),
    outputVat: asNumber(raw.outputVat),
    totalPurchasesInclVat: asNumber(raw.totalPurchasesInclVat),
    inputVatClaimed: asNumber(raw.inputVatClaimed),
    netVat: asNumber(raw.netVat),
    adjustments: asNumber(raw.adjustments),
    amountDue: asNumber(raw.amountDue),
    deadline: asString(raw.deadline),
    filingStatus:
      raw.filingStatus === 'draft' ||
      raw.filingStatus === 'ready' ||
      raw.filingStatus === 'submitted' ||
      raw.filingStatus === 'paid'
        ? raw.filingStatus
        : 'draft',
  };
}

export function coerceCanonicalVatReadiness(raw: Record<string, unknown>): VatFilingReadiness {
  return {
    claimReadyInputVat: asNumber(raw.claimReadyInputVat),
    blockedInputVat: asNumber(raw.blockedInputVat),
    blockedExpenseCount: asNumber(raw.blockedExpenseCount),
    complianceIssues: Array.isArray(raw.complianceIssues) ? raw.complianceIssues.map(String) : [],
    readinessNotes: Array.isArray(raw.readinessNotes) ? raw.readinessNotes.map(String) : [],
    riskFlags: Array.isArray(raw.riskFlags) ? raw.riskFlags.map(String) : [],
    blockedExpenses: Array.isArray(raw.blockedExpenses)
      ? raw.blockedExpenses.map((row) => {
          const item = row as Record<string, unknown>;
          return {
            expenseId: asString(item.expenseId),
            description: asString(item.description),
            vat: asNumber(item.vat),
            claimEligibility: asClaimEligibility(item.claimEligibility),
            reviewReasons: Array.isArray(item.reviewReasons)
              ? item.reviewReasons.map(String)
              : [],
            allocationNumberRequired: Boolean(item.allocationNumberRequired),
            allocationNumberPresent: Boolean(item.allocationNumberPresent),
          };
        })
      : [],
    manualDeadline: asString(raw.manualDeadline),
    onlineDeadline: asString(raw.onlineDeadline),
    detailedPaymentDeadline: asString(raw.detailedPaymentDeadline),
    ready: Boolean(raw.ready) || false,
  };
}
