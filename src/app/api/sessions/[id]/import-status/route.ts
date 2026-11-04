import { NextResponse } from 'next/server';
import { withTaxContext } from '@/lib/gateway/tax-context';
import { toErrorResponse } from '@/lib/api/route-errors';
import { assertTaxSessionAccess } from '@/lib/session/tax-session-service';
import { getSessionImportStatus } from '@/lib/session/session-data-service';

function getSessionId(req: Request) {
  const pathParts = new URL(req.url).pathname.split('/');
  return pathParts[3];
}

/**
 * GET /api/sessions/[id]/import-status
 * Returns scan/import progress for the requested TaxSession.
 */
export const GET = withTaxContext(async (context, req) => {
  try {
    const id = getSessionId(req);
    if (!id) {
      return NextResponse.json({ error: 'Session ID is required' }, { status: 400 });
    }

    await assertTaxSessionAccess({ context, taxSessionId: id });

    const importStatus = await getSessionImportStatus(context.userId, id);

    return NextResponse.json({
      data: importStatus,
    });
  } catch (error) {
    return toErrorResponse(error, 'Failed to load session import status');
  }
});
