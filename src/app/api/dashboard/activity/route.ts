import { NextResponse } from 'next/server';
import { withTaxContext } from '@/lib/gateway/tax-context';
import { toErrorResponse } from '@/lib/api/route-errors';
import { getDashboardActivity } from '@/lib/services/reporting-service';

export const GET = withTaxContext(async (context, req) => {
  try {
    const { searchParams } = new URL(req.url);
    const limit = Number(searchParams.get('limit') || 20);
    const activity = await getDashboardActivity(context.userId, Number.isFinite(limit) ? limit : 20);
    return NextResponse.json(activity);
  } catch (error) {
    return toErrorResponse(error, 'Failed to load dashboard activity');
  }
});
