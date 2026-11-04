/**
 * Accounting Chat Agent — RAG v2
 *
 * Full professional RAG pipeline:
 *  1. Load conversation memory (session-based multi-turn)
 *  2. LLM-based intent classification (replaces brittle regex routing)
 *  3. Semantic retrieval (Gemini embeddings → Firestore KNN → re-rank)
 *  4. Context assembly (semantic + structured + memory fusion)
 *  5. Generate response (Gemini 2.5 Flash with full context)
 *  6. Persist to session memory
 *
 * Specialist routing:
 *  - vat / tax_planning → VAT Agent
 *  - receipt           → Receipt Agent
 *  - financial_analysis / generic → full RAG pipeline
 */

import { z } from 'genkit';
import { ai, GEMINI_FLASH } from '../genkit';
import { retrieve } from '../rag/retriever';
import { assembleContext } from '../rag/assembler';
import { getOrCreateSession, loadHistory, saveMessage } from '../rag/memory';
import { ACCOUNTING_SYSTEM_PROMPT, CHAT_INTENT_CLASSIFIER_PROMPT } from '../prompts/system-prompts';
import { askVatAgent } from '@/lib/vat/ai-agent';
import { vatReportFlow } from './vat-report.flow';
import { getVatSummary } from '@/lib/vat/service';
import { askReceiptAgent } from '@/lib/receipt/ai-agent';
import { getBimonthlyPeriod } from '@/lib/vat/calculator';
import { coerceCanonicalVatReadiness, coerceCanonicalVatReport } from '@/lib/vat/canonical';
import { taxEstimationFlow } from './tax-estimation.flow';
import { loadAssistantDashboardData } from '@/lib/dashboard/assistant-context';
import {
  buildTaxEstimateWidget,
  buildVatSnapshotWidget,
} from '@/lib/dashboard/assistant-widgets';
import { formatReportingWindowLabel } from '@/lib/reporting/windows';

// ── Intent classification ──────────────────────────────────────────────────────

type SpecialistIntent = 'vat' | 'receipt' | 'financial_analysis' | 'tax_planning' | 'generic';

const IntentResultSchema = z.object({
  intent: z.enum(['vat', 'receipt', 'financial_analysis', 'tax_planning', 'generic']),
  confidence: z.number().min(0).max(1),
  reason: z.string(),
});

/**
 * LLM-based intent classifier — replaces brittle regex detectSpecialistIntent().
 * Lightweight Gemini call with structured JSON output.
 * Falls back to 'generic' on any failure so the RAG pipeline handles it.
 */
async function classifyIntent(prompt: string): Promise<SpecialistIntent> {
  try {
    const { text } = await ai.generate({
      model: GEMINI_FLASH,
      prompt: `שאלת המשתמש:\n"${prompt}"`,
      system: CHAT_INTENT_CLASSIFIER_PROMPT,
      config: { temperature: 0, maxOutputTokens: 128 },
    });

    // Strip markdown code fences if model wraps output
    const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    const parsed = IntentResultSchema.safeParse(JSON.parse(cleaned));
    if (parsed.success && parsed.data.confidence >= 0.65) {
      return parsed.data.intent;
    }
  } catch {
    // Fallback: log silently, return generic so RAG handles it
  }
  return 'generic';
}

// ── Schemas ───────────────────────────────────────────────────────────────────

const ChatInputSchema = z.object({
  userId: z.string(),
  prompt: z.string().min(1),
  /** Pass sessionId to continue a conversation. Omit to start a new session. */
  sessionId: z.string().optional(),
  /** Max turns of history to load into context (default: 8) */
  maxHistoryTurns: z.number().min(1).max(20).optional().default(8),
});

export type ChatInput = z.infer<typeof ChatInputSchema>;

const ChatOutputSchema = z.object({
  text: z.string(),
  sessionId: z.string(),
  widgets: z.array(z.any()).optional(),
  contextSources: z.object({
    semanticChunkCount: z.number(),
    hasStructuredData: z.boolean(),
    hasMemory: z.boolean(),
    hasBusinessContext: z.boolean(),
  }).optional(),
});

export type ChatOutput = z.infer<typeof ChatOutputSchema>;

// ── Flow ──────────────────────────────────────────────────────────────────────

