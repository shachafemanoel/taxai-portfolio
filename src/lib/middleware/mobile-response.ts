import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ApiResponseSchema, ErrorResponse } from '../../contracts/common.schema';

function toSnakeCase(key: string) {
  return key.replace(/[A-Z]/g, (match) => `_${match.toLowerCase()}`);
}

export function snakeCaseKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(snakeCaseKeys);
  if (!value || typeof value !== 'object') return value;
  if (value instanceof Date) return value.toISOString();

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
      toSnakeCase(key),
      snakeCaseKeys(entry),
    ]),
  );
}

/**
 * Formats a successful response according to the mobile API contract.
 */
export function successResponse<T>(data: T, status = 200) {
  return NextResponse.json(
    {
      success: true,
      data: snakeCaseKeys(data),
    },
    { status }
  );
}

/**
 * Attaches Cache-Control headers to any NextResponse.
 * Use `swr` (stale-while-revalidate) for data that is acceptable to serve
 * slightly stale while a background revalidation runs.
 */
export function cacheResponse(res: ReturnType<typeof successResponse>, maxAge: number, swr = 0): ReturnType<typeof successResponse> {
  const value = swr > 0
    ? `private, max-age=${maxAge}, stale-while-revalidate=${swr}`
    : `private, max-age=${maxAge}`;
  res.headers.set('Cache-Control', value);
  return res;
}

/**
 * Formats an error response according to the mobile API contract.
 */
export function errorResponse(
  code: string,
  message: string,
  details?: any,
  status = 400
) {
  const errorPayload: ErrorResponse = {
    success: false,
    error: {
      code,
      message,
      details,
    },
  };
  return NextResponse.json(errorPayload, { status });
}
