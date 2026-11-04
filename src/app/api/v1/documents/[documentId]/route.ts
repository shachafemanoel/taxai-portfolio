import {
  GET as getDocument,
  PATCH as patchDocument,
} from '@/app/api/documents/[id]/route';

type RouteContext = { params: Promise<{ documentId: string }> };

function legacyContext(routeContext: RouteContext) {
  return routeContext.params.then(({ documentId }) => ({ id: documentId }));
}

export function GET(req: Request, routeContext: RouteContext) {
  return getDocument(req, { params: legacyContext(routeContext) });
}

export function PATCH(req: Request, routeContext: RouteContext) {
  return patchDocument(req, { params: legacyContext(routeContext) });
}
