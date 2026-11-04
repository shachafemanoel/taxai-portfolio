import { z } from 'genkit';
import { ai, GEMINI_FLASH } from '../genkit';
import { ExtractedInvoiceSchema } from '../schemas/extracted-invoice';
import { normalizeIsraeliVatLine } from '@/lib/vat/normalize-vat-amounts';
import { applyIsraeliFinancialExtraction } from '@/lib/vat/israeli-financial-lines';
import { INVOICE_EXTRACTION_SYSTEM_PROMPT } from '../prompts/system-prompts';

const DocumentExtractionInputSchema = z.object({
  text: z.string(),
  userName: z.string().optional(),
  /** Email subject line — improves classification when processing Gmail attachments */
  emailSubject: z.string().optional(),
  /** Sender email/name — used as additional context for income/expense classification */
  senderContext: z.string().optional(),
  documents: z.array(z.object({
    base64Data: z.string(),
    mimeType: z.string(),
    filename: z.string().optional(),
  })).optional(),
  // Backward compatibility fields
  base64Image: z.string().optional(),
  imageMimeType: z.string().optional(),
  pdfDataUrl: z.string().optional(),
  pdfFilename: z.string().optional(),
});

export type DocumentExtractionInput = z.infer<typeof DocumentExtractionInputSchema>;

/**
 * File-backed extraction via Gemini 2.5 Flash.
 * Replaces the legacy external API extraction with native Genkit multimodal flows.
 */
export const documentInvoiceExtractionFlow = ai.defineFlow(
  {
    name: 'documentInvoiceExtraction',
    inputSchema: DocumentExtractionInputSchema,
    outputSchema: ExtractedInvoiceSchema,
  },
  async (input) => {
    const promptText = [
      input.text.trim() ? `Extracted text for context:\n---\n${input.text}\n---\n` : '',
      input.userName?.trim()
        ? `Owner of the business: ${input.userName}. Use this to determine if the document is an income (issued by ${input.userName}) or an expense (issued to ${input.userName}).\n`
        : '',
      input.emailSubject?.trim()
        ? `Email subject line (high-confidence context for transaction type and description): "${input.emailSubject.trim()}"\n`
        : '',
      input.senderContext?.trim()
        ? `Email sender (use to identify the supplier/issuer): ${input.senderContext.trim()}\n`
        : '',
      'Extract receipt/invoice data from the attached document(s). Treat multiple documents as a single transaction.',
    ].filter(Boolean).join('\n');

    const prompt: any[] = [
      { text: INVOICE_EXTRACTION_SYSTEM_PROMPT },
      { text: promptText },
    ];

    if (input.documents && input.documents.length > 0) {
      for (const doc of input.documents) {
        prompt.push({
          media: {
            contentType: doc.mimeType,
            url: `data:${doc.mimeType};base64,${doc.base64Data}`,
          },
        });
      }
    } else {
      // Fallback for backward compatibility
      if (input.base64Image) {
        prompt.push({
          media: {
            contentType: input.imageMimeType || 'image/jpeg',
            url: `data:${input.imageMimeType || 'image/jpeg'};base64,${input.base64Image}`,
          },
        });
      } else if (input.pdfDataUrl) {
        prompt.push({
          media: {
            contentType: 'application/pdf',
            url: input.pdfDataUrl,
          },
        });
      }
    }

    const { output } = await ai.generate({
      model: GEMINI_FLASH,
      prompt,
      output: {
        schema: ExtractedInvoiceSchema,
      },
    });

    if (!output) {
      throw new Error('Failed to extract structured data from document');
    }

    const normalized = await ai.run('normalize-output', async () => {
      const cur = output.currency || 'ILS';
      const v = normalizeIsraeliVatLine({
        amount: output.amount,
        vat: output.vat,
        totalAmount: output.totalAmount,
        currency: cur,
      });
      const normalizedOutput = {
        ...output,
        amount: v.amount,
        vat: v.vat,
        totalAmount: v.totalAmount,
        currency: cur,
        date: output.date || new Date().toISOString().slice(0, 10),
        senderName: output.senderName || '',
      };
      return applyIsraeliFinancialExtraction(normalizedOutput, input.text || '', {
        currency: cur,
        sourceRole: 'primary_invoice',
      }).data;
    });

    return normalized;
  },
);
