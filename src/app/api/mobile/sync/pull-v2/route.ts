/**
 * GET /api/mobile/sync/pull-v2?entity=invoices&since=ISO&cursor=OPAQUE&limit=50
 *
 * Paginated pull — fetches one entity type at a time with cursor-based pagination.
 * Clients should pull in order: sessions → invoices → expenses, each paginated
 * until hasMore=false.
 *
 * Also supports: GET /api/mobile/sync/pull-v2?entity=deleted&since=ISO
 * Returns deleted record IDs for tombstone sync.
 */

import { z } from 'zod';
import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { buildPaginatedPull, buildDeletedIdsPull, MobileSyncInputError } from '@/lib/mobile/sync';
import { getMobileRequestId, hashUserId, logMobileApiEvent } from '@/lib/mobile/mobile-api-logger';

const querySchema = z.object({
  entity: z.enum(['sessions', 'invoices', 'expenses', 'deleted']),
  since: z.string().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  // force=true: ignore `since` filter and return all records (used by clients to recover from stale watermarks)
  force: z.coerce.boolean().optional().default(false),
});

export const GET = withMobileApiAuth(async (req, user) => {
  const requestId = getMobileRequestId(req);
  const url = new URL(req.url);
  const parsed = querySchema.safeParse({
    entity: url.searchParams.get('entity') || undefined,
    since: url.searchParams.get('since') || undefined,
    cursor: url.searchParams.get('cursor') || undefined,
    limit: url.searchParams.get('limit') || 50,
    force: url.searchParams.get('force') || undefined,
  });

  if (!parsed.success) {
    logMobileApiEvent('warn', 'sync_pull_invalid_query', {
      requestId,
      user: hashUserId(user.id),
    });
    return errorResponse('INVALID_REQUEST', 'Invalid pull-v2 query', parsed.error.flatten(), 400);
  }

  const { entity, since, cursor, limit, force } = parsed.data;

  try {
    if (entity === 'deleted') {
      const data = await buildDeletedIdsPull(user, since ?? null);
      logMobileApiEvent('info', 'sync_pull_deleted', {
        requestId,
        user: hashUserId(user.id),
        invoices: data.invoices.length,
        expenses: data.expenses.length,
      });
      return successResponse(data);
    }

    // force=true bypasses the since filter so clients can recover from stale watermarks
    const data = await buildPaginatedPull(user, { entity, since: force ? null : (since ?? null), cursor: cursor ?? null, limit });

    // Serialize with snake_case keys — iOS MobileSyncPullResponse CodingKeys expect:
    // next_cursor, has_more, total_count, pulled_at
    const wireData = {
      entity: data.entity,
      data: data.data,
      next_cursor: data.nextCursor,
      has_more: data.hasMore,
      total_count: data.totalCount,
      pulled_at: data.pulledAt,
    };
    const response = successResponse(wireData);
    if (data.data.length === 0 && cursor) {
      response.headers.set('X-Sync-Complete', 'true');
    }
    response.headers.set('X-Total-Count', String(data.totalCount));
    logMobileApiEvent('info', 'sync_pull_page', {
      requestId,
      user: hashUserId(user.id),
      entity,
      count: data.data.length,
      hasMore: data.hasMore,
      nextCursor: data.nextCursor ? 'present' : 'none',
      totalCount: data.totalCount,
      force,
    });

    return response;
  } catch (err) {
    if (err instanceof MobileSyncInputError) {
      logMobileApiEvent('warn', 'sync_pull_input_error', {
        requestId,
        user: hashUserId(user.id),
        entity,
        code: err.code,
      });
      return errorResponse(err.code, err.message, undefined, err.code === 'INVALID_CURSOR' ? 400 : 422);
    }
    logMobileApiEvent('error', 'sync_pull_unexpected_error', {
      requestId,
      user: hashUserId(user.id),
      entity,
      error: err instanceof Error ? err.message : String(err),
    });
    return errorResponse('SYNC_PULL_FAILED', 'Failed to build sync pull', undefined, 500);
  }
});
