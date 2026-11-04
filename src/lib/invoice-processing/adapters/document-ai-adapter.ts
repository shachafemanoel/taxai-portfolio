import { Buffer } from 'node:buffer';
import { documentInvoiceExtractionFlow } from '@/lib/ai/workflows/document-extraction.flow';
import { OcrProviderError } from '@/lib/invoice-processing/errors';
import type { RawProcessingResult } from '@/lib/invoice-processing/types';

export interface DocumentAiInput {
  buffer: Buffer;
  mimeType: string;
  fileName?: string;
  sourceFileUrl?: string | null;
  checksum?: string;
  ownerNames?: string[];
}

/**
 * Migration from legacy external OCR services to native Genkit multimodal extraction.
 * Preserved class name to avoid large import churn in the platform.
 */
export class DocumentAiAdapter {
  /**
   * Maintained for backward compatibility.
   */
  assertConfigured() {
    return true;
  }

  async process(input: DocumentAiInput): Promise<RawProcessingResult> {
    try {
      const base64 = input.buffer.toString('base64');
      
      const result = await documentInvoiceExtractionFlow({
        text: '',
        base64Image: input.mimeType.startsWith('image/') ? base64 : undefined,
        pdfDataUrl: input.mimeType === 'application/pdf' ? `data:application/pdf;base64,${base64}` : undefined,
        imageMimeType: input.mimeType,
        userName: input.ownerNames?.[0], // Use first owner name if available
        pdfFilename: input.fileName,
      });

      if (!result) {
        throw new Error('Extraction flow returned no result');
      }

      return {
        rawText: `Structured Extraction (Genkit): ${JSON.stringify(result)}`,
        provider: 'genkit_multimodal',
        detectedDocumentType: result.documentType || null,
        extractedFields: result as any,
        tables: [],
        confidence: 1.0,
        sourceFileUrl: input.sourceFileUrl ?? null,
      };
    } catch (error) {
      throw new OcrProviderError(
        error instanceof Error ? error.message : 'Document extraction via Genkit failed',
      );
    }
  }
}

