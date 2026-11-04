import { NextResponse } from 'next/server';
import { importInvoicesFromGmail } from '@/lib/gmail/import';
import type { SenderConfig } from '@/lib/gmail/import';
import { gmailUnauthorizedJsonResponse, isGmailUnauthorizedError } from '@/lib/gmail/access-token';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import type { EmailTriageResult } from '@/lib/gmail/triage-agent';

export async function POST(req: Request) {
  try {
    const user = await getSessionUserOrNull(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!user.accessToken) {
      return user.authError ? gmailUnauthorizedJsonResponse() : NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { startDate, endDate, senders, selectedMessageIds, triageResults } = await req.json();

    // Rebuild the triage hint map from the optional array the client forwards from the scan phase
    let triageHints: Map<string, EmailTriageResult> | undefined;
    if (Array.isArray(triageResults) && triageResults.length > 0) {
      triageHints = new Map(
        (triageResults as EmailTriageResult[]).map((r) => [r.messageId, r]),
      );
    }

    const results = await importInvoicesFromGmail(
      user.accessToken,
      user.id,
      new Date(startDate),
      new Date(endDate),
      senders as SenderConfig[] | undefined,
      selectedMessageIds as string[] | undefined,
      triageHints,
    );

    return NextResponse.json(results);
  } catch (error) {
    console.error('Import Error:', error);
    if (isGmailUnauthorizedError(error)) return gmailUnauthorizedJsonResponse();
    return NextResponse.json({ error: 'Import failed' }, { status: 500 });
  }
}
