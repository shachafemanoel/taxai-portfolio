/**
 * SSE Stream for scan job pipeline progress
 * GET /api/upload/[scanJobId]/stream
 *
 * Emits real-time DocumentPipelineStatus events as the document is processed.
 * Client connects with EventSource; stream closes when terminal status is reached.
 */

import { getSessionUserOrNull } from '@/lib/server/user-session';
import { createUploadScanOrchestrator } from '@/lib/invoice-processing/scan-orchestrator';
import type { DocumentPipelineStatus } from '@/lib/invoice-processing/types';

const STAGE_LABELS: Record<DocumentPipelineStatus, { labelHe: string; progress: number }> = {
  RECEIVED:                  { labelHe: 'מסמך התקבל',                   progress: 5  },
  DRIVE_PENDING:             { labelHe: 'שומר בענן...',                  progress: 15 },
  STORED:                    { labelHe: 'נשמר בענן',                     progress: 20 },
  TEXT_EXTRACTION:           { labelHe: 'ממיר לטקסט (OCR)...',           progress: 28 },
  EXTRACTION_PENDING:        { labelHe: 'ממתין לניתוח AI...',            progress: 35 },
  EXTRACTION_PRIMARY_SUCCESS:{ labelHe: 'ניתוח ראשוני הצליח',            progress: 60 },
  EXTRACTION_PRIMARY_FAILED: { labelHe: 'מנסה שוב עם מודל חלופי...',     progress: 55 },
  SUMMARIZING:               { labelHe: 'מסכם לצרכי מס...',              progress: 72 },
  SEMANTIC_VERIFY:           { labelHe: 'מאמת שדות מס בטקסט...',         progress: 65 },
  OPENAI_FALLBACK_PENDING:   { labelHe: 'בדיקה נוספת עם GPT-4...',       progress: 65 },
  OPENAI_VERIFIED:           { labelHe: 'אומת בהצלחה על ידי GPT',        progress: 75 },
  ACCOUNTING_PENDING:        { labelHe: 'שומר ברשומות החשבונאיות...',    progress: 85 },
  COMPLETED:                 { labelHe: 'הושלם בהצלחה',                  progress: 100},
  NEEDS_MANUAL_REVIEW:       { labelHe: 'נשלח לבדיקה ידנית',             progress: 100},
  FAILED_RETRYABLE:          { labelHe: 'שגיאה זמנית, מנסה שוב...',      progress: 50 },
  FAILED_FINAL:              { labelHe: 'העיבוד נכשל',                   progress: 100},
};

const TERMINAL_STATUSES: DocumentPipelineStatus[] = [
  'COMPLETED', 'NEEDS_MANUAL_REVIEW', 'FAILED_FINAL',
];

const POLL_INTERVAL_MS = 1500;
const MAX_DURATION_MS  = 5 * 60 * 1000; // 5 minutes

export async function GET(
  req: Request,
  context: { params: Promise<{ scanJobId: string }> },
) {
  const user = await getSessionUserOrNull(req);
  if (!user?.id) {
    return new Response('Unauthorized', { status: 401 });
  }

  const { scanJobId } = await context.params;
  const orchestrator = createUploadScanOrchestrator();
  const startTime = Date.now();

  const stream = new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder();

      function emit(event: string, data: Record<string, unknown>) {
        const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
        try { controller.enqueue(enc.encode(payload)); } catch { /* closed */ }
      }

      emit('connected', { scanJobId, message: 'מחובר לזרם עדכונים' });

      let lastStatus: string | null = null;

      while (Date.now() - startTime < MAX_DURATION_MS) {
        try {
          const result = await orchestrator.getStatus(
            { userId: user.id, userName: user.name, accessToken: user.accessToken },
            scanJobId,
          ) as Record<string, unknown>;

          const pipelineMeta = result.pipelineMeta as Record<string, unknown> | undefined;
          const docStatus = (pipelineMeta?.documentStatus ?? null) as DocumentPipelineStatus | null;
          const jobStatus = result.status as string | undefined;

          if (docStatus && docStatus !== lastStatus) {
            lastStatus = docStatus;
            const info = STAGE_LABELS[docStatus] ?? { labelHe: docStatus, progress: 50 };
            emit('stage', {
              stage: docStatus,
              labelHe: info.labelHe,
              progress: info.progress,
              jobStatus,
            });

            if (TERMINAL_STATUSES.includes(docStatus)) {
              emit('done', { stage: docStatus, jobStatus, result });
              break;
            }
          } else if (
            jobStatus &&
            ['processed', 'needs_review', 'approved', 'failed', 'rejected'].includes(jobStatus) &&
            lastStatus !== jobStatus
          ) {
            // Fallback: if pipelineMeta not set but job status is terminal
            lastStatus = jobStatus;
            emit('done', { stage: jobStatus, jobStatus, result });
            break;
          }
        } catch (err) {
          emit('error', { message: err instanceof Error ? err.message : 'שגיאת בדיקת סטטוס' });
        }

        await new Promise(r => setTimeout(r, POLL_INTERVAL_MS));
      }

      // Timeout
      if (Date.now() - startTime >= MAX_DURATION_MS) {
        emit('timeout', { message: 'פג זמן ההמתנה לעיבוד' });
      }

      try { controller.close(); } catch { /* already closed */ }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
