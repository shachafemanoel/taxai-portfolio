/**
 * VAT AI Agent
 * Provides intelligent VAT guidance and analysis
 */

import { ai, GEMINI_FLASH } from '@/lib/ai/genkit';
import { normalizeVatReportDeadline } from './calculator';
import { VATReport, VATSummary, VATConfiguration, VATInsight, VatFilingReadiness } from './types';

export interface VATQuestion {
  question: string;
  context?: {
    report?: VATReport;
    summary?: VATSummary;
    config?: VATConfiguration;
    readiness?: VatFilingReadiness;
  };
}

/**
 * Ask VAT-related questions to the AI agent
 */
export async function askVatAgent(params: VATQuestion): Promise<string> {
  const { question, context } = params;

  const systemInstructions = `You are an expert Israeli tax accountant specializing in VAT (מע"מ) reporting and compliance.

You have deep knowledge of:
- Israeli VAT regulations and rates (current rate: 18%)
- Form 874 (דוח מס עסקאות) filing requirements
- Business types: Osek Morsheh, Osek Patur, Amuta, Chevra
- Reporting periods: monthly, bi-monthly (every 2 months), annual
- Deduction rules for different expense categories
- Zero-rated transactions (exports, tourism)
- Exempt transactions (financial services, residential rent)
- Filing deadlines: manual filing on the 15th, online filing on the 19th by 18:30, and detailed-report payment on the 23rd of the following month
- SHAAM online portal procedures

Key regulations:
- Bi-monthly periods are: Jan-Feb, Mar-Apr, May-Jun, Jul-Aug, Sep-Oct, Nov-Dec
- Companies (chevra) must report monthly
- Osek Patur files annually only and cannot deduct VAT
- Annual turnover above roughly 1,725,000 NIS requires monthly reporting
- Vehicle expenses: 2/3 deductible (1/3 assumed personal use)
- Entertainment and gifts: NOT deductible
- Exports are zero-rated (0% VAT but allows input VAT recovery)
- From January 2026 invoices above NIS 10,000 require allocation numbers for input VAT deduction
- From June 2026 invoices above NIS 5,000 require allocation numbers for input VAT deduction

Provide accurate, professional advice in clear language. When unsure, recommend consulting with a certified accountant.`;

  const contextStr = context
    ? `

Current Context:
${context.config ? `Business Type: ${context.config.businessType}
Reporting Period: ${context.config.reportingPeriod}
VAT Rate: ${context.config.vatRate * 100}%
` : ''}
${context.summary ? `Current Period: ${context.summary.period}
Total Income: ₪${context.summary.totalIncome.toLocaleString()}
Total Expenses: ₪${context.summary.totalExpenses.toLocaleString()}
Output VAT: ₪${context.summary.outputVat.toLocaleString()}
Input VAT: ₪${context.summary.inputVat.toLocaleString()}
Net VAT: ₪${context.summary.netVat.toLocaleString()}
Next Deadline: ${context.summary.nextDeadline.toLocaleDateString('he-IL')}
` : ''}
${context.report ? `VAT Report for ${context.report.period}:
Total Sales: ₪${context.report.totalSalesInclVat.toLocaleString()}
Output VAT: ₪${context.report.outputVat.toLocaleString()}
Input VAT: ₪${context.report.inputVatClaimed.toLocaleString()}
Net VAT: ₪${context.report.netVat.toLocaleString()}
Amount Due: ₪${context.report.amountDue.toLocaleString()}
Filing Status: ${context.report.filingStatus}
` : ''}
${context.readiness ? `Readiness:
Claim-ready Input VAT: ₪${context.readiness.claimReadyInputVat.toLocaleString()}
Blocked Input VAT: ₪${context.readiness.blockedInputVat.toLocaleString()}
Blocked Expenses: ${context.readiness.blockedExpenseCount}
Compliance Issues: ${context.readiness.complianceIssues.join(' | ') || 'none'}
Readiness Notes: ${context.readiness.readinessNotes.join(' | ') || 'none'}
Risk Flags: ${context.readiness.riskFlags.join(' | ') || 'none'}
` : ''}`
    : '';

  const userPrompt = `${question}${contextStr}`;

  const response = await ai.generate({
    model: GEMINI_FLASH,
    messages: [
      { role: 'system', content: [{ text: systemInstructions }] },
      { role: 'user', content: [{ text: userPrompt }] },
    ],
  });

  return response.text || 'Unable to generate response';
}

/**
 * Analyze VAT report and provide insights
 */
