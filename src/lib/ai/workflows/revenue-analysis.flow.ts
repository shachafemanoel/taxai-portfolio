/**
 * Revenue Analysis Agent
 *
 * Multi-period analytics across up to 12 monthly windows:
 *  - Period-by-period income/expense/profit trends
 *  - Top clients ranked by revenue
 *  - Expense breakdown by category with Israeli VAT deduction analysis
 *  - Summary KPIs (growth rate, profit margin, averages)
 *  - Optional AI narrative (effort: medium)
 *
 * Consumers: /api/analytics/revenue, accounting-orchestrator (task: revenue_analysis)
 */

import { z } from 'genkit';
import { ai, GEMINI_FLASH } from '../genkit';
import { VAT_DEDUCTION_RULES } from '@/lib/vat/types';
import { listInvoicesFirebase, listExpensesFirebase } from '@/lib/firebase/app-data';

// ── Output schemas ─────────────────────────────────────────────────────────────

const PeriodTrendSchema = z.object({
  period: z.string(),
  totalIncome: z.number(),
  totalExpenses: z.number(),
  netProfit: z.number(),
  invoiceCount: z.number(),
  expenseCount: z.number(),
});

const TopClientSchema = z.object({
  name: z.string(),
  taxId: z.string().optional(),
  totalRevenue: z.number(),
  invoiceCount: z.number(),
  avgInvoiceSize: z.number(),
  lastInvoiceDate: z.string().optional(),
});

const CategoryBreakdownSchema = z.object({
  category: z.string(),
  totalSpend: z.number(),
  deductibleVat: z.number(),
  transactionCount: z.number(),
  /** Fraction of input VAT that is deductible under Israeli law (0–1) */
  deductibleRatio: z.number(),
});

const RevenueAnalysisInsightsSchema = z.object({
  narrative: z.string(),
  topOpportunities: z.array(z.string()),
  riskFactors: z.array(z.string()),
});

export const RevenueAnalysisOutputSchema = z.object({
  analysisRange: z.object({
    from: z.string(),
    to: z.string(),
    periodCount: z.number(),
  }),
  trends: z.array(PeriodTrendSchema),
  topClients: z.array(TopClientSchema),
  expensesByCategory: z.array(CategoryBreakdownSchema),
  summary: z.object({
    totalRevenue: z.number(),
    totalExpenses: z.number(),
    totalNetProfit: z.number(),
    avgMonthlyRevenue: z.number(),
    avgMonthlyExpenses: z.number(),
    /** Percentage change in revenue from first to last period — null if baseline is zero */
    revenueGrowthRate: z.number().nullable(),
    /** Net profit as a percentage of total revenue */
    profitMarginPct: z.number(),
  }),
  insights: RevenueAnalysisInsightsSchema.optional(),
});

export type RevenueAnalysisOutput = z.infer<typeof RevenueAnalysisOutputSchema>;

// ── Flow ───────────────────────────────────────────────────────────────────────

