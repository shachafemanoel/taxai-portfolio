import type {
  AssistantDashboardData,
  AssistantIntent,
  AssistantOverviewSource,
  AssistantProductStateSource,
  AssistantWidget,
  NotificationAssistantWidget,
  TaxEstimateAssistantWidget,
  VatSnapshotAssistantWidget,
} from '@/lib/dashboard/assistant-types';

function roundCurrency(value: number) {
  return Math.round(value * 100) / 100;
}

export function buildAssistantNotifications(
  productState: AssistantProductStateSource,
): NotificationAssistantWidget[] {
  const notifications: NotificationAssistantWidget[] = [];

  if (productState.reviewQueue.total > 0) {
    notifications.push({
      type: 'notification',
      severity: 'warning',
      title: `יש לך ${productState.reviewQueue.total} פריטים לבדיקה`,
      body: 'מסמכים שדורשים אישור ידני לפני הגשת הדוח.',
      actionLabel: 'פתח תור בדיקה',
      actionSkill: 'review_queue',
    });
  }

  if (productState.documentSummary.missingAlerts > 0) {
    notifications.push({
      type: 'notification',
      severity: 'info',
      title: `${productState.documentSummary.missingAlerts} מסמכים חסרים לתקופה`,
      body: 'זוהו פערים לפי הכללים הפעילים שלך.',
      actionLabel: 'פתח דוח מע״מ',
      actionSkill: 'vat_report',
    });
  }

  if (!productState.automation.gmailConnected) {
    notifications.push({
      type: 'notification',
      severity: 'info',
      title: 'Gmail לא מחובר',
      body: 'חיבור Gmail מאפשר ייבוא אוטומטי של חשבוניות וקבלות.',
      actionLabel: 'חבר Gmail',
      actionSkill: 'gmail_import',
    });
  }

  return notifications;
}

export function buildAssistantDashboardData(
  overview: AssistantOverviewSource,
  productState: AssistantProductStateSource,
  meta: {
    period: string;
    periodLabel: string;
    reportingPeriod: AssistantDashboardData['reportingPeriod'];
    months: string[];
  },
): AssistantDashboardData {
  const overviewWidget: AssistantWidget = {
    type: 'overview',
    period: meta.period,
    periodLabel: meta.periodLabel,
    totalIncome: roundCurrency(overview.totalIncome),
    totalExpenses: roundCurrency(overview.totalExpenses),
    vatToPay: roundCurrency(overview.vatToPay),
    netProfit: roundCurrency(overview.netProfit),
    reviewQueueCount: productState.reviewQueue.total,
    missingDocumentsCount: productState.documentSummary.missingAlerts,
    gmailConnected: productState.automation.gmailConnected,
    insightsSummary: overview.insights?.summary,
    businessHealthScore: overview.insights?.businessHealthScore,
  };

  const reviewQueueWidget: AssistantWidget = {
    type: 'review_queue',
    total: productState.reviewQueue.total,
    invoices: productState.reviewQueue.invoices,
    expenses: productState.reviewQueue.expenses,
    scanJobs: productState.reviewQueue.scanJobs,
    missingDocumentsCount: productState.documentSummary.missingAlerts,
  };

  return {
    period: meta.period,
    periodLabel: meta.periodLabel,
    reportingPeriod: meta.reportingPeriod,
    months: meta.months,
    summary: {
      totalIncome: roundCurrency(overview.totalIncome),
      totalExpenses: roundCurrency(overview.totalExpenses),
      vatToPay: roundCurrency(overview.vatToPay),
      netProfit: roundCurrency(overview.netProfit),
      insightsSummary: overview.insights?.summary,
      warnings: overview.insights?.warnings ?? [],
      businessHealthScore: overview.insights?.businessHealthScore,
    },
    reviewQueue: productState.reviewQueue,
    documentSummary: productState.documentSummary,
    automation: productState.automation,
    businessProfile: {
      businessType: (productState.businessProfile.businessType as any) || 'osek_patur',
      osekPaturThreshold: productState.businessProfile.osekPaturThreshold,
      annualIncomeSoFar: productState.businessProfile.annualIncomeSoFar,
    },
    aging: productState.aging,
    widgets: [
      overviewWidget,
      reviewQueueWidget,
      ...buildAssistantNotifications(productState),
    ],
  };
}

export function buildVatSnapshotWidget(input: {
  period: string;
  periodLabel: string;
  report: {
    amountDue: number;
    outputVat: number;
    inputVatClaimed: number;
    filingStatus: string;
  };
  readiness: {
    blockedInputVat: number;
    complianceIssues: string[];
  };
}): VatSnapshotAssistantWidget {
  return {
    type: 'vat_snapshot',
    period: input.period,
    periodLabel: input.periodLabel,
    amountDue: roundCurrency(input.report.amountDue),
    outputVat: roundCurrency(input.report.outputVat),
    inputVatClaimed: roundCurrency(input.report.inputVatClaimed),
    blockedInputVat: roundCurrency(input.readiness.blockedInputVat),
    filingStatus: input.report.filingStatus,
    complianceIssues: input.readiness.complianceIssues,
  };
}

export function buildTaxEstimateWidget(input: {
  taxYear: number;
  projectedTaxableIncome: number;
  totalEstimatedTaxBurden: number;
  suggestedMonthlyAdvance: number;
  estimatedIncomeTax: number;
  estimatedNationalInsurance: number;
  guidance?: string;
}): TaxEstimateAssistantWidget {
  return {
    type: 'tax_estimate',
    taxYear: input.taxYear,
    projectedTaxableIncome: roundCurrency(input.projectedTaxableIncome),
    totalEstimatedTaxBurden: roundCurrency(input.totalEstimatedTaxBurden),
    suggestedMonthlyAdvance: roundCurrency(input.suggestedMonthlyAdvance),
    estimatedIncomeTax: roundCurrency(input.estimatedIncomeTax),
    estimatedNationalInsurance: roundCurrency(input.estimatedNationalInsurance),
    guidance: input.guidance,
  };
}

export function selectChatWidgetKinds(intent: AssistantIntent): AssistantWidget['type'][] {
  switch (intent) {
    case 'vat':
      return ['vat_snapshot'];
    case 'tax_planning':
      return ['tax_estimate', 'vat_snapshot'];
    case 'financial_analysis':
      return ['overview', 'review_queue', 'notification'];
    default:
      return [];
  }
}