export const chatFlow = ai.defineFlow(
  {
    name: 'accountingChatV2',
    inputSchema: ChatInputSchema,
    outputSchema: ChatOutputSchema,
  },
  async (input) => {
    const { userId, prompt, maxHistoryTurns = 8 } = input;

    // ── Resolve session ────────────────────────────────────────────────────────
    const sessionId = await ai.run('resolve-session', () =>
      getOrCreateSession(userId, input.sessionId),
    );

    // ── Specialist routing (LLM-based intent classifier) ──────────────────────
    const specialistIntent = await ai.run('classify-intent', () =>
      classifyIntent(prompt),
    );

    if (specialistIntent === 'vat' || specialistIntent === 'tax_planning') {
      const period = getBimonthlyPeriod(new Date());
      const shouldIncludeTaxEstimate = specialistIntent === 'tax_planning';
      const [summary, canonical, taxEstimate] = await Promise.all([
        ai.run('fetch-vat-summary', () => getVatSummary(userId, period)),
        ai.run('fetch-vat-canonical-report', () =>
          vatReportFlow({ userId, period, adjustments: 0, skipChecklist: false }),
        ),
        shouldIncludeTaxEstimate
          ? ai.run('fetch-tax-estimate-widget-data', () =>
              taxEstimationFlow({ userId, taxYear: new Date().getFullYear(), includeGuidance: true }),
            )
          : Promise.resolve(null),
      ]);

      const text = await ai.run('answer-vat-specialist', () =>
        askVatAgent({
          question: prompt,
          context: {
            summary,
            report: coerceCanonicalVatReport(
              canonical.period,
              canonical.report as Record<string, unknown>,
            ),
            readiness: coerceCanonicalVatReadiness(
              canonical.readiness as Record<string, unknown>,
            ),
          },
        }),
      );

      // Persist to session
      await ai.run('persist-vat-response', async () => {
        await saveMessage(userId, sessionId, 'user', prompt);
        await saveMessage(userId, sessionId, 'assistant', text);
      });

      const widgets = [
        buildVatSnapshotWidget({
          period,
          periodLabel: formatReportingWindowLabel(canonical.periodUsed),
          report: {
            amountDue: Number(canonical.report.amountDue ?? 0),
            outputVat: Number(canonical.report.outputVat ?? 0),
            inputVatClaimed: Number(canonical.report.inputVatClaimed ?? 0),
            filingStatus: String(canonical.report.filingStatus ?? ''),
          },
          readiness: {
            blockedInputVat: Number(canonical.readiness.blockedInputVat ?? 0),
            complianceIssues: Array.isArray(canonical.readiness.complianceIssues)
              ? canonical.readiness.complianceIssues.map(String)
              : [],
          },
        }),
        ...(taxEstimate
          ? [buildTaxEstimateWidget(taxEstimate)]
          : []),
      ];

      return { text, sessionId, widgets };
    }

    if (specialistIntent === 'receipt') {
      const text = await ai.run('answer-receipt-specialist', () =>
        askReceiptAgent(prompt),
      );

      await ai.run('persist-receipt-response', async () => {
        await saveMessage(userId, sessionId, 'user', prompt);
        await saveMessage(userId, sessionId, 'assistant', text);
      });

      return { text, sessionId };
    }

    let financialAnalysisWidgets: ChatOutput['widgets'];
    if (specialistIntent === 'financial_analysis') {
      const period = getBimonthlyPeriod(new Date());
      const assistantContext = await ai.run('load-dashboard-context-for-chat', () =>
        loadAssistantDashboardData(userId, period),
      );
      financialAnalysisWidgets = assistantContext.widgets;
    }

    // ── Full RAG pipeline ──────────────────────────────────────────────────────

    // Step 1: Load conversation history
    const history = await ai.run('load-session-history', () =>
      loadHistory(userId, sessionId, maxHistoryTurns),
    );

    // Step 2: Semantic retrieval (Gemini embeddings → Firestore KNN → re-rank)
    const chunks = await ai.run('semantic-retrieve', () =>
      retrieve(prompt, userId, {
        topK: 20,
        topN: 6,
        minSimilarity: 0.45,
        scope: 'all',
      }),
    );

    // Step 3: Assemble full context
    const { contextText, sources } = await ai.run('assemble-context', () =>
      assembleContext(userId, chunks, history, {
        maxSemanticChars: 4000,
        maxHistoryChars: 2000,
        includeBusinessContext: true,
      }),
    );

    // Step 4: Generate with Genkit-native ai.generate
    const { text } = await ai.generate({
      model: GEMINI_FLASH,
      prompt: [
        {
          text: [
            contextText ? `${contextText}\n\n---` : '',
            `שאלה: ${prompt}`,
          ]
            .filter(Boolean)
            .join('\n'),
        },
      ],
      system: ACCOUNTING_SYSTEM_PROMPT,
      config: {
        temperature: 0.2, // Conservative for accounting
      },
    });

    // Step 5: Persist both turns to session memory
    await ai.run('persist-chat-turns', async () => {
      await saveMessage(userId, sessionId, 'user', prompt);
      await saveMessage(userId, sessionId, 'assistant', text);
    });

    return {
      text,
      sessionId,
      widgets: financialAnalysisWidgets,
      contextSources: sources,
    };
  },
);
