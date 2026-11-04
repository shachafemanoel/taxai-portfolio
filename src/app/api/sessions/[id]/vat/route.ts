import { NextResponse } from 'next/server';
import { withTaxContext } from '@/lib/gateway/tax-context';
import { toErrorResponse } from '@/lib/api/route-errors';
import { assertTaxSessionAccess } from '@/lib/session/tax-session-service';
import { TaxSessionService } from '@/lib/services/tax-session-summary-service';
import { withMobileCompat } from '@/lib/services/mobile-response-adapter';
import { listVatReportSnapshots } from '@/lib/vat/snapshot-service';

function getSessionId(req: Request) {
  return new URL(req.url).pathname.split('/')[3];
}

export const GET = withTaxContext(async (context, req) => {
  try {
    const id = getSessionId(req);
    if (!id) {
      return NextResponse.json({ error: 'Session ID is required' }, { status: 400 });
    }

    await assertTaxSessionAccess({ context, taxSessionId: id });

    const service = new TaxSessionService();
    const [vat, snapshots] = await Promise.all([
      service.getSessionVat(context.userId, id),
      listVatReportSnapshots(context.userId).catch(() => []),
    ]);

    // Return the most recent snapshot for this session (if any)
    const latestSnapshot = snapshots.find(s => s.taxSessionId === id) ?? null;

    return NextResponse.json(
      withMobileCompat(
        { vat, snapshotId: latestSnapshot?.id ?? null, snapshotStatus: latestSnapshot?.status ?? null },
        { ok: true, status: 'ok' },
      ),
    );
  } catch (error) {
    return toErrorResponse(error, 'Failed to load session VAT summary');
  }
});
