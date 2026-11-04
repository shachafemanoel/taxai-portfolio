/**
 * POST /api/gmail/import-stream
 *
 * Streams Gmail import progress via Server-Sent Events.
 * Processes up to 5 attachments in parallel per batch.
 *
 * Body: same as /api/gmail/import
 * Response: text/event-stream with progress events
 */

import { getSessionUserOrNull } from '@/lib/server/user-session';
import { gmailUnauthorizedJsonResponse, isGmailUnauthorizedError } from '@/lib/gmail/access-token';
import { importInvoicesFromGmail } from '@/lib/gmail/import';
import type { SenderConfig } from '@/lib/gmail/import';
import type { EmailTriageResult } from '@/lib/gmail/triage-agent';
import { applyCorrectionToSenderProfile, getLearnedDefaults } from '@/lib/ai/sender-correction-learning';

export async function POST(req: Request) {
  const user = await getSessionUserOrNull(req);
  if (!user?.id || !user.accessToken) {
    return gmailUnauthorizedJsonResponse();
  }

  const body = await req.json();
  const { startDate, endDate, senders, selectedMessageIds, triageResults } = body;

  let triageHints: Map<string, EmailTriageResult> | undefined;
  if (Array.isArray(triageResults) && triageResults.length > 0) {
    triageHints = new Map(
      (triageResults as EmailTriageResult[]).map((r) => [r.messageId, r]),
    );
  }

  const encoder = new TextEncoder();
  let eventId = 0;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        eventId++;
        controller.enqueue(encoder.encode(`id: ${eventId}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      try {
        send('start', { message: 'Starting Gmail import', timestamp: new Date().toISOString() });

        const results = await importInvoicesFromGmail(
          user.accessToken!,
          user.id,
          new Date(startDate),
          new Date(endDate),
          senders as SenderConfig[] | undefined,
          selectedMessageIds as string[] | undefined,
          triageHints,
        );

        // Stream individual results
        const importResults = Array.isArray(results) ? results : (results as Record<string, unknown>).results as unknown[] || [results];
        let processed = 0;

        for (const result of importResults) {
          processed++;
          send('progress', {
            current: processed,
            total: importResults.length,
            result,
          });
        }

        send('complete', {
          total: importResults.length,
          timestamp: new Date().toISOString(),
        });
      } catch (error) {
        if (isGmailUnauthorizedError(error)) {
          send('error', { code: 'GMAIL_UNAUTHORIZED', message: 'Gmail access token expired' });
        } else {
          send('error', {
            code: 'IMPORT_FAILED',
            message: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  });
}
