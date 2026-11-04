import { NextRequest, NextResponse } from 'next/server';
import { importMessagesToProcessingFeed } from '@/lib/gmail/import';
import { gmailUnauthorizedJsonResponse, isGmailUnauthorizedError } from '@/lib/gmail/access-token';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import type { EmailTriageResult } from '@/lib/gmail/triage-agent';
import { ensureOpenTaxSessionForContext } from '@/lib/session/tax-session-service';
import { after } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUserOrNull(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!user.accessToken) {
      return user.authError ? gmailUnauthorizedJsonResponse() : NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const selectedMessageIds = body.selectedMessageIds ?? body.selected_message_ids ?? body.message_ids;
    const triageResults = body.triageResults ?? body.triage_results;

    if (!Array.isArray(selectedMessageIds) || selectedMessageIds.length === 0) {
      return NextResponse.json({ error: 'No messages selected' }, { status: 400 });
    }

    // Ensure we have a tax session to associate these jobs with
    const taxSession = await ensureOpenTaxSessionForContext({
      userId: user.id,
      business: { businessId: user.id, country: 'IL' }, // Fallback logic as seen in tax-session-service
    });

    // Rebuild the triage hint map
    let triageHints: Map<string, EmailTriageResult> | undefined;
    if (Array.isArray(triageResults) && triageResults.length > 0) {
      triageHints = new Map(
        (triageResults as EmailTriageResult[]).map((r) => [r.messageId, r]),
      );
    }

    // Call the new import flow
    const results = await importMessagesToProcessingFeed({
      userId: user.id,
      taxSessionId: taxSession.id,
      selectedMessageIds,
      triageHints,
      accessToken: user.accessToken,
      scheduleBackground: (fn) => after(fn),
      context: {
        userId: user.id,
        userName: user.name,
      },
    });

    return NextResponse.json({
      ok: results.status !== 'error',
      ...results,
      queued: results.scanJobIds.length,
      taxSessionId: taxSession.id,
    });
  } catch (error) {
    console.error('[gmail-import-feed] Error:', error);
    if (isGmailUnauthorizedError(error)) return gmailUnauthorizedJsonResponse();
    return NextResponse.json({ error: 'Import failed' }, { status: 500 });
  }
}
