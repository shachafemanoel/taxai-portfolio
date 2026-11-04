import {
  getGeminiFlashModelId,
  getGeminiProModelId,
  getGemmaModelId,
} from '@/lib/env/server-app-hosting-env';

export type MobileModelManifest = {
  schemaVersion: 1;
  minMobileContractVersion: number;
  generatedAt: string;
  backend: {
    aiProvider: 'genkit-googleai';
    primaryModel: string;
    advancedModel: string;
    capabilities: string[];
  };
  localModels: Array<{
    id: string;
    family: 'gemma';
    runtime: 'mediapipe' | 'litert' | 'coreml';
    purpose: string;
    bundledResourceName: string | null;
    bundledExtension: string | null;
    optionalDownloadUrl: string | null;
  }>;
  fallbackPolicy: {
    mode: 'hybrid';
    serverFallbackEndpoint: '/api/mobile/fallback/process-document';
    triggerReasons: string[];
    minLocalConfidence: number;
    missingFields: string[];
    userApprovalRequired: boolean;
  };
};

export function buildMobileModelManifest(now = new Date()): MobileModelManifest {
  return {
    schemaVersion: 1,
    minMobileContractVersion: 1,
    generatedAt: now.toISOString(),
    backend: {
      aiProvider: 'genkit-googleai',
      primaryModel: getGeminiFlashModelId(),
      advancedModel: getGeminiProModelId(),
      capabilities: [
        'document_ocr_fallback',
        'invoice_expense_classification',
        'israeli_vat_validation',
        'gmail_import_triage',
        'review_queue_repair',
        'bimonthly_tax_report',
      ],
    },
    localModels: [
      {
        id: getGemmaModelId(),
        family: 'gemma',
        runtime: 'mediapipe',
        purpose: 'offline_receipt_invoice_extraction',
        bundledResourceName: 'gemma-2b-it',
        bundledExtension: 'bin',
        optionalDownloadUrl:
          'https://storage.googleapis.com/mediapipe-models/llm_inference/gemma-2b-it-gpu-int4.bin/float16/1/gemma-2b-it-gpu-int4.bin',
      },
      {
        id: 'gemma-4-e2b-it-litert',
        family: 'gemma',
        runtime: 'litert',
        purpose: 'offline_structured_extraction',
        bundledResourceName: 'gemma4-e2b-it',
        bundledExtension: 'bin',
        optionalDownloadUrl:
          'https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/main/gemma-4-E2B-it.litertlm?download=true',
      },
    ],
    fallbackPolicy: {
      mode: 'hybrid',
      serverFallbackEndpoint: '/api/mobile/fallback/process-document',
      triggerReasons: [
        'local_model_missing',
        'low_ocr_confidence',
        'missing_required_tax_fields',
        'vat_total_mismatch',
        'unsupported_document_type',
        'gmail_or_drive_source_required',
      ],
      minLocalConfidence: 0.78,
      missingFields: ['documentDate', 'totalAmount', 'vatAmount', 'supplierName', 'invoiceNumber'],
      userApprovalRequired: true,
    },
  };
}
