/**
 * EmailTriageAgent adapter
 *
 * Wraps the emailTriageFlow Genkit flow and provides a simple interface
 * for the Gmail scan/import pipeline to use.
 *
 * Responsibilities:
 * - Batch email metadata into chunks (default 20 per LLM call)
 * - Run triage and merge results back into ScannedMessage objects
 * - Fall back gracefully if the AI call fails
 */

import { emailTriageFlow, type EmailTriageItem, type EmailTriageResult } from '@/lib/ai/workflows/email-triage.flow';

export type { EmailTriageResult };

const TRIAGE_BATCH_SIZE = 20;

export interface TriageContext {
  userName?: string;
  userNameHebrew?: string;
}

/**
 * Run triage on a list of email metadata objects.
 * Returns a map from messageId → EmailTriageResult.
 *
 * Never throws — on any error returns a safe fallback result for all items.
 */
export async function triageEmailBatch(
  emails: EmailTriageItem[],
  ctx: TriageContext = {},
): Promise<Map<string, EmailTriageResult>> {
  const resultMap = new Map<string, EmailTriageResult>();

  if (emails.length === 0) return resultMap;

  // Chunk into batches to stay within token limits
  const batches: EmailTriageItem[][] = [];
  for (let i = 0; i < emails.length; i += TRIAGE_BATCH_SIZE) {
    batches.push(emails.slice(i, i + TRIAGE_BATCH_SIZE));
  }

  await Promise.allSettled(
    batches.map(async (batch) => {
      try {
        const { results } = await emailTriageFlow({
          emails: batch,
          userName: ctx.userName,
          userNameHebrew: ctx.userNameHebrew,
        });
        for (const r of results) {
          resultMap.set(r.messageId, r);
        }
      } catch (err) {
        console.warn('[EmailTriageAgent] batch triage failed, using fallback:', err);
        for (const e of batch) {
          resultMap.set(e.messageId, {
            messageId: e.messageId,
            isRelevant: true,
            intent: 'expense',
            confidence: 0.3,
            suggestedCategory: null,
            reason: 'Triage failed — defaulting to relevant/expense',
          });
        }
      }
    }),
  );

  return resultMap;
}

/**
 * Build an EmailTriageItem from raw Gmail message metadata.
 */
export function buildTriageItem(
  messageId: string,
  subject: string,
  senderEmail: string,
  senderName: string,
  attachmentFilenames: string[],
  snippet?: string,
): EmailTriageItem {
  return {
    messageId,
    subject,
    senderEmail,
    senderName,
    snippet,
    attachmentFilenames,
    hasAttachments: attachmentFilenames.length > 0,
  };
}

/**
 * Convert triage intent to a preliminary type for the ScannedMessage UI.
 * tax_archive and ignore still surface as 'unknown' so the user can override.
 */
export function triageIntentToPreliminaryType(
  intent: EmailTriageResult['intent'],
): 'income' | 'expense' | 'unknown' {
  if (intent === 'income') return 'income';
  if (intent === 'expense') return 'expense';
  return 'unknown';
}
