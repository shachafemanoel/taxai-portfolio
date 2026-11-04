import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { FIREBASE_ID_TOKEN_COOKIE } from './lib/auth/constants';
import { parseCorsAllowlist, resolveCorsOrigin } from './lib/api/cors';

const PROTECTED_ROUTES = ['/dashboard', '/vat', '/onboarding', '/settings', '/reports', '/expenses', '/invoices'];
const PUBLIC_ROUTES = ['/', '/login', '/terms', '/privacy', '/auth/action'];
const API_ROUTE_PREFIX = '/api/';

function applyCorsHeaders(response: NextResponse, request: NextRequest) {
  // Same-origin requests and native clients don't use CORS; headers are only
  // emitted for origins explicitly allowlisted via CORS_ALLOWED_ORIGINS.
  // No allowlist configured ⇒ no CORS headers at all (default-deny).
  response.headers.append('Vary', 'Origin');

  const allowlist = parseCorsAllowlist(
    process.env.CORS_ALLOWED_ORIGINS || process.env.MOBILE_CORS_ALLOWED_ORIGINS,
  );
  const decision = resolveCorsOrigin(request.headers.get('origin'), allowlist);
  if (!decision) {
    return response;
  }

  response.headers.set('Access-Control-Allow-Origin', decision.origin);
  if (decision.credentials) {
    response.headers.set('Access-Control-Allow-Credentials', 'true');
  }
  response.headers.set('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  response.headers.set(
    'Access-Control-Allow-Headers',
    request.headers.get('access-control-request-headers') || 'Authorization, Content-Type, Accept, X-Mobile-Client',
  );
  response.headers.set('Access-Control-Max-Age', '86400');

  return response;
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith(API_ROUTE_PREFIX)) {
    if (request.method === 'OPTIONS') {
      return applyCorsHeaders(new NextResponse(null, { status: 204 }), request);
    }

    return applyCorsHeaders(NextResponse.next(), request);
  }
  
  // Check if it's a protected route
  const isProtectedRoute = PROTECTED_ROUTES.some(route => pathname.startsWith(route));
  const isPublicRoute = PUBLIC_ROUTES.some(route => pathname === route);

  // Get the firebase id token from cookies
  const token = request.cookies.get(FIREBASE_ID_TOKEN_COOKIE)?.value;
  // Fail-closed: the local auth bypass can never activate in production
  // (mirrors isFirebaseLocalAuthBypassEnabled in server-app-hosting-env.ts).
  const isBypassEnabled =
    process.env.NODE_ENV !== 'production' && process.env.FIREBASE_LOCAL_AUTH_BYPASS === 'true';

  // 1. If user is on a protected route and has no token, redirect to login
  if (isProtectedRoute && !token && !isBypassEnabled) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('callbackUrl', pathname);
    return NextResponse.redirect(loginUrl);
  }

  // 2. If bypass is enabled and on login page, redirect to dashboard
  if (pathname === '/login' && isBypassEnabled) {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/api/:path*',
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!api|_next/static|_next/image|favicon.ico).*)',
  ],
};
