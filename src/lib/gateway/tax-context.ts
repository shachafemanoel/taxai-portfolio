import { getUserSession } from '@/lib/server/user-session';
import { isFirebaseDataSource } from '@/lib/runtime-config';
import { loadBusinessContext, BusinessContext } from '@/lib/gateway/context-repository';
import { ok as respondOk, failFromError } from '@/lib/api/respond';

export type DataSource = 'firestore' | 'prisma' | 'dataconnect';

export type TaxRole = 'owner' | 'accountant' | 'viewer' | 'system';

export interface TaxContext {
  // Identity
  userId: string;
  email?: string | null;
  name?: string | null;
  roles: TaxRole[];

  // Business / tenant
  business: BusinessContext;

  // Session (tax case) – optional, resolved from headers/query when present
  taxSessionId?: string;
  taxYear?: number;
  filingPeriod?: string;
  filingType?: 'vat' | 'income_tax' | 'yearly_closure' | 'other';

  // Infra / request metadata
  requestId: string;
  requestSource?: string;
  ip?: string | null;
  userAgent?: string | null;
  dataSource: DataSource;
}

export class UnauthorizedError extends Error {
  readonly status = 401;
  readonly code = 'UNAUTHORIZED';

  constructor(message = 'Unauthorized') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends Error {
  readonly status = 403;
  readonly code = 'FORBIDDEN';

  constructor(message = 'Forbidden') {
    super(message);
    this.name = 'ForbiddenError';
  }
}

function inferDataSource(): DataSource {
  // Today the primary store is Firestore; this stays flexible for future Prisma/Data Connect.
  if (isFirebaseDataSource()) {
    return 'firestore';
  }
  // Fallback – if we ever reintroduce Prisma as primary, update this branch.
  return 'prisma';
}

function parseSessionFromRequest(req: Request): {
  taxSessionId?: string;
  taxYear?: number;
  filingPeriod?: string;
  filingType?: TaxContext['filingType'];
} {
  const url = new URL(req.url);
  const search = url.searchParams;

  const taxSessionId =
    req.headers.get('x-ai-tax-session-id') ??
    search.get('taxSessionId') ??
    undefined;

  const taxYearRaw =
    req.headers.get('x-ai-tax-year') ?? search.get('taxYear') ?? undefined;
  const taxYear = taxYearRaw ? Number.parseInt(taxYearRaw, 10) || undefined : undefined;

  const filingPeriod =
    req.headers.get('x-ai-tax-period') ?? search.get('filingPeriod') ?? undefined;

  const filingTypeHeader = req.headers.get('x-ai-tax-filing-type') ?? search.get('filingType');
  const filingType =
    filingTypeHeader === 'vat' ||
    filingTypeHeader === 'income_tax' ||
    filingTypeHeader === 'yearly_closure' ||
    filingTypeHeader === 'other'
      ? filingTypeHeader
      : undefined;

  return {
    taxSessionId,
    taxYear,
    filingPeriod,
    filingType,
  };
}

function getRequestIp(req: Request): string | null {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.headers.get('x-real-ip') ?? null;
}

export async function resolveContext(req: Request): Promise<TaxContext> {
  const session = await getUserSession(req);
  const appUser = session?.user;

  if (!appUser?.id) {
    throw new UnauthorizedError('User session not found');
  }

  const business = await loadBusinessContext(appUser.id);

  const { taxSessionId, taxYear, filingPeriod, filingType } = parseSessionFromRequest(req);

  const requestId =
    req.headers.get('x-request-id') ?? `req_${crypto.randomUUID()}`;

  const requestSource =
    req.headers.get('x-ai-tax-source') ?? new URL(req.url).pathname;

  const userAgent = req.headers.get('user-agent');

  const roles: TaxRole[] = ['owner'];

  return {
    userId: appUser.id,
    email: appUser.email,
    name: appUser.name,
    roles,
    business,
    taxSessionId,
    taxYear,
    filingPeriod,
    filingType: filingType ?? 'vat',
    requestId,
    requestSource,
    ip: getRequestIp(req),
    userAgent,
    dataSource: inferDataSource(),
  };
}

/**
 * Small helper to wrap Next.js route handlers so they always resolve a TaxContext
 * before executing business logic.
 */
/**
 * Envelope-aware variant of withTaxContext: the handler returns plain data,
 * which is wrapped in the unified ApiEnvelope; all errors (auth, Zod,
 * status-carrying, unknown) become envelope error responses.
 */
export function withTaxContextEnvelope<T>(
  handler: (
    context: TaxContext,
    req: Request,
    routeContext?: { params: Promise<Record<string, string>> },
  ) => Promise<T> | T,
) {
  return async function wrapped(
    req: Request,
    routeContext: { params: Promise<Record<string, string>> },
  ): Promise<Response> {
    const requestId =
      req.headers.get('x-request-id') ?? `req_${crypto.randomUUID()}`;
    try {
      const context = await resolveContext(req);
      const data = await handler(context, req, routeContext);
      return respondOk(data, { requestId: context.requestId });
    } catch (error) {
      return failFromError(error, requestId);
    }
  };
}

export function withTaxContext<TResponse>(
  handler: (context: TaxContext, req: Request) => Promise<TResponse> | TResponse,
) {
  return async function wrapped(req: Request): Promise<TResponse> {
    try {
      const context = await resolveContext(req);
      return await handler(context, req);
    } catch (error) {
      if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
        return Response.json(
          {
            success: false,
            error: error.message,
            code: error.code,
          },
          { status: error.status },
        ) as TResponse;
      }
      throw error;
    }
  };
}
