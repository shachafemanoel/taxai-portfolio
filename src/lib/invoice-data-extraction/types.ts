import type { Buffer } from 'node:buffer';

export interface InvoiceDataExtractionFile {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
}

export interface InvoiceDataExtractionPrompt {
  fields: Array<{ name: string; prompt?: string }>;
  general_prompt: string;
}

export interface InvoiceDataExtractionOwnerContext {
  ownerTaxId?: string | null;
  businessNames?: string[];
  userNames?: string[];
}

export interface UploadSessionFile {
  file_id: string;
  file_name: string;
  part_size: number;
}

export interface UploadSessionResponse {
  success: true;
  upload_session_id: string;
  files: UploadSessionFile[];
}

export interface PartUploadUrl {
  part_number: number;
  url: string;
}

export interface PartUrlsResponse {
  success: true;
  upload_session_id: string;
  file_id: string;
  file_name: string;
  part_size: number;
  part_urls: PartUploadUrl[];
}

export interface UploadedPart {
  part_number: number;
  e_tag: string;
}

export interface SubmitExtractionResponse {
  success: true;
  extraction_id: string;
  submission_state: string;
}

export interface ExtractionApiError {
  code: string;
  message: string;
  retryable: boolean;
  details?: unknown;
}

export interface PollExtractionResponse {
  success: boolean;
  status: 'processing' | 'completed' | 'cancelled' | 'failed';
  extraction_id: string;
  progress?: number;
  output?: {
    json_url?: string | null;
    csv_url?: string | null;
    xlsx_url?: string | null;
  };
  pages?: unknown;
  ai_uncertainty_notes?: unknown[];
  error?: ExtractionApiError;
}

export interface OutputUrlResponse {
  download_url: string;
  format: 'json';
  expires_in_seconds: number;
}

export interface ExtractFilesResult {
  uploadSessionId: string;
  extractionId: string;
  output: unknown;
  pollResult: PollExtractionResponse;
}

export interface VendorInvoiceRecord {
  [key: string]: unknown;
}
