import { z } from 'zod';
import { withTaxContext } from '@/lib/gateway/tax-context';
import { toErrorResponse } from '@/lib/api/route-errors';
import { assertTaxSessionAccess } from '@/lib/session/tax-session-service';
import { getSessionDocumentCounts, listSessionDocuments } from '@/lib/session/session-data-service';
import { cacheResponse, errorResponse, successResponse } from '@/lib/middleware/mobile-response';

const QuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(250).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

/**
 * GET /api/sessions/[id]/documents
 * Unified session-scoped document feed for web and iOS clients.
 * Query: limit (1-250, default 50), offset (default 0)
 */
export const GET = withTaxContext(async (context, req) => {
  try {
    const id = new URL(req.url).pathname.split('/')[3];
    if (!id) return errorResponse('INVALID_REQUEST', 'Session ID is required', undefined, 400);

    await assertTaxSessionAccess({ context, taxSessionId: id });

    const sp = new URL(req.url).searchParams;
    const query = QuerySchema.parse({
      limit: sp.get('limit') ?? undefined,
      offset: sp.get('offset') ?? undefined,
    });

    const [documents, counts] = await Promise.all([
      listSessionDocuments(context.userId, id, query),
      getSessionDocumentCounts(context.userId, id),
    ]);

    return cacheResponse(
      successResponse({ documents, counts }),
      60, // 1 min — changes only on upload
    );
  } catch (error) {
    return toErrorResponse(error, 'Failed to load session documents');
  }
});
