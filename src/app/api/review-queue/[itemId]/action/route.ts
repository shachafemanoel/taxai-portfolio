import { getSessionUserOrNull } from '@/lib/server/user-session';
import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { performReviewAction } from '@/lib/review-queue/review-actions';

type Context = { params: Promise<{ itemId: string }> };

export async function POST(req: Request, context: Context) {
  try {
    const user = await getSessionUserOrNull(req);
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { itemId } = await context.params;
    const body = await req.json();
    const response = await performReviewAction({ userId: user.id, itemId, body });

    // Invalidate Next.js route cache after any mutation so page refreshes get fresh data
    if (response.ok) {
      revalidatePath('/dashboard');
      revalidatePath('/expenses');
      revalidatePath('/vat');
    }

    return response;
  } catch (error) {
    console.error('POST /api/review-queue/[itemId]/action error:', error);
    return NextResponse.json({ error: 'Failed to process review action' }, { status: 500 });
  }
}
