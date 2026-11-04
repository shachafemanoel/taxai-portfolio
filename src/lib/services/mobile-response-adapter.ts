import type { ApiEnvelope } from '@/lib/types/api-envelope';

/**
 * Mobile compat rule: existing /api/mobile/* routes keep this adapter and their
 * current response shapes — do NOT migrate them. The mobile envelope
 * { success, data, error } is structurally compatible with ApiEnvelope, so the
 * iOS APIClient's existing envelope decoder also handles new endpoints built
 * with withTaxContextEnvelope. New (non-mobile) endpoints must use
 * withTaxContextEnvelope from @/lib/gateway/tax-context.
 */
export function isEnvelope(body: unknown): body is ApiEnvelope<unknown> {
  return (
    typeof body === 'object' &&
    body !== null &&
    'success' in body &&
    'data' in body &&
    'error' in body
  );
}

export interface MobileCompatMeta {
  ok?: boolean;
  status?: 'ok' | 'partial' | 'error';
  jobId?: string;
  warnings?: string[];
  reviewCount?: number;
  duplicate?: boolean;
  retryable?: boolean;
}

export function withMobileCompat<T extends Record<string, unknown>>(
  payload: T,
  meta: MobileCompatMeta,
): T & MobileCompatMeta {
  return {
    ...payload,
    ...meta,
  };
}
