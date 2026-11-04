import { ZodError } from 'zod';
import { ForbiddenError, UnauthorizedError } from '@/lib/gateway/tax-context';
import type { ApiEnvelope } from '@/lib/types/api-envelope';

type ErrorWithStatus = Error & { status?: number; code?: string };

/** Creates an Error carrying an HTTP status + code that failFromError maps to an envelope. */
export function httpError(code: string, message: string, status: number): Error {
  return Object.assign(new Error(message), { code, status });
}

function envelope<T>(
  success: boolean,
  data: T | null,
  error: { code: string; message: string } | null,
  requestId?: string,
): ApiEnvelope<T> {
  return {
    success,
    data,
    error,
    meta: { request_id: requestId ?? `req_${crypto.randomUUID()}` },
  };
}

export function ok<T>(
  data: T,
  init?: { status?: number; requestId?: string },
): Response {
  return Response.json(envelope(true, data, null, init?.requestId), {
    status: init?.status ?? 200,
  });
}

export function fail(
  code: string,
  message: string,
  status: number,
  requestId?: string,
): Response {
  return Response.json(envelope(false, null, { code, message }, requestId), {
    status,
  });
}

/**
 * Maps known error classes to envelope responses:
 * UnauthorizedError → 401, ForbiddenError → 403, ZodError → 400,
 * errors carrying a numeric `status` keep it, anything else → 500.
 */
export function failFromError(error: unknown, requestId?: string): Response {
  if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
    return fail(error.code, error.message, error.status, requestId);
  }

  if (error instanceof ZodError) {
    return fail('validation_error', 'Invalid request', 400, requestId);
  }

  if (error instanceof Error) {
    const status = (error as ErrorWithStatus).status;
    const code = (error as ErrorWithStatus).code ?? 'internal_error';
    if (typeof status === 'number') {
      return fail(code, error.message, status, requestId);
    }
    console.error('Unhandled API error:', error);
    return fail('internal_error', 'Internal server error', 500, requestId);
  }

  console.error('Unhandled non-Error thrown in API route:', error);
  return fail('internal_error', 'Internal server error', 500, requestId);
}
