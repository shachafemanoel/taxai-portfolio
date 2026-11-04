import { setTimeout as sleep } from 'node:timers/promises';
import type { Buffer } from 'node:buffer';
import type {
  ExtractFilesResult,
  InvoiceDataExtractionFile,
  InvoiceDataExtractionPrompt,
  OutputUrlResponse,
  PartUrlsResponse,
  PollExtractionResponse,
  SubmitExtractionResponse,
  UploadedPart,
  UploadSessionResponse,
} from '@/lib/invoice-data-extraction/types';

const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_RETRIES = 3;
const MIN_POLL_INTERVAL_MS = 5_000;

export class InvoiceDataExtractionError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status?: number,
    readonly retryable = false,
  ) {
    super(message);
    this.name = 'InvoiceDataExtractionError';
  }
}

export interface InvoiceDataExtractionClientOptions {
  apiKey: string;
  baseUrl: string;
  pollIntervalMs?: number;
  fetchImpl?: typeof fetch;
}

function sanitizeBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

function withTimeout(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('Request timed out')), timeoutMs);
  const onAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  controller.signal.addEventListener('abort', () => {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }, { once: true });
  return controller.signal;
}

function shouldRetryStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

function retryAfterMs(headers: Headers): number | null {
  const raw = headers.get('retry-after');
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(raw);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : null;
}

function partNumbersFor(buffer: Buffer, partSize: number): number[] {
  const count = Math.max(1, Math.ceil(buffer.length / partSize));
  return Array.from({ length: count }, (_, index) => index + 1);
}

function safeFileId(fileName: string): string {
  const stem = fileName.replace(/[^a-zA-Z0-9._:-]+/g, '-').slice(0, 80) || 'file';
  return `${stem}-${crypto.randomUUID()}`.slice(0, 200);
}

