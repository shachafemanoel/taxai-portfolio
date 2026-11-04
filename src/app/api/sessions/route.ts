import { withTaxContext } from '@/lib/gateway/tax-context';
import { ensureOpenTaxSessionForContext, listTaxSessionsForContext } from '@/lib/session/tax-session-service';
import { getSessionDocumentCounts } from '@/lib/session/session-data-service';
import { toErrorResponse } from '@/lib/api/route-errors';
import { cacheResponse, successResponse } from '@/lib/middleware/mobile-response';

/**
 * GET /api/sessions
 * Lists all TaxSessions for authenticated user with document counts.
 */
export const GET = withTaxContext(async (context) => {
  try {
    const sessions = await listTaxSessionsForContext(context);
    const counts = await Promise.all(
      sessions.map((s) => getSessionDocumentCounts(context.userId, s.id)),
    );

    return cacheResponse(
      successResponse({
        sessions: sessions.map((s, i) => ({
          id: s.id,
          status: s.status,
          taxYear: s.taxYear,
          periodType: s.periodType,
          periodStart: s.periodStart,
          periodEnd: s.periodEnd,
          invoiceCount: counts[i]?.invoices ?? 0,
          expenseCount: counts[i]?.expenses ?? 0,
          scanJobCount: counts[i]?.scanJobs ?? 0,
          createdAt: s.createdAt,
        })),
      }),
      60, // 1 min — session list changes infrequently
    );
  } catch (error) {
    return toErrorResponse(error, 'Failed to list tax sessions');
  }
});

/**
 * POST /api/sessions
 * Creates or returns the open TaxSession for the current period.
 */
export const POST = withTaxContext(async (context, req) => {
  try {
    const body = await req.json().catch(() => ({}));
    const session = await ensureOpenTaxSessionForContext(context, {
      taxSessionId: body.taxSessionId,
    });
    return successResponse({ session });
  } catch (error) {
    return toErrorResponse(error, 'Failed to create tax session');
  }
});
