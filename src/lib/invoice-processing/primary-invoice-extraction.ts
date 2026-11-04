import { Buffer } from 'node:buffer';
import { documentInvoiceExtractionFlow } from '@/lib/ai/workflows/document-extraction.flow';
import { parseInvoicePdf } from '@/lib/gmail/parser';
import { InvoiceDataExtractionClient } from '@/lib/invoice-data-extraction/client';
import { buildInvoiceDataExtractionRawResult } from '@/lib/invoice-data-extraction/mapper';
import { buildInvoiceDataExtractionPrompt } from '@/lib/invoice-data-extraction/prompt';
import { getInvoiceProcessingConfig } from '@/lib/invoice-processing/config';
import { OcrProviderError } from '@/lib/invoice-processing/errors';
import { logInvoiceProcessing } from '@/lib/invoice-processing/logger';
import type { RawProcessingResult } from '@/lib/invoice-processing/types';

export interface ExtractionDocument {
  buffer: Buffer;
  mimeType: string;
  fileName?: string;
}

export interface PrimaryExtractionInput {
  buffer?: Buffer;
  mimeType?: string;
  fileName?: string;
  documents?: ExtractionDocument[];
  sourceFileUrl?: string | null;
  userName?: string;
  ownerTaxId?: string | null;
  ownerNames?: string[];
  signal?: AbortSignal;
}

/**
 * Native Genkit extraction via Gemini 2.5 Flash.
 * Replaces legacy external OCR and polling-based extraction.
 */
export class PrimaryInvoiceExtractionService {
  private flow: typeof documentInvoiceExtractionFlow;

  constructor(
    flow = documentInvoiceExtractionFlow,
    private readonly deps: {
      invoiceDataExtractionClient?: Pick<InvoiceDataExtractionClient, 'extractFiles'>;
      config?: ReturnType<typeof getInvoiceProcessingConfig>;
    } = {},
  ) {
    this.flow = flow;
  }

  /**
   * Maintained for backward compatibility but no-op as Genkit unified the pipeline.
   */
  assertConfigured() {
    // Genkit models are lazily initialized and validated on use.
    return true;
  }

  async extract(input: PrimaryExtractionInput): Promise<RawProcessingResult> {
    try {
      const config = this.deps.config || getInvoiceProcessingConfig();
      const requestedProvider =
        config.invoiceExtractionProvider === 'invoice_data_extraction' ||
        config.ocrProviderStrategy === 'extraction_api'
          ? 'invoice_data_extraction'
          : 'genkit_multimodal';

      if (requestedProvider === 'invoice_data_extraction') {
        if (config.invoiceDataExtractionApiKey) {
          try {
            return await this.extractWithInvoiceDataExtraction(input, config);
          } catch (error) {
            const message = error instanceof Error ? error.message : 'InvoiceDataExtraction failed';
            logInvoiceProcessing('warn', 'invoice_data_extraction_fallback', {
              providerRequested: 'invoice_data_extraction',
              providerUsed: 'genkit_multimodal',
              fallbackReason: 'primary_provider_failed',
              error: message,
            });

            try {
              return await this.extractWithGenkit(input);
            } catch (fallbackError) {
              const fallbackMessage = fallbackError instanceof Error ? fallbackError.message : 'Genkit fallback failed';
              throw new OcrProviderError(
                `InvoiceDataExtraction failed: ${message}; Gemini fallback failed: ${fallbackMessage}`,
              );
            }
          }
        }

        logInvoiceProcessing('warn', 'invoice_data_extraction_fallback', {
          providerRequested: 'invoice_data_extraction',
          providerUsed: 'genkit_multimodal',
          fallbackReason: 'missing_api_key',
        });
      }

      return await this.extractWithGenkit(input);
    } catch (error) {
      throw new OcrProviderError(
        error instanceof Error ? error.message : 'Primary extraction via Genkit failed',
      );
    }
  }

  private async extractWithGenkit(input: PrimaryExtractionInput): Promise<RawProcessingResult> {
    const documentsPayload = [];
    let extractedText = '';

    if (input.documents && input.documents.length > 0) {
      for (const doc of input.documents) {
        if (!extractedText && doc.mimeType === 'application/pdf') {
          try {
            extractedText = await parseInvoicePdf(doc.buffer);
          } catch {
            extractedText = '';
          }
        }
        documentsPayload.push({
          base64Data: doc.buffer.toString('base64'),
          mimeType: doc.mimeType,
          filename: doc.fileName,
        });
      }
    } else if (input.buffer && input.mimeType) {
      if (input.mimeType === 'application/pdf') {
        try {
          extractedText = await parseInvoicePdf(input.buffer);
        } catch {
          extractedText = '';
        }
      }
      documentsPayload.push({
        base64Data: input.buffer.toString('base64'),
        mimeType: input.mimeType,
        filename: input.fileName,
      });
    }

    const result = await this.flow({
      text: extractedText,
      documents: documentsPayload.length > 0 ? documentsPayload : undefined,
      userName: input.userName,
    });

    if (!result) {
      throw new Error('Extraction flow returned no result');
    }

    return {
      rawText: [
        extractedText.trim() ? extractedText.trim() : null,
        `Structured Extraction (Genkit): ${JSON.stringify(result)}`,
      ].filter(Boolean).join('\n\n'),
      provider: 'genkit_multimodal',
      detectedDocumentType: result.documentType || null,
      extractedFields: result as any,
      tables: [],
      confidence: 1.0,
      sourceFileUrl: input.sourceFileUrl ?? null,
    };
  }

  private async extractWithInvoiceDataExtraction(
    input: PrimaryExtractionInput,
    config: ReturnType<typeof getInvoiceProcessingConfig>,
  ): Promise<RawProcessingResult> {
    const files: ExtractionDocument[] = input.documents && input.documents.length > 0
      ? input.documents
      : input.buffer && input.mimeType
        ? [{ buffer: input.buffer, mimeType: input.mimeType, fileName: input.fileName }]
        : [];

    if (!files.length) {
      throw new Error('No files provided for InvoiceDataExtraction');
    }

    const client = this.deps.invoiceDataExtractionClient || new InvoiceDataExtractionClient({
      apiKey: config.invoiceDataExtractionApiKey!,
      baseUrl: config.invoiceDataExtractionApiBaseUrl,
      pollIntervalMs: config.invoiceDataExtractionPollIntervalMs,
    });

    logInvoiceProcessing('info', 'invoice_data_extraction_started', {
      providerRequested: 'invoice_data_extraction',
      providerUsed: 'invoice_data_extraction',
      fileCount: files.length,
    });

    const result = await client.extractFiles(
      files.map((file, index) => ({
        buffer: file.buffer,
        mimeType: file.mimeType,
        fileName: file.fileName || input.fileName || `document-${index + 1}`,
      })),
      buildInvoiceDataExtractionPrompt({
        ownerTaxId: input.ownerTaxId,
        businessNames: input.ownerNames,
        userNames: input.userName ? [input.userName] : [],
      }),
      input.signal,
    );

    return buildInvoiceDataExtractionRawResult({
      output: result.output,
      extractionId: result.extractionId,
      uploadSessionId: result.uploadSessionId,
      sourceFileUrl: input.sourceFileUrl,
    });
  }
}
