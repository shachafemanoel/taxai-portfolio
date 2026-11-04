/**
 * Accounting Orchestrator — v2
 *
 * Central router for all AI accounting operations.
 * All task boundaries are visible in Genkit Dev UI traces.
 *
 * Tasks:
 *  - scan_document       → Inline document scan (OCR + extraction)
 *  - vat_report          → VAT report for a bimonthly period
 *  - overview            → VAT report → period overview (shared data fetch)
 *  - full_period_analysis → VAT + overview sharing same data
 *  - chat                → RAG v2 chat pipeline
 *  - learn_senders       → Update RegularSenders from invoice/expense history
 *  - revenue_analysis    → Multi-period revenue analytics + AI narrative
 *  - tax_estimate        → Israeli income-tax + BI advance payment estimation
 *
 * Input validation: every task validates its required fields before dispatch
 * and throws a descriptive error so callers get actionable messages.
 */

import { z } from 'genkit';
import { ai } from '@/lib/ai/genkit';
import { vatReportFlow } from './vat-report.flow';
import { overviewFlow } from './overview.flow';
import { chatFlow } from './chat.flow';
import { revenueAnalysisFlow } from './revenue-analysis.flow';
import { taxEstimationFlow } from './tax-estimation.flow';
import { processInlineDocumentScan } from '@/lib/invoice-processing/inline-scan-service';
import { learnRegularSendersFromHistory } from '@/lib/ai/sender-learning';
import { runTaxDocumentAgent } from '@/lib/ai/agents/tax-document-agent';
import { getInvoiceFirebase, getExpenseFirebase } from '@/lib/firebase/app-data';
import {
  createRecordSnapshotFromInvoiceRecord,
  createRecordSnapshotFromExpenseRecord,
  validateReviewRecord,
} from '@/lib/review-queue/validation';
import { buildReviewProvenance, findLinkedScanJobForRecord } from '@/lib/review-queue/source-resolution';
import { computeVatImpactPreview } from '@/lib/review-queue/vat-impact';
import {
  searchDocumentsTool,
  getDocumentDetailsTool,
  validateDocumentTool,
  findDuplicateDocumentsTool,
  findSuspiciousAmountsTool,
  explainDocumentProblemTool,
  compareVatPeriodsTool,
  explainVatReportTool,
  rerunDocumentValidationTool,
  approveDocumentTool,
  markDocumentNeedsReviewTool,
} from '@/lib/ai/tools/accounting-tools';

const OrchestratorInputSchema = z.object({
  task: z.enum([
    'scan_document',
    'vat_report',
    'overview',
    'full_period_analysis',
    'chat',
    'learn_senders',
    'revenue_analysis',
    'tax_estimate',
    'tax_documents',
    'review_document',
    'agent_tool_call',
  ]),
  userId: z.string(),
  period: z.string().optional(),
  fileData: z
    .object({
      text: z.string().optional().default(''),
      base64Image: z.string().optional(),
      imageMimeType: z.string().optional(),
      pdfDataUrl: z.string().optional(),
      pdfFilename: z.string().optional(),
      userName: z.string().optional(),
      ownerContext: z
        .object({
          userNames: z.array(z.string()),
          ownerTaxId: z.string().optional(),
        })
        .optional(),
      recordId: z.string().optional(),
      recordKind: z.enum(['invoice', 'expense']).optional(),
    })
    .optional(),
  vatOptions: z
    .object({
      adjustments: z.number().optional(),
      skipChecklist: z.boolean().optional(),
    })
    .optional(),
  /** Required for task: 'chat' */
  chatPrompt: z.string().optional(),
  /** Optional session continuation id for task: 'chat' */
  sessionId: z.string().optional(),
  /** Required for task: 'revenue_analysis' — YYYY-MM periods, max 12 */
  revenuePeriods: z.array(z.string()).optional(),
  /** Whether to include AI narrative in revenue_analysis (default true) */
  revenueIncludeInsights: z.boolean().optional(),
  /** Required for task: 'tax_estimate' — tax year integer */
  taxYear: z.number().optional(),
  accessToken: z.string().optional(),
  /** Required for task: 'review_document' */
  reviewKind: z.enum(['invoice', 'expense']).optional(),
  reviewDocumentId: z.string().optional(),
  /** Required for task: 'agent_tool_call' */
  toolName: z.string().optional(),
  toolInput: z.record(z.unknown()).optional(),
});

export type OrchestratorInput = z.infer<typeof OrchestratorInputSchema>;

const LearningResultSchema = z.object({
  incomeSendersLearned: z.number(),
  expenseSendersLearned: z.number(),
  fromGmail: z.number(),
  total: z.number(),
});

const OrchestratorOutputSchema = z.object({
  task: z.string(),
  userId: z.string(),
  period: z.string().optional(),
  scanResult: z.any().optional(),
  vatReport: z.any().optional(),
  overview: z.any().optional(),
  chatResult: z.object({
    text: z.string(),
    sessionId: z.string(),
    widgets: z.array(z.any()).optional(),
  }).optional(),
  learnResult: LearningResultSchema.optional(),
  revenueAnalysis: z.any().optional(),
  taxEstimate: z.any().optional(),
  taxDocumentsScan: z.any().optional(),
});

