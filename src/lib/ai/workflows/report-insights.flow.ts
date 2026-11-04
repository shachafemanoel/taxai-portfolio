/**
 * Report Insights Flow
 *
 * Generates AI-powered financial insights for a reporting period.
 * Uses the centralized Genkit `ai` instance (Gemini 1.5 Flash).
 */

import { z } from 'genkit';
import { ai, GEMINI_FLASH } from '@/lib/ai/genkit';
import { VAT_DEDUCTION_RULES } from '@/lib/vat/types';
import { calculateDeadline } from '@/lib/vat/calculator';

// ── Schema ────────────────────────────────────────────────────────────────────

export const ReportInsightsSchema = z.object({
  summary: z.string().describe('A concise summary of the financial period'),
  warnings: z.array(z.string()).describe('Potential tax or budget warnings'),
  savingsOpportunities: z.array(z.string()).describe('Tips for reducing expenses or optimizing tax'),
  vatAnalysis: z.string().describe('Analysis of the VAT status for this period'),
  businessHealthScore: z.number().min(1).max(10).describe('A score from 1-10 on business health'),
});

export type ReportInsights = z.infer<typeof ReportInsightsSchema>;

// ── Internal Schemas ──────────────────────────────────────────────────────────

const ExpectedRuleSchema = z.object({
  id: z.string(),
  side: z.enum(['income', 'expense']),
  cadence: z.enum(['monthly', 'weekly']),
  status: z.enum(['suggested', 'active', 'dismissed']),
  label: z.string(),
  expectedCount: z.number().optional(),
});

const MissingDocumentAlertSchema = z.object({
  id: z.string(),
  side: z.enum(['income', 'expense']),
  cadence: z.enum(['monthly', 'weekly']),
  label: z.string(),
  windowLabel: z.string(),
  expectedCount: z.number(),
  actualCount: z.number(),
  message: z.string(),
});

// ── Tools (kept alongside the flow that uses them) ────────────────────────────

export const vatDeductionRuleTool = ai.defineTool(
  {
    name: 'getVatDeductionRule',
    description:
      'Get the Israeli VAT deduction ratio for an expense category (e.g. vehicle=2/3, entertainment=0, office=1)',
    inputSchema: z.object({
      category: z.string().describe('Expense category key (vehicle, office, entertainment, etc.)'),
    }),
    outputSchema: z.object({
      deductibleRatio: z.number().describe('Fraction of input VAT that is deductible (0–1)'),
      notes: z.string().describe('Human-readable explanation of this rule'),
    }),
  },
  async (input) => {
    const rule = VAT_DEDUCTION_RULES[input.category] ?? VAT_DEDUCTION_RULES.other;
    return { deductibleRatio: rule.deductibleRatio, notes: rule.notes };
  },
);

export const vatDeadlineTool = ai.defineTool(
  {
    name: 'getVatFilingDeadline',
    description: 'Get the VAT filing deadline (15th of following month) for a reporting period',
    inputSchema: z.object({
      period: z.string().describe('Reporting period in YYYY-MM or YYYY-MM-MM format'),
    }),
    outputSchema: z.object({
      deadline: z.string().describe('ISO date string for the VAT filing deadline'),
    }),
  },
  async (input) => {
    const deadline = calculateDeadline(input.period);
    return { deadline: deadline.toISOString() };
  },
);

// ── Flow ──────────────────────────────────────────────────────────────────────

export const generateReportInsightsFlow = ai.defineFlow(
  {
    name: 'generateReportInsights',
    inputSchema: z.object({
      period: z.string(),
      reportingWindowLabel: z.string().optional(),
      summary: z.any(),
      invoices: z.array(z.any()),
      expenses: z.array(z.any()),
      businessDescription: z.string().optional(),
      activeExpectedDocumentRules: z.array(ExpectedRuleSchema).default([]),
      missingDocumentAlerts: z.array(MissingDocumentAlertSchema).default([]),
    }),
    outputSchema: ReportInsightsSchema,
  },
  async (input) => {
    const contextStats = await ai.run('aggregate-report-context', async () => ({
      invoiceCount: input.invoices?.length ?? 0,
      expenseCount: input.expenses?.length ?? 0,
      period: input.period,
      missingAlertsCount: input.missingDocumentAlerts?.length ?? 0,
    }));

    const prompt = `
      You are an expert Israeli business financial advisor and accountant.
      Analyze the following financial report for the reporting window ${input.reportingWindowLabel || input.period}.
      (Context: ${contextStats.invoiceCount} income rows, ${contextStats.expenseCount} expense rows, ${contextStats.missingAlertsCount} missing-document alerts.)
      The business profile is: ${input.businessDescription?.trim() || 'No business description was provided.'}
      
      Summary Data:
      ${JSON.stringify(input.summary, null, 2)}
      
      Invoices (Income):
      ${JSON.stringify(input.invoices.slice(0, 10), null, 2)} (showing top 10)
      
      Expenses:
      ${JSON.stringify(input.expenses.slice(0, 10), null, 2)} (showing top 10)

      Active Expected Document Rules:
      ${JSON.stringify(input.activeExpectedDocumentRules, null, 2)}

      Deterministic Missing Document Alerts:
      ${JSON.stringify(input.missingDocumentAlerts, null, 2)}
      
      Provide professional insights, warnings, and opportunities.
      Take into account Israeli tax laws (VAT 18% starting 2025, Withholding tax, etc.).
      Use the business profile to prioritize industry-relevant advice.
      If you discuss missing recurring income or expense documents, only refer to alerts explicitly listed above.
      Do not invent missing documents that are not present in Deterministic Missing Document Alerts.
      Be concise but very professional.
    `;

    const riResult = await ai.generate({
      model: GEMINI_FLASH,
      prompt,
      output: {
        schema: ReportInsightsSchema,
      },
      config: {
        temperature: 0.2, // Lower temperature for more consistent reporting
      },
    });

    return riResult.output as ReportInsights;
  }
);
