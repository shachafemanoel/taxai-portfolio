import { NextResponse } from 'next/server';
import { z } from 'zod';
import { toErrorResponse } from '@/lib/api/route-errors';
import { withTaxContext } from '@/lib/gateway/tax-context';
import {
  assertTaxSessionAccess,
  attachEntityToTaxSession,
  itemBelongsToTaxSession,
} from '@/lib/session/tax-session-service';
import { parseReviewItemId, performReviewAction, type ReviewActionBody } from '@/lib/review-queue/review-actions';

const BodySchema = z.object({
  action: z.string().min(1),
  counterpartyName: z.string().optional().nullable(),
  senderName: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  amount: z.number().optional().nullable(),
  vat: z.number().optional().nullable(),
  totalAmount: z.number().optional().nullable(),
  invoiceNumber: z.string().optional().nullable(),
  taxId: z.string().optional().nullable(),
  senderTaxId: z.string().optional().nullable(),
  supplierTaxId: z.string().optional().nullable(),
  date: z.string().optional().nullable(),
  currency: z.string().optional().nullable(),
  documentType: z.string().optional().nullable(),
  category: z.string().optional().nullable(),
  branch: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  paymentMethod: z.string().optional().nullable(),
  cardLastFour: z.string().optional().nullable(),
  installments: z.number().int().optional().nullable(),
  withholdingTax: z.number().optional().nullable(),
});

function getIds(req: Request) {
  const parts = new URL(req.url).pathname.split('/');
  let itemId = parts[5];
  
  // Recursively decode until no more percent-encoded characters remain, 
  // up to a reasonable limit to prevent infinite loops.
  let decoded = itemId;
  for (let i = 0; i < 3; i++) {
    const next = decodeURIComponent(decoded);
    if (next === decoded) break;
    decoded = next;
  }

  return {
    sessionId: parts[3],
    itemId: decoded,
  };
}

export const POST = withTaxContext(async (context, req) => {
  try {
    const { sessionId, itemId } = getIds(req);
    if (!sessionId || !itemId) {
      return NextResponse.json({ error: 'Session ID and item ID are required' }, { status: 400 });
    }

    await assertTaxSessionAccess({ context, taxSessionId: sessionId });
    const allowed = await itemBelongsToTaxSession(context, sessionId, itemId);
    if (!allowed) {
      return NextResponse.json({ error: 'Item does not belong to this session' }, { status: 403 });
    }

    const body = BodySchema.parse(await req.json().catch(() => ({})));
    const parsed = parseReviewItemId(itemId);
    if (parsed && (parsed.kind === 'invoice' || parsed.kind === 'expense' || parsed.kind === 'scanJob')) {
      await attachEntityToTaxSession({
        entityType: parsed.kind,
        entityId: parsed.entityId,
        taxSessionId: sessionId,
        userId: context.userId,
      }).catch(() => null);
    }

    return performReviewAction({
      userId: context.userId,
      itemId,
      body: body as ReviewActionBody,
    });
  } catch (error) {
    return toErrorResponse(error, 'Failed to process session review action');
  }
});
