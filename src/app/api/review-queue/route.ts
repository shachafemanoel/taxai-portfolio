import { NextResponse } from 'next/server';
import { listReviewQueue } from '@/lib/product/state';
import { withTaxContext } from '@/lib/gateway/tax-context';
import { toErrorResponse } from '@/lib/api/route-errors';

export const GET = withTaxContext(async (taxContext) => {
  try {
    const items = await listReviewQueue(taxContext.userId);
    return NextResponse.json({ items });
  } catch (error) {
    return toErrorResponse(error, 'Failed to load review queue');
  }
});
