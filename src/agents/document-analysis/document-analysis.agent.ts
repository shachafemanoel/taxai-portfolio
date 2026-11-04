import type { Agent } from '@/agents/types';
import { ensureAgentContext, runAgentWithLifecycle, runToolWithLifecycle } from '@/agents/runtime/agent-runtime';
import type { ClassifyDocumentOutput } from '@/tools/classify-document.tool';
import { classifyDocumentTool } from '@/tools/classify-document.tool';
import type { ExtractedDocumentFieldsOutput } from '@/tools/extract-document-fields.tool';
import { extractDocumentFieldsTool } from '@/tools/extract-document-fields.tool';
import { ScanJobRepository } from '@/lib/invoice-processing/repositories/scan-job-repository';

export interface DocumentAnalysisAgentInput {
  scanJobId: string;
  taxSessionId?: string;
}

export interface DocumentAnalysisAgentOutput {
  taxSessionId: string;
  classification: {
    type: ClassifyDocumentOutput['type'];
    confidence: number;
  };
  extracted: ExtractedDocumentFieldsOutput;
  requiresReview: boolean;
}

export function deriveRequiresReview(
  classification: DocumentAnalysisAgentOutput['classification'],
  extracted: ExtractedDocumentFieldsOutput,
) {
  const reasons: string[] = [];
  const totalAmount = extracted.normalizedInvoice.totalAmount;
  const amount = extracted.normalizedInvoice.amount;
  const supplierName = extracted.normalizedInvoice.supplierName;
  const invoiceNumber = extracted.normalizedInvoice.invoiceNumber;
  const issueDate = extracted.normalizedInvoice.issueDate;

  if (classification.confidence < 0.75) {
    reasons.push('low_classification_confidence');
  }

  if (!supplierName && !invoiceNumber) {
    reasons.push('missing_supplier_and_invoice_number');
  }

  if (!issueDate) {
    reasons.push('missing_issue_date');
  }

  if (typeof totalAmount === 'number' && totalAmount <= 0) {
    reasons.push('non_positive_total');
  }

  if (
    typeof totalAmount === 'number' &&
    typeof amount === 'number' &&
    amount > totalAmount
  ) {
    reasons.push('amount_exceeds_total');
  }

  return reasons.length > 0;
}

type DocumentAnalysisDeps = {
  scanJobRepo: { getById: (userId: string, id: string) => Promise<{ rawText?: string | null } | null> };
  classifyTool: typeof classifyDocumentTool;
  extractTool: typeof extractDocumentFieldsTool;
  ensureAgentContext: typeof ensureAgentContext;
  runAgentWithLifecycle: typeof runAgentWithLifecycle;
  runToolWithLifecycle: typeof runToolWithLifecycle;
};

export function createDocumentAnalysisAgent(
  deps: DocumentAnalysisDeps,
): Agent<DocumentAnalysisAgentInput, DocumentAnalysisAgentOutput> {
  const agent: Agent<DocumentAnalysisAgentInput, DocumentAnalysisAgentOutput> = {
    name: 'documentAnalysisAgent',
    agentType: 'document_analysis',
    supportedSessionStatuses: ['open'],

    async run(input, ctx) {
      const runtimeContext = await deps.ensureAgentContext(agent, ctx, input.taxSessionId);

      return deps.runAgentWithLifecycle(agent, input, runtimeContext, async (agentCtx) => {
        const scanJob = await deps.scanJobRepo.getById(agentCtx.taxContext.userId, input.scanJobId);

        if (!scanJob) {
          throw new Error('Scan job not found for current user');
        }

        const classification = await deps.runToolWithLifecycle(
          deps.classifyTool,
          {
            scanJobId: input.scanJobId,
            text: scanJob.rawText ?? '',
          },
          {
            ...agentCtx,
          },
        );

        const extracted = await deps.runToolWithLifecycle(
          deps.extractTool,
          {
            text: scanJob.rawText ?? '',
          },
          {
            ...agentCtx,
          },
        );

        return {
          taxSessionId: agentCtx.taxContext.taxSessionId!,
          classification: {
            type: classification.type,
            confidence: classification.confidence,
          },
          extracted,
          requiresReview: deriveRequiresReview(
            {
              type: classification.type,
              confidence: classification.confidence,
            },
            extracted,
          ),
        };
      });
    },
  };

  return agent;
}

export const documentAnalysisAgent = createDocumentAnalysisAgent({
  scanJobRepo: new ScanJobRepository(),
  classifyTool: classifyDocumentTool,
  extractTool: extractDocumentFieldsTool,
  ensureAgentContext,
  runAgentWithLifecycle,
  runToolWithLifecycle,
});
