import type { Agent, AgentExecutionContext, Tool, ToolExecutionContext } from '@/agents/types';
import {
  createAgentRun,
  createToolRun,
  markAgentRunFailed,
  markAgentRunRunning,
  markAgentRunSucceeded,
  markToolRunFailed,
  markToolRunRunning,
  markToolRunSucceeded,
} from '@/agents/runtime/run-logger';
import { ensureOpenTaxSessionForContext } from '@/lib/session/tax-session-service';

export async function ensureAgentContext<TInput>(
  agent: Agent<TInput, unknown>,
  ctx: AgentExecutionContext,
  requestedTaxSessionId?: string,
): Promise<AgentExecutionContext> {
  const session = await ensureOpenTaxSessionForContext(ctx.taxContext, {
    taxSessionId: requestedTaxSessionId ?? ctx.taxContext.taxSessionId,
    supportedStatuses: agent.supportedSessionStatuses,
  });

  return {
    ...ctx,
    taxContext: {
      ...ctx.taxContext,
      taxSessionId: session.id,
    },
  };
}

export async function runAgentWithLifecycle<TInput, TOutput>(
  agent: Agent<TInput, TOutput>,
  input: TInput,
  ctx: AgentExecutionContext,
  runner: (runtimeContext: AgentExecutionContext & { agentRunId: string }) => Promise<TOutput>,
) {
  const agentRun = await createAgentRun(agent.agentType, input, ctx);
  const runtimeContext: AgentExecutionContext & { agentRunId: string } = {
    ...ctx,
    agentRunId: agentRun.id,
  };

  await markAgentRunRunning(agentRun.id, runtimeContext);

  try {
    const output = await runner(runtimeContext);
    await markAgentRunSucceeded(agentRun.id, output, runtimeContext);
    return output;
  } catch (error) {
    await markAgentRunFailed(
      agentRun.id,
      error instanceof Error ? error.message : String(error),
      runtimeContext,
    );
    throw error;
  }
}

export async function runToolWithLifecycle<TInput, TOutput>(
  tool: Tool<TInput, TOutput>,
  input: TInput,
  ctx: ToolExecutionContext,
) {
  const toolRun = await createToolRun(tool.toolType, input, ctx);
  const runtimeContext: ToolExecutionContext = {
    ...ctx,
  };

  await markToolRunRunning(toolRun.id, runtimeContext);

  try {
    const output = await tool.execute(input, runtimeContext);
    await markToolRunSucceeded(toolRun.id, output, runtimeContext);
    return output;
  } catch (error) {
    await markToolRunFailed(
      toolRun.id,
      error instanceof Error ? error.message : String(error),
      runtimeContext,
    );
    throw error;
  }
}
