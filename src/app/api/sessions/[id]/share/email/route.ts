import { z } from 'zod';
import { httpError } from '@/lib/api/respond';
import {
  createSnapshotReportShare,
  listReportShares,
} from '@/lib/firebase/report-shares';
import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { sendAccountantPackage } from '@/lib/reports/accountant-mailer';
import { assertTaxSessionAccess, sessionVatPeriod } from '@/lib/session/tax-session-service';

type RouteContext = { params: Promise<Record<string, string>> };

const BodySchema = z.object({
  accountant_email: z.string().email(),
}).strict();

export const POST = withTaxContextEnvelope(async (context, req, routeContext?: RouteContext) => {
  const id = (await routeContext?.params)?.id;
  if (!id) throw httpError('validation_error', 'Session ID is required', 400);

  const body = BodySchema.parse(await req.json().catch(() => ({})));
  const session = await assertTaxSessionAccess({ context, taxSessionId: id });
  if (session.status !== 'locked') {
    throw httpError('not_locked', 'Session must be locked before sharing', 409);
  }

  const snapshotId = session.approvedSnapshotId;
  if (!snapshotId) {
    throw httpError('snapshot_not_found', 'Approved snapshot is missing for this session', 409);
  }

  const period = sessionVatPeriod(session);
  const existing = (await listReportShares(context.userId, period)).find(
    (share) =>
      share.isActive &&
      share.snapshotId === snapshotId &&
      share.accountantEmail === body.accountant_email,
  );

  const share = existing
    ? { token: existing.token }
    : await createSnapshotReportShare(context.userId, {
        snapshotId,
        period,
        accountantEmail: body.accountant_email,
        ttlDays: 30,
      });

  await sendAccountantPackage(context.userId, {
    token: share.token,
    accountant_email: body.accountant_email,
    period,
    formats: ['csv', 'json', 'pdf'],
  });

  return { sent: true, token: share.token };
});
