import { NextRequest, NextResponse } from 'next/server';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import { performReviewAiFix } from '@/lib/review-queue/review-ai-fix';

type Context = { params: Promise<{ itemId: string }> };

export async function POST(req: NextRequest, context: Context) {
  try {
    const user = await getSessionUserOrNull(req);
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { itemId } = await context.params;
    return performReviewAiFix({
      userId: user.id,
      accessToken: user.accessToken,
      itemId,
    });
  } catch (error) {
    console.error('POST /api/review-queue/[itemId]/ai-fix error:', error);
    return NextResponse.json({ error: 'Failed to process AI extraction' }, { status: 500 });
  }
}
