/**
 * Agent 2: VAT Report Agent
 *
 * Produces a verified, bug-free Form 874 VAT report by:
 * - Using consistent date-range queries for both invoices and expenses (Bug 2 fix)
 * - Skipping re-normalization when stored triple is already consistent (Bug 1 fix)
 * - Using stored totalAmount for Form 874 Field 1 (Bug 6 fix)
 * - Including withholding tax from BOTH invoices and expenses (Bug 4 fix)
 * - Running vatFilingPrep AI for Hebrew compliance notes
 */

import { z } from 'genkit';
import { ai } from '@/lib/ai/genkit';
import { normalizeIsraeliVatLine } from '@/lib/vat/normalize-vat-amounts';
import { prepareVatReport, calculateDeadline, calculateFilingDeadlines } from '@/lib/vat/calculator';
import { getDeductionConfig } from '@/lib/vat/deduction-config-repository';
import { toCalculatorRules } from '@/lib/vat/category-types';
import type { DeductionRule } from '@/lib/vat/types';

async function loadUserDeductionRules(
  userId: string,
): Promise<Record<string, DeductionRule> | undefined> {
  try {
    return toCalculatorRules(await getDeductionConfig(userId));
  } catch (error) {
    console.warn('[vat-report] failed to load deduction config, using defaults:', error);
    return undefined;
  }
}
import type { VATTransaction } from '@/lib/vat/types';
import { vatFilingPrepFlow } from './vat-compliance.flow';
import { getInvoicesFromFirebase, getExpensesFromFirebase } from '@/lib/firebase/app-data';
import { coerceStoredExpenseVatAssessment, summarizeExpenseVatReadiness } from '@/lib/vat/expense-vat-assessment';
import { isVatReportEligible } from '@/lib/vat/report-eligibility';

const VatReportInputSchema = z.object({
  userId: z.string(),
  period: z.string().describe('YYYY-MM or YYYY-MM-MM for bi-monthly'),
  adjustments: z.number().optional().default(0),
  /** If true, skips the AI checklist step (faster, for dashboard use) */
  skipChecklist: z.boolean().optional().default(false),
});

export type VatReportInput = z.infer<typeof VatReportInputSchema>;

const VatReportOutputSchema = z.object({
  period: z.string(),
  report: z.object({
    totalSalesInclVat: z.number(),
    zeroRatedSales: z.number(),
    exemptSales: z.number(),
    outputVat: z.number(),
    totalPurchasesInclVat: z.number(),
    inputVatClaimed: z.number(),
    netVat: z.number(),
    adjustments: z.number(),
    amountDue: z.number(),
    deadline: z.string().describe('ISO date string'),
    filingStatus: z.string(),
  }),
  withholdingTaxTotal: z.number(),
  withholdingBreakdown: z.object({
    fromInvoices: z.number(),
    fromExpenses: z.number(),
  }),
  checklist: z.object({
    readinessNotes: z.array(z.string()),
    riskFlags: z.array(z.string()),
  }).optional(),
  readiness: z.object({
    claimReadyInputVat: z.number(),
    blockedInputVat: z.number(),
    blockedExpenseCount: z.number(),
    complianceIssues: z.array(z.string()),
    readinessNotes: z.array(z.string()),
    riskFlags: z.array(z.string()),
    blockedExpenses: z.array(
      z.object({
        expenseId: z.string(),
        description: z.string(),
        vat: z.number(),
        claimEligibility: z.enum(['claimable', 'needs_review', 'not_claimable']),
        reviewReasons: z.array(z.string()),
        allocationNumberRequired: z.boolean(),
        allocationNumberPresent: z.boolean(),
      }),
    ),
    manualDeadline: z.string(),
    onlineDeadline: z.string(),
    detailedPaymentDeadline: z.string(),
  }),
  validationErrors: z.array(z.string()),
  adjustedRecordCount: z.number(),
  periodUsed: z.string(),
});

export type VatReportOutput = z.infer<typeof VatReportOutputSchema>;

function isConsistentTriple(amount: number, vat: number, totalAmount: number): boolean {
  return totalAmount > 0 && Math.abs(amount + vat - totalAmount) <= 0.1;
}

function resolveAmounts(amount: number, vat: number, totalAmount: number, currency: string | null | undefined) {
  if (isConsistentTriple(amount, vat, totalAmount)) {
    return { amount, vat, totalAmount, adjusted: false };
  }
  const n = normalizeIsraeliVatLine({ amount, vat, totalAmount, currency });
  return { amount: n.amount, vat: n.vat, totalAmount: n.totalAmount, adjusted: true };
}