export const revenueAnalysisFlow = ai.defineFlow(
  {
    name: 'revenueAnalysis',
    inputSchema: z.object({
      userId: z.string(),
      /** YYYY-MM monthly periods to analyse — max 12, ordered oldest→newest */
      periods: z.array(z.string()).min(1).max(12),
      /** Whether to include the AI narrative (slower; defaults to true) */
      includeInsights: z.boolean().optional().default(true),
    }),
    outputSchema: RevenueAnalysisOutputSchema,
  },
  async (input) => {
    const { userId, periods } = input;

    // ── Step 1: Fetch all period data in parallel ──────────────────────────────
    const periodData = await ai.run('fetch-multi-period-data', async () => {
      return Promise.all(
        periods.map(async (period) => {
          const [{ invoices }, { expenses }] = await Promise.all([
            listInvoicesFirebase(userId, { period, page: 1, limit: 10_000 }),
            listExpensesFirebase(userId, { period, page: 1, limit: 10_000 }),
          ]);
          return { period, invoices, expenses };
        }),
      );
    });

    // ── Step 2: Period-by-period trends ────────────────────────────────────────
    const trends = await ai.run('compute-period-trends', async () => {
      return periodData.map(({ period, invoices, expenses }) => {
        const totalIncome = invoices.reduce(
          (s: number, i: Record<string, unknown>) => s + Number(i.totalAmount || 0),
          0,
        );
        const totalExpenses = expenses.reduce(
          (s: number, e: Record<string, unknown>) => s + Number(e.totalAmount || 0),
          0,
        );
        return {
          period,
          totalIncome: round2(totalIncome),
          totalExpenses: round2(totalExpenses),
          netProfit: round2(totalIncome - totalExpenses),
          invoiceCount: invoices.length,
          expenseCount: expenses.length,
        };
      });
    });

    // ── Step 3: Rank top clients by revenue ────────────────────────────────────
    const topClients = await ai.run('rank-top-clients', async () => {
      type ClientAgg = {
        name: string;
        taxId?: string;
        total: number;
        count: number;
        lastDate: string;
      };
      const map = new Map<string, ClientAgg>();

      for (const { invoices } of periodData) {
        for (const inv of invoices as Record<string, unknown>[]) {
          const name = String(inv.senderName || 'Unknown');
          const taxId = inv.senderTaxId ? String(inv.senderTaxId) : undefined;
          const key = taxId ?? name.toLowerCase().trim();
          const total = Number(inv.totalAmount || 0);
          const date = String(inv.date || '');
          const existing = map.get(key);
          if (existing) {
            existing.total += total;
            existing.count++;
            if (date > existing.lastDate) existing.lastDate = date;
          } else {
            map.set(key, { name, taxId, total, count: 1, lastDate: date });
          }
        }
      }

      return Array.from(map.values())
        .sort((a, b) => b.total - a.total)
        .slice(0, 10)
        .map((c) => ({
          name: c.name,
          taxId: c.taxId,
          totalRevenue: round2(c.total),
          invoiceCount: c.count,
          avgInvoiceSize: round2(c.total / c.count),
          lastInvoiceDate: c.lastDate || undefined,
        }));
    });

    // ── Step 4: Expense breakdown by category + deduction analysis ─────────────
    const expensesByCategory = await ai.run('categorize-expenses', async () => {
      type CatAgg = { total: number; vat: number; count: number };
      const map = new Map<string, CatAgg>();

      for (const { expenses } of periodData) {
        for (const exp of expenses as Record<string, unknown>[]) {
          const cat = String(exp.category || 'other');
          const total = Number(exp.totalAmount || 0);
          const vat = Number(exp.vat || 0);
          const existing = map.get(cat);
          if (existing) {
            existing.total += total;
            existing.vat += vat;
            existing.count++;
          } else {
            map.set(cat, { total, vat, count: 1 });
          }
        }
      }

      return Array.from(map.entries())
        .sort(([, a], [, b]) => b.total - a.total)
        .map(([category, { total, vat, count }]) => {
          const rule = VAT_DEDUCTION_RULES[category] ?? VAT_DEDUCTION_RULES.other;
          return {
            category,
            totalSpend: round2(total),
            deductibleVat: round2(vat * rule.deductibleRatio),
            transactionCount: count,
            deductibleRatio: rule.deductibleRatio,
          };
        });
    });

    // ── Step 5: Summary KPIs ───────────────────────────────────────────────────
    const summary = await ai.run('compute-summary-kpis', async () => {
      const n = trends.length;
      const totalRevenue = trends.reduce((s, t) => s + t.totalIncome, 0);
      const totalExpenses = trends.reduce((s, t) => s + t.totalExpenses, 0);
      const firstPeriodRevenue = trends[0]?.totalIncome ?? 0;
      const lastPeriodRevenue = trends[n - 1]?.totalIncome ?? 0;
      const revenueGrowthRate =
        firstPeriodRevenue > 0
          ? round1(((lastPeriodRevenue - firstPeriodRevenue) / firstPeriodRevenue) * 100)
          : null;
      const totalNetProfit = totalRevenue - totalExpenses;
      return {
        totalRevenue: round2(totalRevenue),
        totalExpenses: round2(totalExpenses),
        totalNetProfit: round2(totalNetProfit),
        avgMonthlyRevenue: round2(totalRevenue / n),
        avgMonthlyExpenses: round2(totalExpenses / n),
        revenueGrowthRate,
        profitMarginPct:
          totalRevenue > 0 ? round1((totalNetProfit / totalRevenue) * 100) : 0,
      };
    });

    // ── Step 6: AI narrative (optional) ───────────────────────────────────────
    let insights: z.infer<typeof RevenueAnalysisInsightsSchema> | undefined;
    if (input.includeInsights) {
      try {
        insights = await ai.run('generate-revenue-insights', async () => {
          const { output } = await ai.generate({
            model: GEMINI_FLASH,
            prompt: `ניתוח הכנסות לתקופה ${periods[0]}–${periods[periods.length - 1]}:

סיכום: ${JSON.stringify(summary)}
מגמות חודשיות: ${JSON.stringify(trends)}
לקוחות מובילים (5 ראשונים): ${JSON.stringify(topClients.slice(0, 5))}
הוצאות לפי קטגוריה: ${JSON.stringify(expensesByCategory.slice(0, 8))}

ספק ניתוח הכולל:
- narrative: ניתוח קצר ומקצועי של ביצועי העסק
- topOpportunities: 2–4 הזדמנויות לשיפור הכנסות, חיסכון בהוצאות, או ניצול ניכויי מס
- riskFactors: 1–3 גורמי סיכון שדורשים תשומת לב`,
            system: `אתה יועץ פיננסי עסקי ישראלי מנוסה. נתח נתוני הכנסות והוצאות.
ענה בעברית. היה ספציפי, מעשי ותמציתי.`,
            output: {
              schema: RevenueAnalysisInsightsSchema,
            },
          });
          return output || { narrative: '', topOpportunities: [], riskFactors: [] };
        });
      } catch {
        // Insights are optional — don't fail the whole analysis
      }
    }

    return {
      analysisRange: {
        from: periods[0],
        to: periods[periods.length - 1],
        periodCount: periods.length,
      },
      trends,
      topClients,
      expensesByCategory,
      summary,
      insights,
    };
  },
);

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}
