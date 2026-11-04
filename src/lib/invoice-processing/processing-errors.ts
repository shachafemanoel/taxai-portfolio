import {
  InvoiceProcessingError,
  OcrProviderError,
  PersistenceError,
  PostProcessingError,
  ProviderConfigurationError,
  UploadValidationError,
} from '@/lib/invoice-processing/errors';
import type { ProcessingErrorCategory, ProcessingStageError } from '@/lib/invoice-processing/types';

const RETRYABLE_CATEGORIES = new Set<ProcessingErrorCategory>([
  'NETWORK_ERROR',
  'TIMEOUT',
  'RATE_LIMIT',
  'SERVICE_UNAVAILABLE',
]);

export function isRetryableCategory(category: ProcessingErrorCategory): boolean {
  return RETRYABLE_CATEGORIES.has(category);
}

export function classifyProcessingFailure(error: unknown): {
  category: ProcessingErrorCategory;
  code: string;
  safeMessage: string;
} {
  if (error instanceof UploadValidationError) {
    return {
      category: 'VALIDATION_ERROR',
      code: error.code,
      safeMessage: error.publicMessage,
    };
  }

  if (error instanceof ProviderConfigurationError) {
    return {
      category: 'SERVICE_UNAVAILABLE',
      code: error.code,
      safeMessage: error.publicMessage,
    };
  }

  if (error instanceof OcrProviderError) {
    return {
      category: 'SERVICE_UNAVAILABLE',
      code: error.code,
      safeMessage: error.publicMessage,
    };
  }

  if (error instanceof PostProcessingError) {
    return {
      category: 'INVALID_RESPONSE',
      code: error.code,
      safeMessage: error.publicMessage,
    };
  }

  if (error instanceof PersistenceError) {
    return {
      category: 'SERVICE_UNAVAILABLE',
      code: error.code,
      safeMessage: error.publicMessage,
    };
  }

  if (error instanceof InvoiceProcessingError) {
    return {
      category: 'BUSINESS_RULE_FAILURE',
      code: error.code,
      safeMessage: error.publicMessage,
    };
  }

  const msg = error instanceof Error ? error.message.toLowerCase() : '';
  if (msg.includes('timeout') || msg.includes('timed out') || msg.includes('etimedout')) {
    return {
      category: 'TIMEOUT',
      code: 'timeout',
      safeMessage: 'The request timed out',
    };
  }
  if (msg.includes('rate limit') || msg.includes('429')) {
    return {
      category: 'RATE_LIMIT',
      code: 'rate_limit',
      safeMessage: 'Rate limited; try again later',
    };
  }
  if (msg.includes('econnreset') || msg.includes('enotfound') || msg.includes('network')) {
    return {
      category: 'NETWORK_ERROR',
      code: 'network_error',
      safeMessage: 'A network error occurred',
    };
  }
  if (msg.includes('401') || msg.includes('403') || msg.includes('unauthorized')) {
    return {
      category: 'AUTH_ERROR',
      code: 'auth_error',
      safeMessage: 'Authentication failed for an external service',
    };
  }

  return {
    category: 'SERVICE_UNAVAILABLE',
    code: 'unknown_error',
    safeMessage: 'Processing failed',
  };
}

export function appendProcessingError(
  existing: ProcessingStageError[] | null | undefined,
  entry: Omit<ProcessingStageError, 'retryCount' | 'lastFailureAt'> & {
    retryCount?: number;
    lastFailureAt?: string;
  },
): ProcessingStageError[] {
  const list = [...(existing || [])];
  const now = new Date().toISOString();
  const idx = list.findIndex(
    (e) => e.stage === entry.stage && e.provider === entry.provider && e.code === entry.code,
  );
  const merged: ProcessingStageError = {
    category: entry.category,
    code: entry.code,
    safeMessage: entry.safeMessage,
    provider: entry.provider,
    stage: entry.stage,
    retryCount: (idx >= 0 ? list[idx].retryCount : 0) + (entry.retryCount ?? 1),
    lastFailureAt: entry.lastFailureAt ?? now,
  };
  if (idx >= 0) {
    list[idx] = merged;
  } else {
    list.push(merged);
  }
  return list;
}