export class InvoiceDataExtractionClient {
  private readonly baseUrl: string;
  private readonly pollIntervalMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: InvoiceDataExtractionClientOptions) {
    this.baseUrl = sanitizeBaseUrl(options.baseUrl);
    this.pollIntervalMs = Math.max(options.pollIntervalMs ?? MIN_POLL_INTERVAL_MS, MIN_POLL_INTERVAL_MS);
    this.fetchImpl = options.fetchImpl || fetch;
  }

  async createUploadSession(
    files: Array<{ fileId: string; fileName: string; sizeBytes: number }>,
    signal?: AbortSignal,
  ): Promise<UploadSessionResponse> {
    const uploadSessionId = crypto.randomUUID();
    return this.apiJson<UploadSessionResponse>('/uploads/sessions', {
      method: 'POST',
      body: {
        upload_session_id: uploadSessionId,
        files: files.map((file) => ({
          file_id: file.fileId,
          file_name: file.fileName,
          file_size_bytes: file.sizeBytes,
        })),
      },
      signal,
    });
  }

  async getPartUrls(
    uploadSessionId: string,
    fileId: string,
    partNumbers: number[],
    signal?: AbortSignal,
  ): Promise<PartUrlsResponse> {
    return this.apiJson<PartUrlsResponse>(`/uploads/sessions/${encodeURIComponent(uploadSessionId)}/parts`, {
      method: 'POST',
      body: {
        file_id: fileId,
        part_numbers: partNumbers,
      },
      signal,
    });
  }

  async uploadParts(
    buffer: Buffer,
    partUrls: PartUrlsResponse['part_urls'],
    partSize: number,
    signal?: AbortSignal,
  ): Promise<UploadedPart[]> {
    const uploaded: UploadedPart[] = [];
    for (const part of partUrls) {
      const start = (part.part_number - 1) * partSize;
      const end = Math.min(start + partSize, buffer.length);
      const chunk = buffer.subarray(start, end);
      const body = new ArrayBuffer(chunk.byteLength);
      new Uint8Array(body).set(chunk);
      const response = await this.fetchImpl(part.url, {
        method: 'PUT',
        body,
        signal: withTimeout(signal, DEFAULT_TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new InvoiceDataExtractionError(
          `Part upload failed with status ${response.status}`,
          'PART_UPLOAD_FAILED',
          response.status,
          shouldRetryStatus(response.status),
        );
      }
      const eTag = response.headers.get('etag');
      if (!eTag) {
        throw new InvoiceDataExtractionError('Part upload did not return ETag', 'MISSING_ETAG', response.status, false);
      }
      uploaded.push({ part_number: part.part_number, e_tag: eTag });
    }
    return uploaded;
  }

  async completeUpload(
    uploadSessionId: string,
    fileId: string,
    uploadedParts: UploadedPart[],
    signal?: AbortSignal,
  ): Promise<unknown> {
    return this.apiJson(`/uploads/sessions/${encodeURIComponent(uploadSessionId)}/complete`, {
      method: 'POST',
      body: {
        file_id: fileId,
        parts: uploadedParts,
      },
      signal,
    });
  }

  async submitExtraction(
    uploadSessionId: string,
    fileIds: string[],
    prompt: InvoiceDataExtractionPrompt,
    signal?: AbortSignal,
  ): Promise<SubmitExtractionResponse> {
    return this.apiJson<SubmitExtractionResponse>('/extractions', {
      method: 'POST',
      body: {
        submission_id: crypto.randomUUID(),
        upload_session_id: uploadSessionId,
        file_ids: fileIds,
        task_name: 'Auto Invoice Extract',
        prompt,
        output_structure: 'per_invoice',
        options: { exclude_columns: [] },
      },
      signal,
    });
  }

  async pollExtraction(extractionId: string, signal?: AbortSignal): Promise<PollExtractionResponse> {
    while (true) {
      const response = await this.apiJson<PollExtractionResponse>(`/extractions/${encodeURIComponent(extractionId)}`, {
        method: 'GET',
        signal,
      });
      if (!response.success) {
        throw new InvoiceDataExtractionError(
          response.error?.message || 'Extraction failed',
          response.error?.code || 'EXTRACTION_FAILED',
          undefined,
          Boolean(response.error?.retryable),
        );
      }
      if (response.status === 'completed') return response;
      if (response.status === 'cancelled' || response.status === 'failed') {
        throw new InvoiceDataExtractionError(`Extraction ${response.status}`, response.status.toUpperCase(), undefined, false);
      }
      await sleep(this.pollIntervalMs, undefined, { signal });
    }
  }

  async getOutputUrl(extractionId: string, signal?: AbortSignal): Promise<OutputUrlResponse> {
    return this.apiJson<OutputUrlResponse>(`/extractions/${encodeURIComponent(extractionId)}/output?format=json`, {
      method: 'GET',
      signal,
    });
  }

  async downloadJsonOutput(downloadUrl: string, signal?: AbortSignal): Promise<unknown> {
    const response = await this.fetchImpl(downloadUrl, {
      method: 'GET',
      signal: withTimeout(signal, DEFAULT_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new InvoiceDataExtractionError(
        `JSON output download failed with status ${response.status}`,
        'OUTPUT_DOWNLOAD_FAILED',
        response.status,
        shouldRetryStatus(response.status),
      );
    }
    return response.json();
  }

  async extractFiles(
    files: InvoiceDataExtractionFile[],
    prompt: InvoiceDataExtractionPrompt,
    signal?: AbortSignal,
  ): Promise<ExtractFilesResult> {
    const uploadFiles = files.map((file) => ({
      fileId: safeFileId(file.fileName),
      fileName: file.fileName,
      sizeBytes: file.buffer.length,
    }));
    const session = await this.createUploadSession(uploadFiles, signal);
    const fileIds = uploadFiles.map((file) => file.fileId);

    for (const file of files) {
      const uploadFile = uploadFiles[files.indexOf(file)];
      const sessionFile = session.files.find((entry) => entry.file_id === uploadFile.fileId);
      const partSize = sessionFile?.part_size || session.files[0]?.part_size;
      if (!partSize) {
        throw new InvoiceDataExtractionError('Upload session did not return part size', 'MISSING_PART_SIZE', undefined, false);
      }
      const parts = await this.getPartUrls(session.upload_session_id, uploadFile.fileId, partNumbersFor(file.buffer, partSize), signal);
      const uploadedParts = await this.uploadParts(file.buffer, parts.part_urls, partSize, signal);
      await this.completeUpload(session.upload_session_id, uploadFile.fileId, uploadedParts, signal);
    }

    const submitted = await this.submitExtraction(session.upload_session_id, fileIds, prompt, signal);
    const pollResult = await this.pollExtraction(submitted.extraction_id, signal);
    const jsonUrl = pollResult.output?.json_url
      ? { download_url: pollResult.output.json_url, format: 'json' as const, expires_in_seconds: 300 }
      : await this.getOutputUrl(submitted.extraction_id, signal);
    const output = await this.downloadJsonOutput(jsonUrl.download_url, signal);

    return {
      uploadSessionId: session.upload_session_id,
      extractionId: submitted.extraction_id,
      output,
      pollResult,
    };
  }

  private async apiJson<T>(
    path: string,
    options: { method: string; body?: unknown; signal?: AbortSignal },
  ): Promise<T> {
    let attempt = 0;
    while (true) {
      try {
        const url = `${this.baseUrl}${path}`;
        const headers: Record<string, string> = {
          Authorization: `Bearer ${this.options.apiKey}`,
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        };

        const response = await this.fetchImpl(url, {
          method: options.method,
          headers,
          body: options.body ? JSON.stringify(options.body) : undefined,
          signal: withTimeout(options.signal, DEFAULT_TIMEOUT_MS),
        });

        const text = await response.text();
        const json = text ? JSON.parse(text) : {};

        // Debug logging for dry-run/development
        if (process.env.NODE_ENV !== 'production' || process.env.DEBUG_EXTRACTION === 'true') {
          const sanitizedBody = options.body ? JSON.parse(JSON.stringify(options.body)) : null;
          // Redact potential secrets in body if any (usually none in extraction payload, but good practice)
          
          const debugData = {
            request: {
              url,
              method: options.method,
              headers: { ...headers, Authorization: 'REDACTED' },
              body: sanitizedBody,
            },
            response: {
              status: response.status,
              statusText: response.statusText,
              body: json,
            },
          };

          // Write artifacts if in dry-run/debug mode
          if (typeof window === 'undefined') {
            const fs = require('fs');
            const pathModule = require('path');
            const artifactsDir = pathModule.resolve(process.cwd(), 'artifacts');
            if (fs.existsSync(artifactsDir)) {
              const safePath = path.slice(1).replace(/\//g, '_') || 'root';
              const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
              const fileName = `extraction-api-${options.method}-${safePath}-${timestamp}.json`;
              fs.writeFileSync(pathModule.join(artifactsDir, fileName), JSON.stringify(debugData, null, 2));
            }
          }

          if (!response.ok) {
            console.error(`[InvoiceDataExtraction] API Error ${response.status} on ${options.method} ${path}`);
            console.error('[InvoiceDataExtraction] Request Body:', JSON.stringify(sanitizedBody, null, 2));
            console.error('[InvoiceDataExtraction] Response Body:', JSON.stringify(json, null, 2));
          }
        }

        if (response.ok) return json as T;

        const retryable = shouldRetryStatus(response.status) || Boolean(json?.error?.retryable);
        if (retryable && attempt < MAX_RETRIES) {
          attempt++;
          await sleep(retryAfterMs(response.headers) ?? attempt * 1_000, undefined, { signal: options.signal });
          continue;
        }

        const errorMessage = json?.error?.message || json?.message || `InvoiceDataExtraction API failed with status ${response.status}`;
        const errorCode = json?.error?.code || json?.code || 'API_ERROR';
        const errorDetails = json?.error?.details || json?.details;

        throw new InvoiceDataExtractionError(
          errorDetails ? `${errorMessage} (Details: ${JSON.stringify(errorDetails)})` : errorMessage,
          errorCode,
          response.status,
          retryable,
        );
      } catch (error) {
        if (error instanceof InvoiceDataExtractionError) throw error;
        if (attempt < MAX_RETRIES && !options.signal?.aborted) {
          attempt++;
          await sleep(attempt * 1_000, undefined, { signal: options.signal });
          continue;
        }
        throw new InvoiceDataExtractionError(
          error instanceof Error ? error.message : 'Network error',
          options.signal?.aborted ? 'ABORTED' : 'NETWORK_ERROR',
          undefined,
          !options.signal?.aborted,
        );
      }
    }
  }
}
