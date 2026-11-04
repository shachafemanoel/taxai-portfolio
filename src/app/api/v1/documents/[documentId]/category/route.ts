import { PATCH as patchDocumentCategory } from '@/app/api/documents/[id]/category/route';

type RouteContext = { params: Promise<{ documentId: string }> };

export function PATCH(req: Request, routeContext: RouteContext) {
  return patchDocumentCategory(req, {
    params: routeContext.params.then(({ documentId }) => ({ id: documentId })),
  });
}
