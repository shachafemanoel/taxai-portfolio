import { z } from 'genkit';
import { ai, GEMINI_FLASH } from '../genkit';

// ---------------------------------------------------------------------------
// Input / Output schemas
// ---------------------------------------------------------------------------

export const EmailTriageItemSchema = z.object({
  messageId: z.string(),
  subject: z.string(),
  senderEmail: z.string(),
  senderName: z.string(),
  snippet: z.string().optional(),
  attachmentFilenames: z.array(z.string()),
  hasAttachments: z.boolean(),
});

export type EmailTriageItem = z.infer<typeof EmailTriageItemSchema>;

export const EmailTriageResultSchema = z.object({
  messageId: z.string(),
  isRelevant: z.boolean().describe('Is this a business document (invoice, receipt, expense, tax doc)?'),
  intent: z
    .enum(['income', 'expense', 'tax_archive', 'ignore'])
    .describe('Business intent of the email'),
  confidence: z.number().min(0).max(1).describe('Confidence score 0–1'),
  suggestedCategory: z.string().nullable().describe('Business category in Hebrew if applicable'),
  reason: z.string().describe('Short explanation of the triage decision'),
});

export type EmailTriageResult = z.infer<typeof EmailTriageResultSchema>;

const EmailTriageBatchInputSchema = z.object({
  emails: z.array(EmailTriageItemSchema),
  /** Business owner name for context (helps with income detection) */
  userName: z.string().optional(),
  /** Owner's Hebrew name */
  userNameHebrew: z.string().optional(),
});

export type EmailTriageBatchInput = z.infer<typeof EmailTriageBatchInputSchema>;

const EmailTriageBatchOutputSchema = z.object({
  results: z.array(EmailTriageResultSchema),
});

// ---------------------------------------------------------------------------
// System prompt
// ---------------------------------------------------------------------------

const TRIAGE_SYSTEM_PROMPT = `You are an expert email triage agent for an Israeli freelance/small-business accounting system.
Your task: classify each email as a relevant business document or not.

Rules:
- "income" = invoice or receipt that the business ISSUED or RECEIVED as payment (e.g. חשבונית שהנפיקו ללקוח, קבלה על תשלום שהתקבל)
- "expense" = invoice/receipt the business RECEIVED as a buyer (e.g. חשבונית מספק, קבלה מחנות)
- "tax_archive" = VAT reports, withholding certificates, annual tax summaries, דוחות מע"מ
- "ignore" = marketing emails, newsletters, shipping updates, meeting invites, anything without financial value

Key signals for relevance:
1. Attachment names: .pdf / image files with words like invoice, receipt, חשבונית, קבלה
2. Subject keywords: חשבונית, קבלה, אסמכתא, תשלום, invoice, receipt, billing, order confirmation
3. Known expense senders: SaaS subscriptions, cloud providers, utilities, restaurants
4. Known income signals: "תשלום התקבל", "payment received", client name in subject

Output MUST be a JSON array of results with one entry per input email, in the same order.
Each result must have: messageId, isRelevant, intent, confidence (0.0–1.0), suggestedCategory (Hebrew string or null), reason (1 sentence).

For suggestedCategory use Hebrew values from this list when applicable:
תוכנה ושירותי ענן, שיווק ופרסום, ציוד משרדי, תחבורה ורכב, מזון וכיבוד, מסעדות, מלונות ונסיעות, חשמל וטלפון, חשבונאות וייעוץ, שכר דירה, שירותים מקצועיים, ביטוח, בנק ועמלות, דוחות ומסמכי מס`;

// ---------------------------------------------------------------------------
// Genkit flow
// ---------------------------------------------------------------------------

export const emailTriageFlow = ai.defineFlow(
  {
    name: 'emailTriage',
    inputSchema: EmailTriageBatchInputSchema,
    outputSchema: EmailTriageBatchOutputSchema,
  },
  async (input) => {
    const ownerContext = [input.userName, input.userNameHebrew]
      .filter(Boolean)
      .join(' / ');

    const emailsJson = input.emails.map((e) => ({
      messageId: e.messageId,
      subject: e.subject,
      senderEmail: e.senderEmail,
      senderName: e.senderName,
      snippet: e.snippet?.slice(0, 200) ?? '',
      attachments: e.attachmentFilenames.join(', '),
      hasAttachments: e.hasAttachments,
    }));

    const userPrompt = [
      ownerContext
        ? `Business owner: ${ownerContext}. Emails ISSUED by or paid TO this person are income.`
        : '',
      `Classify the following ${input.emails.length} emails:`,
      '```json',
      JSON.stringify(emailsJson, null, 2),
      '```',
      'Return a JSON object: { "results": [ ...one per email in the same order... ] }',
    ]
      .filter(Boolean)
      .join('\n');

    const { output } = await ai.generate({
      model: GEMINI_FLASH,
      prompt: [{ text: TRIAGE_SYSTEM_PROMPT }, { text: userPrompt }],
      output: { schema: EmailTriageBatchOutputSchema },
    });

    if (!output) {
      // Fallback: mark all as relevant/expense so nothing is dropped silently
      return {
        results: input.emails.map((e) => ({
          messageId: e.messageId,
          isRelevant: true,
          intent: 'expense' as const,
          confidence: 0.3,
          suggestedCategory: null,
          reason: 'Triage unavailable — defaulting to relevant/expense',
        })),
      };
    }

    // Ensure every input email has a result (guard against partial model output)
    const resultMap = new Map(output.results.map((r) => [r.messageId, r]));
    const results = input.emails.map(
      (e) =>
        resultMap.get(e.messageId) ?? {
          messageId: e.messageId,
          isRelevant: true,
          intent: 'expense' as const,
          confidence: 0.3,
          suggestedCategory: null,
          reason: 'Missing from model output — defaulting to relevant/expense',
        },
    );

    return { results };
  },
);
