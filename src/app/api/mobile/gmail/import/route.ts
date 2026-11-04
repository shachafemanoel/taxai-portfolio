import { after } from 'next/server';
import { z } from 'zod';
import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { importMessagesToProcessingFeed, scanGmailMessages } from '@/lib/gmail/import';
import type { SenderConfig } from '@/lib/gmail/import';
import { isGmailUnauthorizedError } from '@/lib/gmail/access-token';
import { ensureOpenTaxSessionForContext } from '@/lib/session/tax-session-service';
import { logInternalError, toClientErrorPayload } from '@/lib/services/error-service';
import { getMobileRequestId, hashUserId, logMobileApiEvent } from '@/lib/mobile/mobile-api-logger';

const mobileGmailImportSchema = z.object({
  start_date: z.string().optional(),
  end_date: z.string().optional(),
  selected_message_ids: z.array(z.string()).optional(),
  senders: z.array(z.unknown()).optional(),
});

function parseDateOrDefault(value: string | undefined, fallback: Date) {
  if (!value) return fallback;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

export const POST = withMobileApiAuth(async (req, user) => {
  const requestId = getMobileRequestId(req);
  try {
    if (!user.accessToken) {
      logMobileApiEvent('warn', 'gmail_import_missing_access_token', {
        requestId,
        user: hashUserId(user.id),
      });
      return errorResponse(
        'GMAIL_UNAUTHORIZED',
        user.authError || 'Gmail access token is missing or expired',
        undefined,
        401,
      );
    }

    const body = mobileGmailImportSchema.parse(await req.json());
    const now = new Date();
    const startDate = parseDateOrDefault(
      body.start_date,
      new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000),
    );
    const endDate = parseDateOrDefault(body.end_date, now);

    const taxSession = await ensureOpenTaxSessionForContext({
      userId: user.id,
      business: { businessId: user.id, country: 'IL' },
    });

    const selectedIds = body.selected_message_ids?.length
      ? body.selected_message_ids
      : undefined;

    let messageIds = selectedIds;
    let scanned = selectedIds?.length ?? 0;
    let alreadyImported = 0;

    if (!messageIds) {
      const scan = await scanGmailMessages(
        user.accessToken,
        user.id,
        startDate,
        endDate,
        body.senders as SenderConfig[] | undefined,
      );
      scanned = scan.messages.length;
      alreadyImported = scan.alreadyImported;
      messageIds = scan.messages
        .filter((message) => message.triageResult?.isRelevant !== false)
        .map((message) => message.messageId);
    }

    if (!messageIds.length) {
      logMobileApiEvent('info', 'gmail_import_no_messages', {
        requestId,
        user: hashUserId(user.id),
        taxSessionId: taxSession.id,
        scanned,
        alreadyImported,
      });
      return successResponse({
        status: 'ok',
        taxSessionId: taxSession.id,
        scanJobIds: [],
        summary: {
          scanned,
          queued: 0,
          processedMessages: 0,
          failed: 0,
          alreadyImported,
        },
        warnings: [],
      });
    }

    const result = await importMessagesToProcessingFeed({
      userId: user.id,
      taxSessionId: taxSession.id,
      selectedMessageIds: messageIds,
      accessToken: user.accessToken,
      scheduleBackground: (fn) => after(fn),
      context: {
        userId: user.id,
        userName: user.name,
        accessToken: user.accessToken,
      },
    });
    logMobileApiEvent('info', 'gmail_import_queued', {
      requestId,
      user: hashUserId(user.id),
      taxSessionId: taxSession.id,
      scanned,
      queued: result.scanJobIds.length,
      processedMessages: result.processed,
      failed: result.errors,
      alreadyImported,
    });

    return successResponse({
      status: result.status,
      taxSessionId: taxSession.id,
      scanJobIds: result.scanJobIds,
      summary: {
        scanned,
        queued: result.scanJobIds.length,
        processedMessages: result.processed,
        failed: result.errors,
        alreadyImported,
      },
      warnings: result.warnings ?? [],
      retryable: result.retryable ?? true,
    });
  } catch (error) {
    logInternalError('POST /api/mobile/gmail/import', error);
    logMobileApiEvent('error', 'gmail_import_failed', {
      requestId,
      user: hashUserId(user.id),
      error: error instanceof Error ? error.message : String(error),
    });
    if (isGmailUnauthorizedError(error)) {
      return errorResponse('GMAIL_UNAUTHORIZED', 'Gmail access token expired', undefined, 401);
    }
    const clientError = toClientErrorPayload(error, 'Gmail import failed');
    return errorResponse(
      clientError.status === 400 ? 'VALIDATION_FAILED' : 'INTERNAL_ERROR',
      clientError.message,
      undefined,
      clientError.status,
    );
  }
});
