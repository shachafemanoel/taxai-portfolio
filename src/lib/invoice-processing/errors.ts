export class InvoiceProcessingError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly publicMessage: string;

  constructor(code: string, publicMessage: string, statusCode = 500, message?: string) {
    super(message || publicMessage);
    this.name = 'InvoiceProcessingError';
    this.code = code;
    this.statusCode = statusCode;
    this.publicMessage = publicMessage;
  }
}

export class UploadValidationError extends InvoiceProcessingError {
  constructor(message: string) {
    super('upload_validation_failed', message, 400);
    this.name = 'UploadValidationError';
  }
}

export class ScanJobResumeError extends InvoiceProcessingError {
  constructor(message: string, statusCode = 400) {
    super('scan_job_resume_failed', message, statusCode);
    this.name = 'ScanJobResumeError';
  }
}

export class ProviderConfigurationError extends InvoiceProcessingError {
  constructor(message: string) {
    super('provider_configuration_error', 'Document processing is not configured', 503, message);
    this.name = 'ProviderConfigurationError';
  }
}

export class OcrProviderError extends InvoiceProcessingError {
  constructor(message: string) {
    super('ocr_provider_failed', 'OCR processing failed', 502, message);
    this.name = 'OcrProviderError';
  }
}

export class PostProcessingError extends InvoiceProcessingError {
  constructor(message: string) {
    super('post_processing_failed', 'Post-processing failed', 502, message);
    this.name = 'PostProcessingError';
  }
}

export class PersistenceError extends InvoiceProcessingError {
  constructor(message: string) {
    super('persistence_failed', 'Failed to save processed invoice', 500, message);
    this.name = 'PersistenceError';
  }
}
