import { NextResponse } from 'next/server';
import { withTaxContext } from '@/lib/gateway/tax-context';
import { toErrorResponse } from '@/lib/api/route-errors';
import { getDashboardSummary } from '@/lib/services/reporting-service';

export const GET = withTaxContext(async (context) => {
  try {
    const summary = await getDashboardSummary(context.userId);
    return NextResponse.json(summary);
  } catch (error) {
    return toErrorResponse(error, 'Failed to load dashboard summary');
  }
});
