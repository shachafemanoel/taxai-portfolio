import {
  getGeminiApiKey,
  getHuggingFaceApiKey,
  getGoogleDriveFolderId,
  getInvoiceDataExtractionApiBaseUrl,
  getInvoiceDataExtractionApiKey,
  getOpenAiApiKey,
} from '@/lib/env/server-app-hosting-env';
import { z } from 'zod';

const scanConfigSchema = z.object({
  invoiceDataExtractionApiKey: z.string().trim().min(1).optional(),
  invoiceDataExtractionApiBaseUrl: z.string().trim().min(1).default('https://api.invoicedataextraction.com/v1'),
  invoiceDataExtractionPollIntervalMs: z.number().int().positive().default(5000),
  invoiceExtractionProvider: z.enum(['invoice_data_extraction', 'genkit']).default('genkit'),
  ocrProviderStrategy: z.enum(['extraction_api', 'openai', 'gemini', 'gemma', 'hybrid']).default('gemini'),
  /** When primary extraction quality triggers fallback, prefer this provider first. */
  invoiceFallbackProvider: z.enum(['openai', 'gemini', 'gemma']).default('gemma'),
  geminiApiKey: z.string().trim().min(1).optional(),
  huggingFaceApiKey: z.string().trim().min(1).optional(),
  gemmaModelId: z.string().trim().min(1).default('google/gemma-2-2b-it'),
  gemmaMaxNewTokens: z.number().int().positive().default(700),
  gemmaVisualTokenBudget: z.enum(['70', '140', '280', '560', '1120']).default('560'),
  gemmaInferenceBaseUrl: z.string().trim().min(1).default('https://router.huggingface.co/v1'),
  openAiApiKey: z.string().trim().min(1).optional(),
  googleDriveFolderId: z.string().trim().min(1).default('root'),
  maxUploadBytes: z.number().int().positive().default(10 * 1024 * 1024),
});

export interface InvoiceProcessingConfig {
  invoiceDataExtractionApiKey?: string;
  invoiceDataExtractionApiBaseUrl: string;
  invoiceDataExtractionPollIntervalMs: number;
  invoiceExtractionProvider: 'invoice_data_extraction' | 'genkit';
  ocrProviderStrategy: 'extraction_api' | 'openai' | 'gemini' | 'gemma' | 'hybrid';
  invoiceFallbackProvider: 'openai' | 'gemini' | 'gemma';
  geminiApiKey?: string;
  huggingFaceApiKey?: string;
  gemmaModelId: string;
  gemmaMaxNewTokens: number;
  gemmaVisualTokenBudget: 70 | 140 | 280 | 560 | 1120;
  gemmaInferenceBaseUrl: string;
  openAiApiKey?: string;
  googleDriveFolderId: string;
  maxUploadBytes: number;
}

let cachedConfig: InvoiceProcessingConfig | null = null;

export function getInvoiceProcessingConfig(): InvoiceProcessingConfig {
  if (cachedConfig) return cachedConfig;

  const parsed = scanConfigSchema.parse({
    invoiceDataExtractionApiKey: getInvoiceDataExtractionApiKey(),
    invoiceDataExtractionApiBaseUrl: getInvoiceDataExtractionApiBaseUrl(),
    invoiceDataExtractionPollIntervalMs: Number.parseInt(
      process.env.INVOICE_DATA_EXTRACTION_POLL_INTERVAL_MS || '5000',
      10,
    ),
    invoiceExtractionProvider: (() => {
      const raw = process.env.INVOICE_EXTRACTION_PROVIDER?.trim().toLowerCase();
      if (raw === 'invoice_data_extraction') return 'invoice_data_extraction' as const;
      return 'genkit' as const;
    })(),
    ocrProviderStrategy:
      process.env.INVOICE_PROCESSING_OCR_PROVIDER?.trim() || 'gemini',
    invoiceFallbackProvider: (() => {
      const raw = process.env.INVOICE_FALLBACK_PROVIDER?.trim().toLowerCase();
      if (raw === 'gemma') return 'gemma' as const;
      if (raw === 'openai') return 'openai' as const;
      if (raw === 'gemini') return 'gemini' as const;
      const gem = getGeminiApiKey();
      const hf = getHuggingFaceApiKey();
      if (hf) return 'gemma' as const;
      if (gem) return 'gemini' as const;
      return 'openai' as const;
    })(),
    geminiApiKey: getGeminiApiKey(),
    huggingFaceApiKey: getHuggingFaceApiKey(),
    gemmaModelId: process.env.GEMMA_MODEL_ID?.trim() || 'gemma-4-31b-it',
    gemmaMaxNewTokens: Number.parseInt(process.env.GEMMA_MAX_NEW_TOKENS || '700', 10),
    gemmaVisualTokenBudget: process.env.GEMMA_VISUAL_TOKEN_BUDGET?.trim() || '560',
    gemmaInferenceBaseUrl:
      process.env.GEMMA_INFERENCE_BASE_URL?.trim() || 'https://router.huggingface.co/v1',
    openAiApiKey: getOpenAiApiKey(),
    googleDriveFolderId: getGoogleDriveFolderId(),
    maxUploadBytes: 10 * 1024 * 1024,
  });

  cachedConfig = {
    invoiceDataExtractionApiKey: parsed.invoiceDataExtractionApiKey,
    invoiceDataExtractionApiBaseUrl: parsed.invoiceDataExtractionApiBaseUrl,
    invoiceDataExtractionPollIntervalMs: Math.max(parsed.invoiceDataExtractionPollIntervalMs, 5000),
    invoiceExtractionProvider:
      parsed.invoiceExtractionProvider === 'invoice_data_extraction' ||
      parsed.ocrProviderStrategy === 'extraction_api'
        ? 'invoice_data_extraction'
        : 'genkit',
    ocrProviderStrategy: parsed.ocrProviderStrategy,
    invoiceFallbackProvider: parsed.invoiceFallbackProvider,
    geminiApiKey: parsed.geminiApiKey,
    huggingFaceApiKey: parsed.huggingFaceApiKey,
    gemmaModelId: parsed.gemmaModelId,
    gemmaMaxNewTokens: parsed.gemmaMaxNewTokens,
    gemmaVisualTokenBudget: Number(parsed.gemmaVisualTokenBudget) as 70 | 140 | 280 | 560 | 1120,
    gemmaInferenceBaseUrl: parsed.gemmaInferenceBaseUrl,
    openAiApiKey: parsed.openAiApiKey,
    googleDriveFolderId: parsed.googleDriveFolderId,
    maxUploadBytes: parsed.maxUploadBytes,
  };

  return cachedConfig;
}

export function assertInvoiceDataExtractionConfig(): Required<
  Pick<InvoiceProcessingConfig, 'invoiceDataExtractionApiKey' | 'invoiceDataExtractionApiBaseUrl'>
> {
  const config = getInvoiceProcessingConfig();

  if (!config.invoiceDataExtractionApiKey) {
    throw new Error('Invoice Data Extraction API is not fully configured');
  }

  return {
    invoiceDataExtractionApiKey: config.invoiceDataExtractionApiKey,
    invoiceDataExtractionApiBaseUrl: config.invoiceDataExtractionApiBaseUrl,
  };
}
