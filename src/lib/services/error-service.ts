export type ErrorCode =
  | 'UNAUTHORIZED'
  | 'VALIDATION_FAILED'
  | 'TIMEOUT'
  | 'EXTERNAL_SERVICE_ERROR'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'INTERNAL_ERROR';

export class ServiceError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly retryable: boolean;

  constructor(params: { code: ErrorCode; message: string; status?: number; retryable?: boolean; cause?: unknown }) {
    super(params.message);
    this.name = 'ServiceError';
    this.code = params.code;
    this.status = params.status ?? 500;
    this.retryable = params.retryable ?? false;
    if (params.cause !== undefined) {
      (this as Error & { cause?: unknown }).cause = params.cause;
    }
  }
}

export function toClientErrorPayload(
  error: unknown,
  fallbackMessage: string,
): { message: string; status: number; retryable?: boolean } {
  if (error instanceof ServiceError) {
    return {
      message: error.message,
      status: error.status,
      retryable: error.retryable || undefined,
    };
  }

  // InvoiceProcessingError and its subclasses (ScanJobResumeError, OcrProviderError, etc.)
  // carry a statusCode that should be forwarded to the client.
  if (
    error instanceof Error &&
    'statusCode' in error &&
    typeof (error as Record<string, unknown>).statusCode === 'number' &&
    'publicMessage' in error &&
    typeof (error as Record<string, unknown>).publicMessage === 'string'
  ) {
    return {
      message: (error as Record<string, unknown>).publicMessage as string,
      status: (error as Record<string, unknown>).statusCode as number,
    };
  }

  if (error instanceof Error) {
    return {
      message: fallbackMessage,
      status: 500,
    };
  }

  return {
    message: fallbackMessage,
    status: 500,
  };
}

export function logInternalError(scope: string, error: unknown) {
  if (error instanceof Error) {
    console.error(`[${scope}]`, {
      name: error.name,
      message: error.message,
      stack: error.stack,
      cause: (error as Error & { cause?: unknown }).cause,
    });
    return;
  }

  console.error(`[${scope}]`, error);
}
