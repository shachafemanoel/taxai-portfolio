import type { AgentType, TaxSessionStatus, ToolType } from '@/lib/types/domain';
import type { TaxContext } from '@/lib/gateway/tax-context';

export type TriggerSource = 'http' | 'queue' | 'cron' | 'system';

export interface ExecutionContextBase {
  taxContext: TaxContext;
  traceId: string;
  triggerSource?: TriggerSource;
}

export interface ToolExecutionContext extends ExecutionContextBase {
  agentRunId?: string;
}

export interface AgentExecutionContext extends ExecutionContextBase {
  agentRunId?: string;
}

export interface Tool<TInput, TOutput> {
  name: string;
  toolType: ToolType;
  version: string;
  /**
   * Optional runtime validation schema (e.g. Zod) for inputs.
   * Kept as unknown here to avoid a hard dependency.
   */
  inputSchema?: unknown;
  outputSchema?: unknown;

  execute(input: TInput, ctx: ToolExecutionContext): Promise<TOutput>;
}

export interface Agent<TInput, TOutput> {
  name: string;
  agentType: AgentType;
  supportedSessionStatuses?: TaxSessionStatus[];
  inputSchema?: unknown;
  outputSchema?: unknown;

  run(input: TInput, ctx: AgentExecutionContext): Promise<TOutput>;
}

