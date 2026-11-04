const SENSITIVE_QUERY_KEYS = [
  'x-amz-signature',
  'x-amz-security-token',
  'x-goog-signature',
  'signature',
  'sig',
  'token',
  'api_key',
  'apikey',
  'key',
];

function redactQueryValues(input: string): string {
  return input.replace(
    /([?&](?:x-amz-signature|x-amz-security-token|x-goog-signature|signature|sig|token|api_key|apikey|key)=)([^&\s]+)/gi,
    '$1[REDACTED]',
  );
}

export function redactSensitiveText(input: string): string {
  let output = input;

  output = output.replace(
    /(Authorization:\s*Bearer\s+)([^\s"']+)/gi,
    '$1[REDACTED]',
  );
  output = output.replace(
    /\b(ide_[a-z0-9]{16,}|AIza[0-9A-Za-z\-_]{20,}|sk-[A-Za-z0-9_\-]{16,})\b/g,
    '[REDACTED]',
  );
  output = output.replace(
    /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
    '[REDACTED_PRIVATE_KEY]',
  );
  output = redactQueryValues(output);

  return output;
}

export function sanitizeForLogging<T>(value: T): T {
  if (typeof value === 'string') {
    return redactSensitiveText(value) as T;
  }

  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeForLogging(entry)) as T;
  }

  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).map(([key, entryValue]) => {
      const normalizedKey = key.toLowerCase();
      const shouldRedactValue =
        normalizedKey.includes('secret') ||
        normalizedKey.includes('token') ||
        normalizedKey.includes('apiKey'.toLowerCase()) ||
        normalizedKey.includes('authorization') ||
        normalizedKey.includes('privatekey');

      if (shouldRedactValue) {
        return [key, '[REDACTED]'];
      }

      return [key, sanitizeForLogging(entryValue)];
    });
    return Object.fromEntries(entries) as T;
  }

  return value;
}

export function summarizeProviderFailure(code: string | null | undefined, message: string): string {
  switch (code) {
    case 'UNAUTHENTICATED':
    case 'API_KEY_EXPIRED':
    case 'API_KEY_REVOKED':
      return 'Invoice extraction API authentication failed';
    case 'RATE_LIMITED':
      return 'Invoice extraction API rate limit exceeded';
    case 'INSUFFICIENT_CREDITS':
      return 'Invoice extraction API has insufficient credits';
    case 'PROMPT_REJECTED':
    case 'PROMPT_UNCLEAR':
      return 'Invoice extraction API rejected the extraction instructions';
    case 'NO_PAGES_FOUND':
      return 'Invoice extraction API did not find extractable pages';
    case 'ENCRYPTED_FILE':
      return 'Invoice extraction API rejected an encrypted file';
    default:
      return redactSensitiveText(message);
  }
}

export function sanitizeUrlForLogging(input: string): string {
  try {
    const url = new URL(input);
    for (const key of SENSITIVE_QUERY_KEYS) {
      if (url.searchParams.has(key)) {
        url.searchParams.set(key, '[REDACTED]');
      }
    }
    return url.toString();
  } catch {
    return redactSensitiveText(input);
  }
}
