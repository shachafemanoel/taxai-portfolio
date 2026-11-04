import { z } from 'zod';
import { httpError } from '@/lib/api/respond';
import {
  createSnapshotReportShare,
  getReportShareForTokenPage,
  revokeReportShare,
} from '@/lib/firebase/report-shares';
import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { assertTaxSessionAccess, sessionVatPeriod } from '@/lib/session/tax-session-service';

type RouteContext = { params: Promise<Record<string, string>> };

const PostBodySchema = z.object({
  accountant_email: z.string().email().nullable().optional(),
  ttl_days: z.number().int().min(1).max(365).default(30),
}).strict();

const DeleteBodySchema = z.object({
  token: z.string().min(1).optional(),
}).strict();

export const POST = withTaxContextEnvelope(async (context, req, routeContext?: RouteContext) => {
  const id = (await routeContext?.params)?.id;
  if (!id) throw httpError('validation_error', 'Session ID is required', 400);

  const body = PostBodySchema.parse(await req.json().catch(() => ({})));
  const session = await assertTaxSessionAccess({ context, taxSessionId: id });
  if (session.status !== 'locked') {
    throw httpError('not_locked', 'Session must be locked before sharing', 409);
  }

  const snapshotId = session.approvedSnapshotId;
  if (!snapshotId) {
    throw httpError('snapshot_not_found', 'Approved snapshot is missing for this session', 409);
  }

  return createSnapshotReportShare(context.userId, {
    snapshotId,
    period: sessionVatPeriod(session),
    accountantEmail: body.accountant_email ?? null,
    ttlDays: body.ttl_days,
  });
});

export const DELETE = withTaxContextEnvelope(async (context, req, routeContext?: RouteContext) => {
  const id = (await routeContext?.params)?.id;
  if (!id) throw httpError('validation_error', 'Session ID is required', 400);
  await assertTaxSessionAccess({ context, taxSessionId: id });

  const url = new URL(req.url);
  const body = DeleteBodySchema.parse(await req.json().catch(() => ({})));
  const token = body.token ?? url.searchParams.get('token');
  if (!token) throw httpError('validation_error', 'Share token is required', 400);

  const lookup = await getReportShareForTokenPage(token);
  if (!lookup || lookup.share.userId !== context.userId) {
    throw httpError('not_found', 'Report share not found', 404);
  }

  await revokeReportShare(token);
  return { token, revoked: true };
});