export async function analyzeVatReport(report: VATReport): Promise<VATInsight[]> {
  const insights: VATInsight[] = [];

  const deadline = normalizeVatReportDeadline(report.deadline);

  // Check if deadline is approaching
  const daysUntilDeadline = Number.isNaN(deadline.getTime())
    ? NaN
    : Math.ceil((deadline.getTime() - Date.now()) / (1000 * 60 * 60 * 24));

  if (!Number.isNaN(daysUntilDeadline) && daysUntilDeadline <= 0) {
    insights.push({
      title: 'Filing Overdue',
      message: `VAT report for ${report.period} is overdue. Late penalty is 0.25% per week of delay. File immediately.`,
      severity: 'error',
      action: 'file_now',
    });
  } else if (!Number.isNaN(daysUntilDeadline) && daysUntilDeadline <= 3) {
    insights.push({
      title: 'Deadline Approaching',
      message: `Only ${daysUntilDeadline} days until filing deadline (${deadline.toLocaleDateString('he-IL')}). Prepare to file soon.`,
      severity: 'warning',
      action: 'prepare_filing',
    });
  } else if (!Number.isNaN(daysUntilDeadline) && daysUntilDeadline <= 7) {
    insights.push({
      title: 'Upcoming Deadline',
      message: `VAT filing deadline is ${deadline.toLocaleDateString('he-IL')} (${daysUntilDeadline} days).`,
      severity: 'info',
    });
  }

  // Check for unusual VAT ratios
  if (report.outputVat > 0) {
    const inputVatRatio = report.inputVatClaimed / report.outputVat;

    if (inputVatRatio > 0.9) {
      insights.push({
        title: 'High Input VAT Ratio',
        message: `Input VAT is ${Math.round(inputVatRatio * 100)}% of output VAT. Tax authority may request documentation. Ensure all purchase invoices are valid.`,
        severity: 'warning',
      });
    }

    if (inputVatRatio > 1.2) {
      insights.push({
        title: 'VAT Refund Claim',
        message: `Claiming ₪${Math.abs(report.amountDue).toLocaleString()} VAT refund. Large refunds may trigger audit. Verify all documentation is complete.`,
        severity: 'warning',
        action: 'verify_invoices',
      });
    }
  }

  // Check for zero sales
  if (report.totalSalesInclVat === 0 && report.totalPurchasesInclVat > 0) {
    insights.push({
      title: 'No Sales Reported',
      message: 'No sales recorded for this period, but expenses exist. Confirm this is correct or add missing invoices.',
      severity: 'warning',
      action: 'check_sales',
    });
  }

  // Check for zero-rated sales
  if (report.zeroRatedSales > 0) {
    insights.push({
      title: 'Zero-Rated Sales Detected',
      message: `₪${report.zeroRatedSales.toLocaleString()} in zero-rated sales (exports). Ensure proper export documentation is maintained.`,
      severity: 'info',
    });
  }

  // Large amount due
  if (report.amountDue > 50000) {
    insights.push({
      title: 'Large VAT Payment Due',
      message: `₪${report.amountDue.toLocaleString()} VAT payment due. Ensure sufficient funds are available by ${deadline.toLocaleDateString('he-IL')}.`,
      severity: 'warning',
      action: 'prepare_payment',
    });
  }

  return insights;
}

export function readinessToInsights(readiness: VatFilingReadiness): VATInsight[] {
  const insights: VATInsight[] = [];

  if (readiness.blockedInputVat > 0) {
    insights.push({
      title: 'מע"מ תשומות חסום',
      message: `₪${readiness.blockedInputVat.toLocaleString()} מע"מ תשומות חסום עד להשלמת מסמכים/בדיקה.`,
      severity: 'warning',
      action: 'review_blocked_expenses',
    });
  }

  for (const issue of readiness.complianceIssues) {
    insights.push({
      title: 'בעיית תאימות מע"מ',
      message: issue,
      severity: 'error',
    });
  }

  for (const note of readiness.readinessNotes) {
    insights.push({
      title: 'מוכנות להגשה',
      message: note,
      severity: 'info',
    });
  }

  for (const risk of readiness.riskFlags) {
    insights.push({
      title: 'דגל סיכון',
      message: risk,
      severity: 'warning',
    });
  }

  return insights;
}

/**
 * Get VAT filing checklist
 */
export function getVatFilingChecklist(report: VATReport): {
  item: string;
  completed: boolean;
  required: boolean;
}[] {
  const deadline = normalizeVatReportDeadline(report.deadline);
  return [
    {
      item: 'All sales invoices accounted for',
      completed: report.totalSalesInclVat > 0,
      required: true,
    },
    {
      item: 'Purchase invoices have valid tax IDs',
      completed: false, // Would need to check actual data
      required: true,
    },
    {
      item: 'Expense categories correctly assigned',
      completed: false, // Would need to check actual data
      required: true,
    },
    {
      item: 'Export documentation available (if applicable)',
      completed: report.zeroRatedSales === 0, // If no exports, this is N/A
      required: report.zeroRatedSales > 0,
    },
    {
      item: 'Adjustments reviewed and documented',
      completed: report.adjustments === 0,
      required: report.adjustments !== 0,
    },
    {
      item: 'Report validated (no errors)',
      completed: report.filingStatus !== 'draft',
      required: true,
    },
    {
      item: 'Deadline not passed',
      completed: !Number.isNaN(deadline.getTime()) && new Date() < deadline,
      required: true,
    },
  ];
}
