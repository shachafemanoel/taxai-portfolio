import { NextRequest, NextResponse } from 'next/server';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import { performReviewRescan } from '@/lib/review-queue/review-rescan';

type Context = { params: Promise<{ itemId: string }> };

export async function POST(req: NextRequest, context: Context) {
  try {
    const user = await getSessionUserOrNull(req);
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { itemId } = await context.params;
    const mode = new URL(req.url).searchParams.get('mode') as 'agent' | 'legacy' | null;

    return performReviewRescan({
      userId: user.id,
      userName: user.name,
      accessToken: user.accessToken,
      itemId,
      mode: mode || undefined,
    });
  } catch (error) {
    console.error('POST /api/review-queue/[itemId]/rescan error:', error);
    return NextResponse.json({ error: 'Failed to rescan review item' }, { status: 500 });
  }
}
