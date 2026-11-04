import { NextResponse } from 'next/server';

/**
 * Detect Google API "Invalid Credentials" (expired / revoked access token).
 */
export function isGmailUnauthorizedError(e: unknown): boolean {
  const g = e as { code?: number | string; status?: number; response?: { status?: number } };
  const code = g?.code ?? g?.status ?? g?.response?.status;
  return code === 401 || code === '401';
}

export function gmailUnauthorizedJsonResponse() {
  return NextResponse.json(
    {
      error: 'Gmail credentials expired or revoked',
      code: 'GMAIL_UNAUTHORIZED',
      hint: 'Sign out and sign in with Google again to grant Gmail offline access and restore the refresh token.',
    },
    { status: 401 },
  );
}
