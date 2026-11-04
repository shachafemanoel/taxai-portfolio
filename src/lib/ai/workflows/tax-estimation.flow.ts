/**
 * Israeli Tax Estimation Agent
 *
 * Estimates advance tax payments (מקדמות מס הכנסה) and national insurance
 * (ביטוח לאומי) for Israeli self-employed (עצמאי / עוסק מורשה).
 *
 * Steps:
 *  1. Fetch all monthly data for the requested tax year (YTD + projection)
 *  2. Compute taxable income (pre-VAT turnover minus deductible expenses)
 *  3. Apply 2026 income tax brackets + personal tax credit
 *  4. Estimate national insurance (BI) contributions
 *  5. Build quarterly advance payment schedule
 *  6. Generate AI guidance for tax planning (effort: high)
 *
 * IMPORTANT DISCLAIMER: All figures are estimates only. Consult a licensed
 * accountant (רו"ח) before making tax decisions.
 *
 * Consumers: /api/analytics/tax-estimate, accounting-orchestrator (task: tax_estimate)
 */

import { z } from 'genkit';
import { ai, GEMINI_FLASH } from '../genkit';
import { listInvoicesFirebase, listExpensesFirebase } from '@/lib/firebase/app-data';

// ── Israeli income tax brackets 2026 (approximate — indexed annually) ──────────
// Source: Israel Tax Authority (ITA). Verify annually at www.gov.il/he/departments/ita
const INCOME_TAX_BRACKETS_2026 = [
  { upTo: 84_120, rate: 0.10 },
  { upTo: 120_720, rate: 0.14 },
  { upTo: 193_800, rate: 0.20 },
  { upTo: 269_280, rate: 0.31 },
  { upTo: 558_960, rate: 0.35 },
  { upTo: Infinity, rate: 0.47 },
] as const;

/**
 * Annual personal tax credit for 2026 (2.75 credit points × 250 ILS/month × 12).
 * Assumes single Israeli resident with no additional credit points.
 */
const PERSONAL_TAX_CREDIT_ANNUAL_2026 = 8_250;

/**
 * National Insurance contribution rates for self-employed 2026 (approximate).
 * Low-tier ceiling = 60% of average wage; upper ceiling = ~10× average wage.
 */
const BI_2026 = {
  lowThresholdMonthly: 7_320,   // ~60% of average wage
  highCeilingMonthly: 49_030,   // statutory ceiling
  rateLow: 0.0597,              // 5.97%
  rateHigh: 0.1783,             // 17.83%
} as const;

// ── Output schema ──────────────────────────────────────────────────────────────

const AdvancePaymentSchema = z.object({
  period: z.string().describe('YYYY-MM'),
  dueDate: z.string().describe('YYYY-MM-DD'),
  estimatedAmount: z.number(),
  label: z.string(),
});

export const TaxEstimationOutputSchema = z.object({
  taxYear: z.number(),
  /** Number of months with data fetched */
  completedMonths: z.number(),
  /** Pre-VAT turnover so far this year */
  ytdTurnover: z.number(),
  /** Pre-VAT deductible expenses so far */
  ytdDeductibleExpenses: z.number(),
  ytdTaxableIncome: z.number(),
  /** Projected figures if mid-year (extrapolated from monthly average) */
  projectedAnnualTurnover: z.number(),
  projectedAnnualExpenses: z.number(),
  projectedTaxableIncome: z.number(),
  estimatedIncomeTax: z.number(),
  estimatedNationalInsurance: z.number(),
  totalEstimatedTaxBurden: z.number(),
  /** Suggested monthly advance payment (מקדמה חודשית) */
  suggestedMonthlyAdvance: z.number(),
  /** Quarterly advance payment schedule */
  advanceSchedule: z.array(AdvancePaymentSchema),
  /** AI-generated tax planning guidance (Hebrew) */
  guidance: z.string().optional(),
  disclaimer: z.string(),
});

export type TaxEstimationOutput = z.infer<typeof TaxEstimationOutputSchema>;

