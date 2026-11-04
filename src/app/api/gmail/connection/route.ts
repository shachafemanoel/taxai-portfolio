import { NextRequest, NextResponse } from 'next/server';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import { getGoogleConnectionMetadata } from '@/lib/google/workspace';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUserOrNull(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized', ok: false, status: 'error' }, { status: 401 });
    }

    const metadata = await getGoogleConnectionMetadata(user.id);
    return NextResponse.json(metadata);
  } catch (err) {
    console.error('[GET /api/gmail/connection] Error:', err);
    return NextResponse.json(
      { error: 'Internal Server Error', ok: false, status: 'error' },
      { status: 500 },
    );
  }
}
