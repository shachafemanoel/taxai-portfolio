import { NextResponse } from 'next/server';
import { isAuthorizedCronRequest } from '@/lib/api/cron-auth';
import { processReviewQueueAutoResolve } from '@/lib/review-queue/worker';

// This function can run for a longer period of time (e.g., maximum duration allowed by your hosting)
export const maxDuration = 300;

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret) {
    return NextResponse.json({ success: false, error: 'CRON_SECRET is not configured' }, { status: 503 });
  }
  if (!isAuthorizedCronRequest(request, cronSecret)) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const result = await processReviewQueueAutoResolve();
  
  if (!result.success) {
    return NextResponse.json(result, { status: 500 });
  }
  
  return NextResponse.json(result);
}
