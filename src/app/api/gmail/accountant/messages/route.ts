import { NextResponse } from 'next/server';
import { getGmailClient, listMessages, getMessageDetails } from '@/lib/gmail/client';
import { gmailUnauthorizedJsonResponse, isGmailUnauthorizedError } from '@/lib/gmail/access-token';
import { extractInvoiceMetadata } from '@/lib/gmail/parser';
import { loadInvoiceImportContext } from '@/lib/gmail/import';
import { normalizeEmail } from '@/lib/gmail/search-scope';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import { triageEmailBatch, buildTriageItem } from '@/lib/gmail/triage-agent';

const formatDateForGmail = (date: Date) => date.toISOString().split('T')[0].replace(/-/g, '/');

/**
 * POST — list messages from the configured accountant within a date range.
 * The EmailTriageAgent classifies each message so the UI can highlight
 * which ones need action (e.g. contain a document) vs. routine notifications.
 */
export async function POST(req: Request) {
  try {
    const user = await getSessionUserOrNull(req);
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!user.accessToken) {
      return user.authError ? gmailUnauthorizedJsonResponse() : NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { startDate, endDate } = await req.json();
    if (!startDate || !endDate) {
      return NextResponse.json({ error: 'startDate and endDate required' }, { status: 400 });
    }

    const { accountantEmail, userNames } = await loadInvoiceImportContext(user.id);
    const acc = normalizeEmail(accountantEmail);
    if (!acc) {
      return NextResponse.json(
        { error: 'Missing accountant email — configure it in the Automation tab' },
        { status: 400 },
      );
    }

    const start = new Date(startDate);
    const end = new Date(endDate);
    const dateFilter = `after:${formatDateForGmail(start)} before:${formatDateForGmail(end)}`;
    const q = `${dateFilter} in:inbox from:${acc}`;

    const gmail = getGmailClient(user.accessToken);
    let listed: Awaited<ReturnType<typeof listMessages>>;
    try {
      listed = await listMessages(gmail, q, 50);
    } catch (err) {
      if (isGmailUnauthorizedError(err)) return gmailUnauthorizedJsonResponse();
      throw err;
    }

    type MessageRow = {
      id: string;
      threadId: string;
      subject: string;
      senderEmail: string;
      senderName: string;
      date: string;
      snippet: string;
    };

    const rows: MessageRow[] = [];

    for (const m of listed) {
      if (!m.id) continue;
      try {
        const details = await getMessageDetails(gmail, m.id, 'full');
        const meta = extractInvoiceMetadata(details);
        rows.push({
          id: m.id,
          threadId: String(details.threadId || m.id),
          subject: meta.subject || '',
          senderEmail: meta.senderEmail || '',
          senderName: meta.senderName || '',
          date: meta.date ? new Date(meta.date).toISOString() : '',
          snippet: String(details.snippet || '').slice(0, 240),
        });
      } catch {
        /* skip */
      }
    }

    // Run triage so the UI knows which accountant messages need action
    const triageItems = rows.map((r) =>
      buildTriageItem(r.id, r.subject, r.senderEmail, r.senderName, [], r.snippet),
    );
    const triageMap = await triageEmailBatch(triageItems, {
      userName: userNames[0],
      userNameHebrew: userNames[1],
    });

    const messages = rows.map((r) => ({
      ...r,
      triageResult: triageMap.get(r.id) ?? null,
    }));

    return NextResponse.json({ messages, accountantEmail: acc });
  } catch (e) {
    console.error('accountant/messages:', e);
    if (isGmailUnauthorizedError(e)) return gmailUnauthorizedJsonResponse();
    return NextResponse.json({ error: 'Failed to list messages' }, { status: 500 });
  }
}
