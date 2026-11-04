import { z } from 'zod';
import { httpError } from '@/lib/api/respond';
import { listReportShares, revokeReportShare } from '@/lib/firebase/report-shares';
import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { assertTaxSessionAccess, reopenSession } from '@/lib/session/tax-session-service';

type RouteContext = { params: Promise<Record<string, string>> };

const BodySchema = z.object({
  force: z.boolean().optional(),
}).strict();

export const POST = withTaxContextEnvelope(async (context, req, routeContext?: RouteContext) => {
  const id = (await routeContext?.params)?.id;
  if (!id) throw httpError('validation_error', 'Session ID is required', 400);

  await assertTaxSessionAccess({ context, taxSessionId: id });
  const body = BodySchema.parse(await req.json().catch(() => ({})));

  const activeShares = (await listReportShares(context.userId)).filter((share) => share.isActive);
  if (activeShares.length > 0 && body.force !== true) {
    throw httpError('share_exists', 'Active report shares must be revoked before reopening', 409);
  }

  if (activeShares.length > 0) {
    await Promise.all(activeShares.map((share) => revokeReportShare(share.token)));
  }

  await reopenSession(context, id);
  return {
    session_id: id,
    status: 'open' as const,
  };
});
