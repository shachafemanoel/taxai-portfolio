import { NextResponse } from 'next/server';
import { toErrorResponse } from '@/lib/api/route-errors';
import { withTaxContext } from '@/lib/gateway/tax-context';
import { assertTaxSessionAccess } from '@/lib/session/tax-session-service';
import { TaxSessionService } from '@/lib/services/tax-session-summary-service';
import { withMobileCompat } from '@/lib/services/mobile-response-adapter';
import { listVatReportSnapshots } from '@/lib/vat/snapshot-service';

function sessionId(req: Request) {
  return new URL(req.url).pathname.split('/')[4] ?? '';
}

export const GET = withTaxContext(async (context, req) => {
  try {
    const id = sessionId(req);
    if (!id) {
      return NextResponse.json({ error: 'Session ID is required' }, { status: 400 });
    }

    await assertTaxSessionAccess({ context, taxSessionId: id });

    const service = new TaxSessionService();
    const [vat, snapshots] = await Promise.all([
      service.getSessionVat(context.userId, id),
      listVatReportSnapshots(context.userId).catch(() => []),
    ]);

    const latestSnapshot = snapshots.find((snapshot) => snapshot.taxSessionId === id) ?? null;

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