// ── Tax calculation helpers ────────────────────────────────────────────────────

function calcIncomeTax(taxableIncome: number): number {
  if (taxableIncome <= 0) return 0;
  let tax = 0;
  let remaining = taxableIncome;
  let prevBracket = 0;
  for (const { upTo, rate } of INCOME_TAX_BRACKETS_2026) {
    const bracketWidth = upTo - prevBracket;
    const portion = Math.min(remaining, bracketWidth);
    if (portion <= 0) break;
    tax += portion * rate;
    remaining -= portion;
    prevBracket = upTo;
    if (remaining <= 0) break;
  }
  return Math.max(0, Math.round(tax - PERSONAL_TAX_CREDIT_ANNUAL_2026));
}

function calcNationalInsurance(annualIncome: number): number {
  if (annualIncome <= 0) return 0;
  const monthlyIncome = annualIncome / 12;
  const { lowThresholdMonthly, highCeilingMonthly, rateLow, rateHigh } = BI_2026;
  let monthly = 0;
  if (monthlyIncome <= lowThresholdMonthly) {
    monthly = monthlyIncome * rateLow;
  } else if (monthlyIncome <= highCeilingMonthly) {
    monthly = lowThresholdMonthly * rateLow + (monthlyIncome - lowThresholdMonthly) * rateHigh;
  } else {
    monthly =
      lowThresholdMonthly * rateLow + (highCeilingMonthly - lowThresholdMonthly) * rateHigh;
  }
  return Math.round(monthly * 12);
}

// ── Flow ───────────────────────────────────────────────────────────────────────

