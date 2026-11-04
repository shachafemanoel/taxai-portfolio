/**
 * GET /api/automation/feed?limit=20&cursor=<started_at>&type=<AutomationRunType>
 *
 * Unified activity feed: AutomationRun records merged with recent automation
 * job logs (document events), sorted by occurred_at desc.
 * Responses use the unified ApiEnvelope.
 */

import { z } from 'zod';
import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { listRuns } from '@/lib/automation/run-repository';
import type { AutomationRunStats } from '@/lib/automation/types';
import { listAutomationJobLogsFirebase } from '@/lib/firebase/automation-log-repository';

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().optional(),
  type: z.enum(['gmail_import', 'vat_draft', 'auto_resolve']).optional(),
});

interface FeedItem {
  id: string;
  kind: 'automation_run' | 'document_event';
  type: string;
  status: string;
  title: string;
  occurred_at: string;
  stats: AutomationRunStats | null;
  document_id: string | null;
}

const RUN_TITLES: Record<string, string> = {
  gmail_import: 'Gmail import',
  vat_draft: 'VAT report draft',
  auto_resolve: 'Auto-resolve review items',
};

export const GET = withTaxContextEnvelope(async (context, req) => {
  const url = new URL(req.url);
  const { limit, cursor, type } = querySchema.parse({
    limit: url.searchParams.get('limit') ?? undefined,
    cursor: url.searchParams.get('cursor') ?? undefined,
    type: url.searchParams.get('type') ?? undefined,
  });

  const { runs, next_cursor } = await listRuns(context.userId, { limit, cursor, type });

  const runItems: FeedItem[] = runs.map((run) => ({
    id: run.id,
    kind: 'automation_run',
    type: run.type,
    status: run.status,
    title: RUN_TITLES[run.type] ?? run.type,
    occurred_at: run.started_at,
    stats: run.stats,
    document_id: null,
  }));

  // Legacy job logs are merged into the first page only (they are a capped
  // array, not a paginated collection).
  let logItems: FeedItem[] = [];
  if (!cursor && !type) {
    const logs = await listAutomationJobLogsFirebase(context.userId, limit);
    logItems = logs.map((log, index) => ({
      id: `log_${log.startedAt}_${index}`,
      kind: 'document_event',
      type: log.jobName,
      status: log.status === 'success' ? 'succeeded' : log.status,
      title: log.summary || log.jobName,
      occurred_at: log.finishedAt || log.startedAt,
      stats: null,
      document_id: null,
    }));
  }

  const items = [...runItems, ...logItems]
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))
    .slice(0, limit);

  return { items, next_cursor };
});
