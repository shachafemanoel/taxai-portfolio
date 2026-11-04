import { httpError } from '@/lib/api/respond';
import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { approveSession, assertTaxSessionAccess } from '@/lib/session/tax-session-service';

type RouteContext = { params: Promise<Record<string, string>> };

export const POST = withTaxContextEnvelope(async (context, _req, routeContext?: RouteContext) => {
  const id = (await routeContext?.params)?.id;
  if (!id) throw httpError('validation_error', 'Session ID is required', 400);

  await assertTaxSessionAccess({ context, taxSessionId: id });
  const result = await approveSession(context, id);

  return {
    session_id: id,
    status: 'locked' as const,
    snapshot_id: result.snapshot_id,
    approved_at: result.approved_at,
  };
});
