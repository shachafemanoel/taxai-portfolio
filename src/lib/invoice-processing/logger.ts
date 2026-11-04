import { sanitizeForLogging } from '@/lib/invoice-processing/redaction';

type LogLevel = 'info' | 'warn' | 'error';

export function logInvoiceProcessing(
  level: LogLevel,
  event: string,
  context: Record<string, unknown>,
) {
  if (process.env.NODE_ENV === 'test') {
    return;
  }

  const payload = {
    scope: 'invoice-processing',
    event,
    ...sanitizeForLogging(context),
  };

  if (level === 'error') {
    console.error(payload);
    return;
  }

  if (level === 'warn') {
    console.warn(payload);
    return;
  }

  console.info(payload);
}