export type OrchestratorOutput = z.infer<typeof OrchestratorOutputSchema>;

/**
 * Accounting Orchestrator flow.
 * Single entry point for all AI accounting operations.
 */
export const accountingOrchestratorFlow = ai.defineFlow(
  {
    name: 'accountingOrchestrator',
    inputSchema: OrchestratorInputSchema,
    outputSchema: OrchestratorOutputSchema,
  },
  async (input) => {
    const { task, userId, period } = input;

    // ── Guard: userId must be non-empty ──────────────────────────────────────
    if (!userId?.trim()) {
      throw new Error('accountingOrchestrator: userId is required for all tasks');
    }

    switch (task) {
      // ── scan_document: Agent 1 only ─────────────────────────────────────────
      case 'scan_document': {
        if (!input.fileData) {
          throw new Error('scan_document requires fileData (text, base64Image, or pdfDataUrl)');
        }
        const { text, base64Image, pdfDataUrl } = input.fileData;
        if (!text && !base64Image && !pdfDataUrl) {
          throw new Error('scan_document: fileData must contain at least one of text, base64Image, or pdfDataUrl');
        }
        const scanResult = await ai.run('route-to-inline-document-scan', () =>
          processInlineDocumentScan({
            userId,
            requestedKind: 'auto',
            text: input.fileData!.text ?? '',
            base64Image: input.fileData!.base64Image,
            imageMimeType: input.fileData!.imageMimeType,
            pdfDataUrl: input.fileData!.pdfDataUrl,
            ownerContext: input.fileData!.ownerContext
              ? {
                  userNames: input.fileData!.ownerContext.userNames ?? [],
                  ownerTaxId: input.fileData!.ownerContext.ownerTaxId,
                }
              : undefined,
          }),
        );
        return { task, userId, scanResult };
      }

      // ── vat_report: Agent 2 only ────────────────────────────────────────────
      case 'vat_report': {
        if (!period) throw new Error('vat_report requires period (format: YYYY-MM or YYYY-MM/YYYY-MM)');
        const vatReport = await ai.run('route-to-vat-report', () =>
          vatReportFlow({
            userId,
            period,
            adjustments: input.vatOptions?.adjustments ?? 0,
            skipChecklist: input.vatOptions?.skipChecklist ?? false,
          }),
        );
        return { task, userId, period, vatReport };
      }

      // ── overview: Agent 2 → Agent 3 ─────────────────────────────────────────
      case 'overview': {
        if (!period) throw new Error('overview requires period');
        // Fetch VAT data first, then pass to overview to avoid double fetch
        const vatReport = await ai.run('route-to-vat-report-for-overview', () =>
          vatReportFlow({ userId, period, adjustments: 0, skipChecklist: true }),
        );
        const overview = await ai.run('route-to-overview', () =>
          overviewFlow({ userId, period, vatReportData: vatReport }),
        );
        return { task, userId, period, vatReport, overview };
      }

      // ── full_period_analysis: Agent 2 + Agent 3 sharing same data ───────────
      case 'full_period_analysis': {
        if (!period) throw new Error('full_period_analysis requires period');
        // Fetch VAT report once, share with overview
        const vatReport = await ai.run('route-to-vat-report-full', () =>
          vatReportFlow({
            userId,
            period,
            adjustments: input.vatOptions?.adjustments ?? 0,
            skipChecklist: false,
          }),
        );
        const overview = await ai.run('route-to-overview-full', () =>
          overviewFlow({ userId, period, vatReportData: vatReport }),
        );
        return { task, userId, period, vatReport, overview };
      }

      // ── chat: RAG v2 pipeline ────────────────────────────────────────────────
      case 'chat': {
        if (!input.chatPrompt?.trim()) throw new Error('chat requires a non-empty chatPrompt');
        const chatResult = await ai.run('route-to-chat', () =>
          chatFlow({ userId, prompt: input.chatPrompt!, sessionId: input.sessionId, maxHistoryTurns: 8 }),
        );
        return { task, userId, chatResult };
      }

      // ── learn_senders: update RegularSenders from invoice/expense history ───
      case 'learn_senders': {
        const learnResult = await ai.run('route-to-learn-senders', () =>
          learnRegularSendersFromHistory(userId),
        );
        return { task, userId, learnResult };
      }

      // ── revenue_analysis: multi-period analytics + top clients + trends ─────
      case 'revenue_analysis': {
        if (!input.revenuePeriods?.length) {
          throw new Error('revenue_analysis requires revenuePeriods (array of YYYY-MM strings, max 12)');
        }
        if (input.revenuePeriods.length > 12) {
          throw new Error('revenue_analysis: revenuePeriods must contain at most 12 periods');
        }
        const revenueAnalysis = await ai.run('route-to-revenue-analysis', () =>
          revenueAnalysisFlow({
            userId,
            periods: input.revenuePeriods!,
            includeInsights: input.revenueIncludeInsights ?? true,
          }),
        );
        return { task, userId, revenueAnalysis };
      }

      // ── tax_estimate: Israeli income tax + BI advance payment estimation ────
      case 'tax_estimate': {
        const currentYear = new Date().getFullYear();
        const year = input.taxYear ?? currentYear;
        if (year < 2020 || year > currentYear + 1) {
          throw new Error(`tax_estimate: taxYear must be between 2020 and ${currentYear + 1}`);
        }
        const taxEstimate = await ai.run('route-to-tax-estimate', () =>
          taxEstimationFlow({ userId, taxYear: year, includeGuidance: true }),
        );
        return { task, userId, taxEstimate };
      }

            // ── tax_documents: extract tax certificates ────────────────────────────
      case 'tax_documents': {
        const scan = await ai.run('route-to-tax-documents', () =>
          runTaxDocumentAgent(userId, input.accessToken)
        );
        return { task, userId, taxDocumentsScan: scan };
      }

      // ── review_document: full document detail for agent review ───────────────
      case 'review_document': {
        const { reviewKind, reviewDocumentId } = input;
        if (!reviewKind || !reviewDocumentId) throw new Error("review_document requires reviewKind and reviewDocumentId");
        const record = await ai.run('load-review-document', () =>
          reviewKind === 'invoice'
            ? getInvoiceFirebase(userId, reviewDocumentId)
            : getExpenseFirebase(userId, reviewDocumentId)
        );
        if (!record) return { task, userId, reviewDocument: null };
        const data = record as Record<string, unknown>;
        const snapshot = reviewKind === 'invoice'
          ? createRecordSnapshotFromInvoiceRecord(data)
          : createRecordSnapshotFromExpenseRecord(data);
        const [validation, linkedScanJob] = await Promise.all([
          validateReviewRecord(snapshot),
          findLinkedScanJobForRecord(userId, reviewKind, reviewDocumentId).catch(() => null),
        ]);
        const provenance = buildReviewProvenance({
          linkedScanJobId: linkedScanJob?.id ?? null,
          gmailMessageId: data.gmailMessageId as string | null,
          contentRaw: data.contentRaw as string | null,
          driveFileId: data.driveFileId as string | null,
        });
        const vatImpact = computeVatImpactPreview({
          kind: reviewKind,
          totalAmount: Number(data.totalAmount ?? 0),
          vat: Number(data.vat ?? 0),
          category: data.category as string | null,
        });
        return { task, userId, reviewDocument: { record: data, validation, provenance, vatImpact, rawOcrText: data.contentRaw ?? null } };
      }

      // ── agent_tool_call: structured tool invocation with confirmation gate ───
      case 'agent_tool_call': {
        const { toolName, toolInput } = input;
        if (!toolName) throw new Error("agent_tool_call requires toolName");

        const WRITE_TOOL_NAMES = new Set(['rerun_document_validation', 'approve_document', 'mark_document_needs_review']);
        const READ_TOOL_NAMES = new Set(['search_documents', 'get_document_details', 'validate_document', 'find_duplicate_documents', 'find_suspicious_amounts', 'explain_document_problem', 'compare_vat_periods', 'explain_vat_report']);

        if (!READ_TOOL_NAMES.has(toolName) && !WRITE_TOOL_NAMES.has(toolName)) {
          throw new Error(`Unknown tool: ${toolName}`);
        }

        const mergedInput = { userId, ...toolInput };

        const toolMap: Record<string, (input: Record<string, unknown>) => Promise<unknown>> = {
          search_documents: (i) => searchDocumentsTool(i as Parameters<typeof searchDocumentsTool>[0]),
          get_document_details: (i) => getDocumentDetailsTool(i as Parameters<typeof getDocumentDetailsTool>[0]),
          validate_document: (i) => validateDocumentTool(i as Parameters<typeof validateDocumentTool>[0]),
          find_duplicate_documents: (i) => findDuplicateDocumentsTool(i as Parameters<typeof findDuplicateDocumentsTool>[0]),
          find_suspicious_amounts: (i) => findSuspiciousAmountsTool(i as Parameters<typeof findSuspiciousAmountsTool>[0]),
          explain_document_problem: (i) => explainDocumentProblemTool(i as Parameters<typeof explainDocumentProblemTool>[0]),
          compare_vat_periods: (i) => compareVatPeriodsTool(i as Parameters<typeof compareVatPeriodsTool>[0]),
          explain_vat_report: (i) => explainVatReportTool(i as Parameters<typeof explainVatReportTool>[0]),
          rerun_document_validation: (i) => rerunDocumentValidationTool(i as Parameters<typeof rerunDocumentValidationTool>[0]),
          approve_document: (i) => approveDocumentTool(i as Parameters<typeof approveDocumentTool>[0]),
          mark_document_needs_review: (i) => markDocumentNeedsReviewTool(i as Parameters<typeof markDocumentNeedsReviewTool>[0]),
        };

        const result = await ai.run(`tool-${toolName}`, () => toolMap[toolName](mergedInput));
        return { task, userId, toolName, toolResult: result };
      }

      default:
        throw new Error(`Unknown task: ${task}`);
    }
  },
);
