import { toErrorResponse } from '@/lib/api/route-errors';
import { withTaxContext } from '@/lib/gateway/tax-context';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import {
  assertTaxSessionAccess,
  attachEntityToTaxSession,
  itemBelongsToTaxSession,
} from '@/lib/session/tax-session-service';
import { parseReviewItemId } from '@/lib/review-queue/review-actions';
import { performReviewRescan } from '@/lib/review-queue/review-rescan';

function getIds(req: Request) {
  const parts = new URL(req.url).pathname.split('/');
  return {
    sessionId: parts[3],
    itemId: parts[5],
  };
}

export const POST = withTaxContext(async (context, req) => {
  try {
    const { sessionId, itemId } = getIds(req);
    if (!sessionId || !itemId) {
      return Response.json({ error: 'Session ID and item ID are required' }, { status: 400 });
    }

    await assertTaxSessionAccess({ context, taxSessionId: sessionId });
    const allowed = await itemBelongsToTaxSession(context, sessionId, itemId);
    if (!allowed) {
      return Response.json({ error: 'Item does not belong to this session' }, { status: 403 });
    }

    const parsed = parseReviewItemId(itemId);
    if (parsed && (parsed.kind === 'invoice' || parsed.kind === 'expense' || parsed.kind === 'scanJob')) {
      await attachEntityToTaxSession({
        entityType: parsed.kind,
        entityId: parsed.entityId,
        taxSessionId: sessionId,
        userId: context.userId,
      }).catch(() => null);
    }

    const user = await getSessionUserOrNull(req);

    return performReviewRescan({
      userId: context.userId,
      userName: user?.name ?? context.name,
      accessToken: user?.accessToken,
      itemId,
    });
  } catch (error) {
    return toErrorResponse(error, 'Failed to rescan session review item');
  }
});
