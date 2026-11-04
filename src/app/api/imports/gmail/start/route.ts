import { NextResponse } from 'next/server';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import { startGmailImport } from '@/features/gmail-import/gmail-import-service';
import { isGmailUnauthorizedError } from '@/lib/gmail/access-token';

export async function POST(req: Request) {
  try {
    const user = await getSessionUserOrNull(req);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    if (!user.accessToken) {
      return NextResponse.json(
        { success: false, error: 'Gmail not connected', code: 'GMAIL_UNAUTHORIZED' },
        { status: 401 },
      );
    }

    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const fromDate = String(body.from_date ?? body.fromDate ?? '');
    const toDate = String(body.to_date ?? body.toDate ?? '');
    const searchMode = (body.search_mode ?? body.searchMode ?? 'all') as string;

    if (!fromDate || !toDate) {
      return NextResponse.json(
        { success: false, error: 'from_date and to_date are required' },
        { status: 400 },
      );
    }

    const job = await startGmailImport(user.id, user.accessToken, fromDate, toDate, {
      searchMode: searchMode as 'all' | 'invoices' | 'known_senders',
    });

    return NextResponse.json({ success: true, data: job });
  } catch (err) {
    if (isGmailUnauthorizedError(err)) {
      return NextResponse.json(
        { success: false, error: 'Gmail credentials expired', code: 'GMAIL_UNAUTHORIZED' },
        { status: 401 },
      );
    }
    console.error('[POST /api/imports/gmail/start]', err);
    return NextResponse.json({ success: false, error: 'Import failed to start' }, { status: 500 });
  }
}
