import type { Agent } from '@/agents/types';
import { documentAnalysisAgent } from '@/agents/document-analysis/document-analysis.agent';
import { ensureAgentContext, runAgentWithLifecycle } from '@/agents/runtime/agent-runtime';
import { persistAnalyzedDocument } from '@/lib/documents/persist-analyzed-document';
import { logAuditEvent } from '@/lib/audit/audit-logger';

export interface IntakeAgentInput {
  scanJobId: string;
  taxSessionId?: string;
}

export interface IntakeAgentOutput {
  taxSessionId: string;
  invoiceId?: string;
  expenseId?: string;
}

export const intakeAgent: Agent<IntakeAgentInput, IntakeAgentOutput> = {
  name: 'intakeAgent',
  agentType: 'intake',
  supportedSessionStatuses: ['open'],

  async run(input, ctx): Promise<IntakeAgentOutput> {
    const runtimeContext = await ensureAgentContext(this, ctx, input.taxSessionId);

    return runAgentWithLifecycle(this, input, runtimeContext, async (agentCtx) => {
      const analysis = await documentAnalysisAgent.run(
        {
          scanJobId: input.scanJobId,
          taxSessionId: agentCtx.taxContext.taxSessionId,
        },
        agentCtx,
      );

      const persisted = await persistAnalyzedDocument({
        userId: agentCtx.taxContext.userId,
        scanJobId: input.scanJobId,
        analysis,
      });

      await logAuditEvent({
        taxContext: agentCtx.taxContext,
        taxSessionId: persisted.taxSessionId,
        userId: agentCtx.taxContext.userId,
        agentRunId: agentCtx.agentRunId,
        eventType: 'document.persisted',
        metadata: {
          scanJobId: input.scanJobId,
          invoiceId: persisted.invoiceId ?? null,
          expenseId: persisted.expenseId ?? null,
          classification: analysis.classification.type,
          requiresReview: analysis.requiresReview,
        },
      });

      return persisted;
    });
  },
};
