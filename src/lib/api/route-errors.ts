import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

type ErrorWithStatus = Error & { status?: number; code?: string };

function isFirestoreIndexPreconditionError(error: Error) {
  return (
    error.message.includes('FAILED_PRECONDITION') &&
    (error.message.includes('The query requires an index') ||
      error.message.includes('create_composite='))
  );
}

/**
 * Converts any thrown error into a consistent mobile-compatible error response.
 * Shape: { success: false, error: <string>, code: <string>, details? }
 * The `error` string key is kept for backward-compatibility with the iOS APIClient
 * error message extractor. The `code` key gives typed error codes for future use.
 */
export function toErrorResponse(error: unknown, fallbackMessage: string) {
  if (error instanceof ZodError) {
    return NextResponse.json(
      { success: false, error: 'Invalid request', code: 'INVALID_REQUEST', details: error.flatten() },
      { status: 400 },
    );
  }

  if (error instanceof Error) {
    if (isFirestoreIndexPreconditionError(error)) {
      console.error('Firestore index configuration error:', error.message);
      return NextResponse.json(
        { success: false, error: 'Backend configuration is incomplete. Please try again shortly.', code: 'CONFIGURATION_ERROR' },
        { status: 503 },
      );
    }

    const status = (error as ErrorWithStatus).status;
    const code = (error as ErrorWithStatus).code ?? 'SERVER_ERROR';
    const message = error.message || fallbackMessage;

    if (typeof status === 'number') {
      return NextResponse.json({ success: false, error: message, code }, { status });
    }

    return NextResponse.json({ success: false, error: message, code: 'SERVER_ERROR' }, { status: 500 });
  }

  return NextResponse.json({ success: false, error: fallbackMessage, code: 'SERVER_ERROR' }, { status: 500 });
}