export const taxEstimationFlow = ai.defineFlow(
  {
    name: 'taxEstimation',
    inputSchema: z.object({
      userId: z.string(),
      taxYear: z.number().int().min(2020).max(2030).describe('Tax year (e.g. 2026)'),
      includeGuidance: z.boolean().optional().default(true),
    }),
    outputSchema: TaxEstimationOutputSchema,
  },
  async (input) => {
    const { userId, taxYear } = input;

    // ── Step 1: Fetch YTD monthly data ─────────────────────────────────────────
    const ytdData = await ai.run('fetch-ytd-tax-data', async () => {
      const now = new Date();
      const currentYear = now.getFullYear();
      // For completed years fetch all 12 months; for current year fetch up to today's month
      const maxMonth = taxYear < currentYear ? 12 : now.getMonth() + 1;

      const periods = Array.from({ length: maxMonth }, (_, i) => {
        const m = i + 1;
        return `${taxYear}-${String(m).padStart(2, '0')}`;
      });

      return Promise.all(
        periods.map(async (period) => {
          const [{ invoices }, { expenses }] = await Promise.all([
            listInvoicesFirebase(userId, { period, page: 1, limit: 10_000 }),
            listExpensesFirebase(userId, { period, page: 1, limit: 10_000 }),
          ]);
          // Use pre-VAT `amount` for income tax (not totalAmount which includes VAT)
          const turnover = invoices.reduce(
            (s: number, i: Record<string, unknown>) => s + Number(i.amount || 0),
            0,
          );
          const deductibleExpenses = expenses.reduce(
            (s: number, e: Record<string, unknown>) => s + Number(e.amount || 0),
            0,
          );
          return { period, turnover, deductibleExpenses };
        }),
      );
    });

    // ── Step 2: Aggregate + project ────────────────────────────────────────────
    const computation = await ai.run('compute-tax-figures', async () => {
      const completedMonths = ytdData.length;
      const ytdTurnover = ytdData.reduce((s, d) => s + d.turnover, 0);
      const ytdDeductible = ytdData.reduce((s, d) => s + d.deductibleExpenses, 0);
      const ytdTaxable = Math.max(0, ytdTurnover - ytdDeductible);

      const now = new Date();
      const isCurrentYear = taxYear === now.getFullYear();
      const totalMonths = 12;

      let projectedAnnualTurnover = ytdTurnover;
      let projectedAnnualExpenses = ytdDeductible;

      if (isCurrentYear && completedMonths < totalMonths && completedMonths > 0) {
        const avgTurnover = ytdTurnover / completedMonths;
        const avgExpenses = ytdDeductible / completedMonths;
        projectedAnnualTurnover = avgTurnover * totalMonths;
        projectedAnnualExpenses = avgExpenses * totalMonths;
      }

      const projectedTaxable = Math.max(0, projectedAnnualTurnover - projectedAnnualExpenses);
      const estimatedIncomeTax = calcIncomeTax(projectedTaxable);
      const estimatedNI = calcNationalInsurance(projectedAnnualTurnover);
      const totalBurden = estimatedIncomeTax + estimatedNI;

      return {
        completedMonths,
        ytdTurnover: Math.round(ytdTurnover),
        ytdDeductibleExpenses: Math.round(ytdDeductible),
        ytdTaxableIncome: Math.round(ytdTaxable),
        projectedAnnualTurnover: Math.round(projectedAnnualTurnover),
        projectedAnnualExpenses: Math.round(projectedAnnualExpenses),
        projectedTaxableIncome: Math.round(projectedTaxable),
        estimatedIncomeTax,
        estimatedNationalInsurance: estimatedNI,
        totalEstimatedTaxBurden: totalBurden,
        suggestedMonthlyAdvance: Math.round(totalBurden / 12),
      };
    });

    // ── Step 3: Quarterly advance schedule ────────────────────────────────────
    // Israel: advance payments typically due on 15th of Feb, May, Aug, Nov
    const advanceSchedule = await ai.run('build-advance-schedule', async () => {
      const quarterlyAmount = Math.round(computation.totalEstimatedTaxBurden / 4);
      return [
        { month: 2, label: 'מקדמה רבעון א׳' },
        { month: 5, label: 'מקדמה רבעון ב׳' },
        { month: 8, label: 'מקדמה רבעון ג׳' },
        { month: 11, label: 'מקדמה רבעון ד׳' },
      ].map(({ month, label }) => ({
        period: `${taxYear}-${String(month).padStart(2, '0')}`,
        dueDate: `${taxYear}-${String(month).padStart(2, '0')}-15`,
        estimatedAmount: quarterlyAmount,
        label,
      }));
    });

    // ── Step 4: AI tax planning guidance ──────────────────────────────────────
    // effort: 'high' — tax guidance requires careful, accurate reasoning
    let guidance: string | undefined;
    if (input.includeGuidance) {
      try {
        guidance = await ai.run('generate-tax-guidance', async () => {
          const { text } = await ai.generate({
            model: GEMINI_FLASH,
            prompt: `הכן המלצות לתכנון מס לשנת ${taxYear}:

נתוני הערכת מס:
${JSON.stringify(computation, null, 2)}

לוח מקדמות מוצע:
${JSON.stringify(advanceSchedule, null, 2)}

ספק:
1. ניתוח קצר של מצב המס הנוכחי
2. 3–5 המלצות ספציפיות לחיסכון במס (ניכויים, קרנות פנסיה, השתלמות, ביטוחים)
3. תזכורת על מועדי הגשה חשובים לשנת ${taxYear}
4. כל אזהרה רלוונטית שחשוב לדעת`,
            system: `אתה יועץ מס ישראלי מנוסה המתמחה בעצמאים ועוסקים מורשים.
אל תספק ייעוץ משפטי מחייב — כל המספרים הם הערכה בלבד.
ענה בעברית. היה ספציפי ומעשי.`,
            config: {
              temperature: 0.3,
            },
          });
          return text;
        });
      } catch (err) {
        console.error('Tax planning guidance generation failed:', err);
        // Guidance is optional — don't fail the estimation if AI errors
      }
    }

    return {
      taxYear,
      ...computation,
      advanceSchedule,
      guidance,
      disclaimer:
        'הערכה זו מבוססת על מדרגות מס 2026 המשוערות ואינה מהווה ייעוץ מס מחייב. ' +
        'יש לאמת את הנתונים עם רואה חשבון מוסמך לפני קבלת החלטות.',
    };
  },
);
