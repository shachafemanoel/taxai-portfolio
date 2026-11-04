import type { AgentExecutionContext, ToolExecutionContext } from '@/agents/types';
import { logAuditEvent } from '@/lib/audit/audit-logger';

function resolveTraceId(ctx: Pick<AgentExecutionContext | ToolExecutionContext, 'traceId' | 'taxContext'>) {
  return ctx.traceId || ctx.taxContext.requestId;
}

function makeRun(fields: Record<string, unknown>) {
  return { id: crypto.randomUUID(), ...fields };
}

export async function createAgentRun(
  agentType: string,
  input: unknown,
  ctx: AgentExecutionContext,
) {
  const { taxContext } = ctx;
  if (!taxContext.taxSessionId) {
    throw new Error('createAgentRun requires an attached taxSessionId in TaxContext');
  }
  return makeRun({ taxSessionId: taxContext.taxSessionId, userId: taxContext.userId, agentType, status: 'pending', input, traceId: resolveTraceId(ctx) });
}

export async function markAgentRunRunning(id: string, ctx?: AgentExecutionContext) {
  await logAuditEvent({ taxContext: ctx?.taxContext, eventType: 'agent.started', agentRunId: id, metadata: {} });
  return makeRun({ id, status: 'running' });
}

export async function markAgentRunSucceeded(id: string, output: unknown, ctx?: AgentExecutionContext) {
  await logAuditEvent({ taxContext: ctx?.taxContext, eventType: 'agent.succeeded', agentRunId: id, metadata: {} });
  return makeRun({ id, status: 'succeeded', output, completedAt: new Date() });
}

export async function markAgentRunFailed(id: string, error: string | null, ctx?: AgentExecutionContext) {
  await logAuditEvent({ taxContext: ctx?.taxContext, eventType: 'agent.failed', agentRunId: id, metadata: { error } });
  return makeRun({ id, status: 'failed', error, completedAt: new Date() });
}

export async function updateAgentRunStatus(id: string, status: string, output?: unknown, error?: string | null) {
  return makeRun({ id, status, output, error });
}

export async function createToolRun(toolType: string, input: unknown, ctx: ToolExecutionContext) {
  const { taxContext, agentRunId } = ctx;
  if (!taxContext.taxSessionId) {
    throw new Error('createToolRun requires an attached taxSessionId in TaxContext');
  }
  return makeRun({ taxSessionId: taxContext.taxSessionId, agentRunId: agentRunId ?? null, toolType, status: 'pending', input, traceId: resolveTraceId(ctx) });
}

export async function markToolRunRunning(id: string, ctx?: ToolExecutionContext) {
  await logAuditEvent({ taxContext: ctx?.taxContext, eventType: 'tool.started', toolRunId: id, metadata: {} });
  return makeRun({ id, status: 'running' });
}

export async function markToolRunSucceeded(id: string, output: unknown, ctx?: ToolExecutionContext) {
  await logAuditEvent({ taxContext: ctx?.taxContext, eventType: 'tool.succeeded', toolRunId: id, metadata: {} });
  return makeRun({ id, status: 'succeeded', output, completedAt: new Date() });
}

export async function markToolRunFailed(id: string, error: string | null, ctx?: ToolExecutionContext) {
  await logAuditEvent({ taxContext: ctx?.taxContext, eventType: 'tool.failed', toolRunId: id, metadata: { error } });
  return makeRun({ id, status: 'failed', error, completedAt: new Date() });
}

export async function updateToolRunStatus(id: string, status: string, output?: unknown, error?: string | null) {
  return makeRun({ id, status, output, error });
}
