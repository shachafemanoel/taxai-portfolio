/**
 * Unified JSON response envelope shared by web and iOS clients.
 * Structurally compatible with the mobile envelope `{ success, data, error }`
 * already decoded by the VEGA iOS APIClient.
 */
export interface ApiEnvelopeError {
  code: string;
  message: string;
}

export interface ApiEnvelopeMeta {
  request_id: string;
  [key: string]: unknown;
}

export interface ApiEnvelope<T> {
  success: boolean;
  data: T | null;
  error: ApiEnvelopeError | null;
  meta?: ApiEnvelopeMeta;
}
