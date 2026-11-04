import { NextResponse } from 'next/server';
import { after } from 'next/server';
import { importMessagesToProcessingFeed, scanGmailMessages } from '@/lib/gmail/import';
import type { SenderConfig } from '@/lib/gmail/import';
import { gmailUnauthorizedJsonResponse, isGmailUnauthorizedError } from '@/lib/gmail/access-token';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import { withMobileCompat } from '@/lib/services/mobile-response-adapter';
import { logInternalError, toClientErrorPayload } from '@/lib/services/error-service';
import { ensureOpenTaxSessionForContext } from '@/lib/session/tax-session-service';

function readGmailScanBody(body: Record<string, unknown>) {
  return {
    startDate: body.startDate ?? body.start_date,
    endDate: body.endDate ?? body.end_date,
    senders: body.senders,
    importNow: body.importNow ?? body.import_now,
    selectedMessageIds: body.selectedMessageIds ?? body.selected_message_ids ?? body.message_ids,
  };
}

export async function POST(req: Request) {
  try {
    const user = await getSessionUserOrNull(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!user.accessToken) {
      return user.authError ? gmailUnauthorizedJsonResponse() : NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { startDate, endDate, senders, importNow, selectedMessageIds } = readGmailScanBody(await req.json());

    if (importNow) {
      const scan = await scanGmailMessages(
        user.accessToken,
        user.id,
        new Date(String(startDate)),
        new Date(String(endDate)),
        senders as SenderConfig[] | undefined,
      );
      const selectedIds = Array.isArray(selectedMessageIds) && selectedMessageIds.length > 0
        ? new Set(selectedMessageIds.map(String))
        : null;
      const messageIds = scan.messages
        .filter((message) => selectedIds ? selectedIds.has(message.messageId) : message.triageResult?.isRelevant !== false)
        .map((message) => message.messageId);

      const taxSession = await ensureOpenTaxSessionForContext({
        userId: user.id,
        business: { businessId: user.id, country: 'IL' },
      });

      const triageHints = new Map(
        scan.messages.flatMap((message) =>
          message.triageResult ? [[message.messageId, message.triageResult] as const] : [],
        ),
      );

      const result = await importMessagesToProcessingFeed({
        userId: user.id,
        taxSessionId: taxSession.id,
        selectedMessageIds: messageIds,
        triageHints,
        accessToken: user.accessToken,
        scheduleBackground: (fn) => after(fn),
        context: {
          userId: user.id,
          userName: user.name,
          accessToken: user.accessToken,
        },
      });

      return NextResponse.json(
        withMobileCompat(
          {
            summary: {
              scanned: scan.messages.length,
              processed: result.processed,
              review: 0,
              failed: result.errors,
              alreadyImported: scan.alreadyImported,
            },
            scanJobIds: result.scanJobIds,
            taxSessionId: taxSession.id,
          },
          {
            ok: true,
            status: result.status,
            warnings: result.warnings?.length ? result.warnings : undefined,
          },
        ),
      );
    }

    const { messages, alreadyImported } = await scanGmailMessages(
      user.accessToken,
      user.id,
      new Date(String(startDate)),
      new Date(String(endDate)),
      senders as SenderConfig[] | undefined,
    );

    const aiIgnored = messages.filter(
      (m) => m.triageResult && !m.triageResult.isRelevant,
    ).length;

    return NextResponse.json(withMobileCompat({ messages, alreadyImported, aiIgnored }, { ok: true, status: 'ok' }));
  } catch (error) {
    logInternalError('POST /api/gmail/scan', error);
    if (isGmailUnauthorizedError(error)) return gmailUnauthorizedJsonResponse();
    const clientError = toClientErrorPayload(error, 'Scan failed');
    return NextResponse.json(
      withMobileCompat(
        { error: clientError.message },
        { ok: false, status: 'error', retryable: clientError.retryable ?? true },
      ),
      { status: clientError.status },
    );
  }
}
