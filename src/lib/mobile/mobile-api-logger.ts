import { createHash, randomUUID } from 'crypto';

export const VEGA_REQUEST_ID_HEADER = 'X-VEGA-Request-ID';

type LogLevel = 'info' | 'warn' | 'error';
type LogFields = Record<string, unknown>;

export function getMobileRequestId(req: Request) {
  return req.headers.get(VEGA_REQUEST_ID_HEADER)
    || req.headers.get(VEGA_REQUEST_ID_HEADER.toLowerCase())
    || req.headers.get('x-request-id')
    || randomUUID();
}

export function hashUserId(userId: string | null | undefined) {
  if (!userId) return undefined;
  return createHash('sha256').update(userId).digest('hex').slice(0, 12);
}

function cleanFields(fields: LogFields) {
  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  );
}

export function logMobileApiEvent(level: LogLevel, event: string, fields: LogFields = {}) {
  const payload = cleanFields({
    event,
    ...fields,
  });
  console[level]('[mobile-api]', payload);
}
