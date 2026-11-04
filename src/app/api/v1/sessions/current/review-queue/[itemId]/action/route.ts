import { POST as postSessionReviewAction } from '@/app/api/sessions/[id]/review-queue/[itemId]/action/route';
import { resolveContext } from '@/lib/gateway/tax-context';
import { ensureOpenTaxSessionForContext } from '@/lib/session/tax-session-service';

type RouteContext = { params: Promise<{ itemId: string }> };

export async function POST(req: Request, routeContext: RouteContext) {
  const context = await resolveContext(req);
  const session = await ensureOpenTaxSessionForContext(context);
  const { itemId } = await routeContext.params;
  const url = new URL(req.url);
  url.pathname = `/api/sessions/${session.id}/review-queue/${encodeURIComponent(itemId)}/action`;

  const body = await req.text();
  const forwarded = new Request(url, {
    method: 'POST',
    headers: req.headers,
    body,
  });

  return postSessionReviewAction(forwarded);
}
