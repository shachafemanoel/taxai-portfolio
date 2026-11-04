import { NextRequest, NextResponse } from 'next/server';
import { buildGoogleAuthorizeUrl, sanitizeGoogleCallbackUrl, getRequestOrigin } from '@/lib/auth/google-oauth';

export async function GET(req: NextRequest) {
  const origin = getRequestOrigin(req);
  const { searchParams } = new URL(req.url);
  const callbackUrl = sanitizeGoogleCallbackUrl(searchParams.get('callbackUrl'));
  const authorizeUrl = buildGoogleAuthorizeUrl(origin, callbackUrl);

  return NextResponse.redirect(authorizeUrl);
}