/**
 * VAT Report Agent flow.
 * Replaces direct calls to getVatTransactions() + prepareVatReport().
 */
export const vatReportFlow = ai.defineFlow(
  {
    name: 'vatReport',
    inputSchema: VatReportInputSchema,
    outputSchema: VatReportOutputSchema,
  },
  async (input) => {
    const { userId, period, adjustments = 0, skipChecklist = false } = input;

    // ── Step 1: Fetch canonical transactions ───────────────────────────────────
    // Bug 2 fix: always use date-range query for BOTH invoices and expenses.
    const { invoices, expenses } = await ai.run('fetch-canonical-transactions', async () => {
      const [fbInvoices, fbExpenses] = await Promise.all([
        getInvoicesFromFirebase(userId, period),
        getExpensesFromFirebase(userId, period),
      ]);
      return { invoices: fbInvoices, expenses: fbExpenses };
    });

    // ── Step 2: Build VATTransaction arrays ────────────────────────────────────
    // Bug 1 fix: skip normalization when triple is already consistent.
    // Bug 4 fix: include withholdingTax from expenses.
    const { sales, purchases, withholdingFromInvoices, withholdingFromExpenses, normalizeCount } =
      await ai.run('build-vat-transactions', async () => {
        let normalizeCount = 0;
        const eligibleInvoices = (invoices as Record<string, unknown>[]).filter((inv) =>
          isVatReportEligible(inv, { kind: 'invoice' }),
        );
        const eligibleExpenses = (expenses as Record<string, unknown>[]).filter((exp) =>
          isVatReportEligible(exp, { kind: 'expense' }),
        );

        const sales: VATTransaction[] = eligibleInvoices.map((inv: any) => {
          const { amount, vat, totalAmount, adjusted } = resolveAmounts(
            inv.amount, inv.vat, inv.totalAmount, inv.currency,
          );
          if (adjusted) normalizeCount++;
          return {
            id: inv.id,
            date: inv.date instanceof Date ? inv.date : new Date(String(inv.date)),
            amount,
            vat,
            totalAmount,
            type: 'standard' as const,
            category: inv.category,
            description: inv.senderName || '',
            invoiceNumber: inv.gmailMessageId,
            isDeductible: false,
            withholdingTax: inv.withholdingTax || undefined,
          };
        });

        const purchases: VATTransaction[] = eligibleExpenses.map((exp: any) => {
          const { amount, vat, totalAmount, adjusted } = resolveAmounts(
            exp.amount, exp.vat, exp.totalAmount, exp.currency,
          );
          if (adjusted) normalizeCount++;
          const assessment = coerceStoredExpenseVatAssessment({
            ...exp,
            amount,
            vat,
            totalAmount,
          });
          return {
            id: exp.id,
            date: exp.date instanceof Date ? exp.date : new Date(String(exp.date)),
            amount,
            vat,
            totalAmount,
            type: 'standard' as const,
            category: exp.category,
            description: exp.description || '',
            isDeductible: assessment.claimEligibility === 'claimable',
            claimEligibility: assessment.claimEligibility,
            deductibleVat: assessment.deductibleVat,
            blockedVat: assessment.blockedVat,
            allocationNumberRequired: assessment.allocationNumberRequired,
            allocationNumberPresent: assessment.allocationNumberPresent,
            reviewReasons: assessment.reviewReasons,
            withholdingTax: exp.withholdingTax || undefined,
          };
        });

        const withholdingFromInvoices = sales.reduce((s, t) => s + (t.withholdingTax || 0), 0);
        const withholdingFromExpenses = purchases.reduce((s, t) => s + (t.withholdingTax || 0), 0);

        return { sales, purchases, withholdingFromInvoices, withholdingFromExpenses, normalizeCount };
      });

    // ── Step 3: Calculate VAT report (Form 874) ────────────────────────────────
    // Bug 6 fix is in calculator.ts (uses totalAmount for Field 1)
    const report = await ai.run('calculate-vat-report', async () => {
      // Per-user deduction rules (business type aware); falls back to code
      // defaults when loading fails so report generation never hard-blocks.
      const deductionRules = await loadUserDeductionRules(userId);
      return prepareVatReport(period, sales, purchases, adjustments, deductionRules);
    });

    // ── Step 4: Apply deduction rules for input VAT ────────────────────────────
    const expenseReadiness = await ai.run('summarize-expense-readiness', async () =>
      summarizeExpenseVatReadiness(purchases as unknown as Record<string, unknown>[]),
    );
    const inputVatWithRules = expenseReadiness.claimReadyInputVat;

    // ── Step 5: Validate ───────────────────────────────────────────────────────
    const validationErrors = await ai.run('validate-vat-data', async () => {
      const errors: string[] = [];
      if (sales.length === 0 && purchases.length === 0) {
        errors.push('אין עסקאות בתקופה זו');
      }
      if (report.outputVat < 0) {
        errors.push('מע"מ עסקאות שלילי — בדוק את הנתונים');
      }
      const withholdingTotal = withholdingFromInvoices + withholdingFromExpenses;
      if (withholdingTotal > report.totalSalesInclVat * 0.5 && withholdingTotal > 0) {
        errors.push('ניכוי מס במקור גבוה מ-50% מהמחזור — בדוק נכונות הנתונים');
      }
      if (expenseReadiness.blockedExpenseCount > 0) {
        errors.push(`יש ${expenseReadiness.blockedExpenseCount} הוצאות עם מע"מ חסום לניכוי`);
      }
      return errors;
    });

    // ── Step 6: AI filing checklist ────────────────────────────────────────────
    let checklist: { readinessNotes: string[]; riskFlags: string[] } | undefined;
    if (!skipChecklist) {
      checklist = await ai.run('vat-filing-prep', async () => {
        try {
          const contextJson = JSON.stringify({
            period,
            invoiceCount: sales.length,
            expenseCount: purchases.length,
            totalSales: report.totalSalesInclVat,
            outputVat: report.outputVat,
            inputVatClaimed: inputVatWithRules,
            netVat: report.outputVat - inputVatWithRules + adjustments,
            withholdingTotal: withholdingFromInvoices + withholdingFromExpenses,
            adjustedRecordCount: normalizeCount,
            blockedInputVat: expenseReadiness.blockedInputVat,
            blockedExpenseCount: expenseReadiness.blockedExpenseCount,
          });
          const r = await vatFilingPrepFlow({ period, contextJson });
          return {
            readinessNotes: r.readinessNotes ?? [],
            riskFlags: r.riskFlags ?? [],
          };
        } catch {
          // AI checklist is non-critical — degrade gracefully rather than failing the report
          return { readinessNotes: [], riskFlags: [] };
        }
      });
    }

    const withholdingTaxTotal = withholdingFromInvoices + withholdingFromExpenses;
    const deadline = calculateDeadline(period);
    const filingDeadlines = calculateFilingDeadlines(period);
    const complianceIssues = [...validationErrors];
    const readinessNotes = [
      ...(checklist?.readinessNotes ?? []),
      expenseReadiness.blockedInputVat > 0
        ? `₪${expenseReadiness.blockedInputVat.toLocaleString()} מע"מ תשומות חסום עד להשלמת בדיקה`
        : 'כל מע"מ התשומות הזמין נכלל בדוח',
    ];
    const riskFlags = [...(checklist?.riskFlags ?? [])];
    if (expenseReadiness.blockedExpenseCount > 0) {
      riskFlags.push('יש הוצאות שחסרות להן אסמכתאות/פרטי מס לניכוי מע"מ');
    }
    if (expenseReadiness.blockedExpenses.some((expense) => expense.allocationNumberRequired && !expense.allocationNumberPresent)) {
      complianceIssues.push('קיימות חשבוניות מעל סף מספר הקצאה ללא מספר הקצאה מאומת');
    }

    return {
      period,
      report: {
        ...report,
        inputVatClaimed: Math.round(inputVatWithRules * 100) / 100,
        netVat: Math.round((report.outputVat - inputVatWithRules + adjustments) * 100) / 100,
        amountDue: Math.round((report.outputVat - inputVatWithRules + adjustments) * 100) / 100,
        deadline: deadline.toISOString(),
        filingStatus: report.filingStatus,
      },
      withholdingTaxTotal,
      withholdingBreakdown: {
        fromInvoices: withholdingFromInvoices,
        fromExpenses: withholdingFromExpenses,
      },
      checklist,
      readiness: {
        claimReadyInputVat: expenseReadiness.claimReadyInputVat,
        blockedInputVat: expenseReadiness.blockedInputVat,
        blockedExpenseCount: expenseReadiness.blockedExpenseCount,
        complianceIssues,
        readinessNotes,
        riskFlags,
        blockedExpenses: expenseReadiness.blockedExpenses,
        manualDeadline: filingDeadlines.manual.toISOString(),
        onlineDeadline: filingDeadlines.online.toISOString(),
        detailedPaymentDeadline: filingDeadlines.detailedPayment.toISOString(),
      },
      validationErrors,
      adjustedRecordCount: normalizeCount,
      periodUsed: period,
    };
  },
);
