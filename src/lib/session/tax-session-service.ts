import type { TaxContext } from '@/lib/gateway/tax-context';
import {
  getExpenseFirebase,
  getInvoiceFirebase,
  updateExpenseFirebase,
  updateInvoiceFirebase,
} from '@/lib/firebase/app-data';
import { updateScanJobFields } from '@/lib/firebase/firestore-repository';
import { ScanJobRepository } from '@/lib/invoice-processing/repositories/scan-job-repository';
import {
  createFirestoreTaxSession,
  findOpenFirestoreTaxSession,
  getFirestoreTaxSessionById,
  listFirestoreTaxSessions,
  updateFirestoreTaxSession,
} from '@/lib/session/firestore-tax-session-store';
import type { TaxSession, TaxSessionStatus } from '@/lib/types/domain';
import {
  InvalidSessionTransitionError,
  SessionAccessDeniedError,
  SessionNotFoundError,
  SessionStatusNotSupportedError,
} from '@/lib/session/session-errors';
import { canTransitionSessionStatus } from '@/lib/session/session-status-policy';
import { getBimonthlyPeriod } from '@/lib/vat/calculator';

type SupportedAttachableEntity = 'invoice' | 'expense' | 'scanJob';

interface TaxSessionStore {
  createFirestoreTaxSession: typeof createFirestoreTaxSession;
  findOpenFirestoreTaxSession: typeof findOpenFirestoreTaxSession;
  getFirestoreTaxSessionById: typeof getFirestoreTaxSessionById;
  listFirestoreTaxSessions: typeof listFirestoreTaxSessions;
  updateFirestoreTaxSession: typeof updateFirestoreTaxSession;
}

const defaultTaxSessionStore: TaxSessionStore = {
  createFirestoreTaxSession,
  findOpenFirestoreTaxSession,
  getFirestoreTaxSessionById,
  listFirestoreTaxSessions,
  updateFirestoreTaxSession,
};

let taxSessionStore: TaxSessionStore = defaultTaxSessionStore;

export function setTaxSessionStoreForTests(overrides: Partial<TaxSessionStore>) {
  taxSessionStore = { ...defaultTaxSessionStore, ...overrides };
  return () => {
    taxSessionStore = defaultTaxSessionStore;
  };
}

export interface TaxSessionOwnership {
  userId: string;
  businessId: string;
}

export interface EnsureTaxSessionOptions {
  taxSessionId?: string;
  supportedStatuses?: TaxSessionStatus[];
}

function buildPeriodBounds(now: Date, reportingPeriod?: string | null) {
  const periodType = reportingPeriod === 'monthly' ? 'monthly' : 'bimonthly';
  const startMonth =
    periodType === 'bimonthly'
      ? now.getUTCMonth() - (now.getUTCMonth() % 2)
      : now.getUTCMonth();
  const monthCount = periodType === 'bimonthly' ? 2 : 1;
  const periodStart = new Date(Date.UTC(now.getUTCFullYear(), startMonth, 1));
  const periodEnd = new Date(Date.UTC(now.getUTCFullYear(), startMonth + monthCount, 1));

  return { taxYear: now.getUTCFullYear(), periodType, periodStart, periodEnd };
}

export function resolveTaxSessionOwnership(context: Pick<TaxContext, 'userId' | 'business'>): TaxSessionOwnership {
  return {
    userId: context.userId,
    businessId: context.business.businessId || context.userId,
  };
}

function isSupportedStatus(
  session: Pick<TaxSession, 'status'>,
  supportedStatuses: TaxSessionStatus[] | undefined,
) {
  if (!supportedStatuses?.length) return true;
  return supportedStatuses.includes(session.status);
}

export async function listTaxSessionsForContext(
  context: Pick<TaxContext, 'userId' | 'business'>,
): Promise<TaxSession[]> {
  return (await taxSessionStore.listFirestoreTaxSessions(context.userId)) as TaxSession[];
}

export async function assertTaxSessionAccess(params: {
  context: Pick<TaxContext, 'userId' | 'business'>;
  taxSessionId: string;
  supportedStatuses?: TaxSessionStatus[];
}) {
  const { context, taxSessionId, supportedStatuses } = params;
  const ownership = resolveTaxSessionOwnership(context);
  const session = await taxSessionStore.getFirestoreTaxSessionById(ownership.userId, taxSessionId);

  if (!session) throw new SessionNotFoundError();

  if (session.userId !== ownership.userId || session.businessId !== ownership.businessId) {
    throw new SessionAccessDeniedError();
  }

  if (!isSupportedStatus(session, supportedStatuses)) {
    throw new SessionStatusNotSupportedError(
      `Tax session status "${session.status}" is not supported for this operation`,
    );
  }

  return session;
}

export async function getTaxSessionByIdForContext(
  context: Pick<TaxContext, 'userId' | 'business'>,
  taxSessionId: string,
  supportedStatuses?: TaxSessionStatus[],
): Promise<TaxSession> {
  return assertTaxSessionAccess({ context, taxSessionId, supportedStatuses }) as Promise<TaxSession>;
}

export async function findOpenTaxSessionForContext(
  context: Pick<TaxContext, 'userId' | 'business'>,
): Promise<TaxSession | null> {
  const ownership = resolveTaxSessionOwnership(context);
  return (await taxSessionStore.findOpenFirestoreTaxSession(ownership.userId)) as TaxSession | null;
}

export async function ensureOpenTaxSessionForContext(
  context: Pick<TaxContext, 'userId' | 'business'>,
  options: EnsureTaxSessionOptions = {},
  now: Date = new Date(),
): Promise<TaxSession> {
  if (options.taxSessionId) {
    return getTaxSessionByIdForContext(context, options.taxSessionId, options.supportedStatuses);
  }

  const existing = await findOpenTaxSessionForContext(context);
  if (existing) {
    if (!isSupportedStatus(existing, options.supportedStatuses)) {
      throw new SessionStatusNotSupportedError(
        `Tax session status "${existing.status}" is not supported for this operation`,
      );
    }
    return existing;
  }

  const ownership = resolveTaxSessionOwnership(context);
  const { taxYear, periodType, periodStart, periodEnd } = buildPeriodBounds(
    now,
    context.business.reportingPeriod,
  );

  return (await taxSessionStore.createFirestoreTaxSession({
    userId: ownership.userId,
    businessId: ownership.businessId,
    taxYear,
    periodType,
    periodStart,
    periodEnd,
    status: 'open',
  })) as TaxSession;
}

export async function attachEntityToTaxSession(params: {
  entityType: SupportedAttachableEntity;
  entityId: string;
  taxSessionId: string;
  userId: string;
}) {
  const { entityType, entityId, taxSessionId, userId } = params;

  switch (entityType) {
    case 'invoice':
      return updateInvoiceFirebase(userId, entityId, { taxSessionId });
    case 'expense':
      return updateExpenseFirebase(userId, entityId, { taxSessionId });
    case 'scanJob':
      return updateScanJobFields(userId, entityId, { taxSessionId });
    default: {
      const exhaustiveCheck: never = entityType;
      throw new Error(`Unsupported entity type: ${String(exhaustiveCheck)}`);
    }
  }
}

export async function updateTaxSessionStatusForContext(
  context: Pick<TaxContext, 'userId' | 'business'>,
  taxSessionId: string,
  status: TaxSessionStatus,
) {
  const session = await assertTaxSessionAccess({ context, taxSessionId });
  if (!canTransitionSessionStatus(session.status, status)) {
    throw new InvalidSessionTransitionError(session.status, status);
  }
  const now = new Date();

  return taxSessionStore.updateFirestoreTaxSession(context.userId, taxSessionId, {
    status,
    lockedAt: status === 'locked' ? now : status === 'open' ? null : session.lockedAt,
    closedAt: status === 'closed' ? now : status === 'open' ? null : session.closedAt,
  }, { expectedStatus: session.status });
}

// ── Draft / approval flow (auto-drafted VAT report with human approval) ──────

/** Derives the VAT reporting period string for a session (e.g. "2026-01-02"). */
export function sessionVatPeriod(session: Pick<TaxSession, 'periodStart'>): string {
  return getBimonthlyPeriod(new Date(session.periodStart));
}

/**
 * System transition: open → draft_ready, recording the auto-drafted snapshot.
 */
export async function markDraftReady(
  context: Pick<TaxContext, 'userId' | 'business'>,
  taxSessionId: string,
  snapshotId: string,
) {
  const session = await assertTaxSessionAccess({ context, taxSessionId });
  if (!canTransitionSessionStatus(session.status, 'draft_ready')) {
    throw new InvalidSessionTransitionError(session.status, 'draft_ready');
  }
  return taxSessionStore.updateFirestoreTaxSession(context.userId, taxSessionId, {
    status: 'draft_ready',
    draftSnapshotId: snapshotId,
  }, { expectedStatus: session.status });
}

/**
 * User transition: draft_ready → approved → locked (single write).
 * Regenerates a fresh immutable snapshot at approval time so the approved
 * report reflects any recategorizations made during review.
 */
export async function approveSession(
  context: Pick<TaxContext, 'userId' | 'business'>,
  taxSessionId: string,
  regenerateSnapshot?: (session: TaxSession) => Promise<string>,
): Promise<{ snapshot_id: string; approved_at: string }> {
  const session = await assertTaxSessionAccess({ context, taxSessionId });
  if (!canTransitionSessionStatus(session.status, 'approved')) {
    throw new InvalidSessionTransitionError(session.status, 'approved');
  }

  const snapshotId = regenerateSnapshot
    ? await regenerateSnapshot(session as TaxSession)
    : await (async () => {
        const { generateVatReport } = await import('@/lib/vat/service');
        const result = await generateVatReport(
          context.userId,
          sessionVatPeriod(session as TaxSession),
          0,
          { taxSessionId },
        );
        return result.snapshotId;
      })();

  const approvedAt = new Date();
  // Precondition on the pre-snapshot status: if the session was reopened or
  // approved concurrently while the snapshot was generating, this write aborts
  // (the generated snapshot stays behind as an immutable orphan draft).
  await taxSessionStore.updateFirestoreTaxSession(context.userId, taxSessionId, {
    status: 'locked',
    lockedAt: approvedAt,
    approvedAt,
    approvedSnapshotId: snapshotId,
  }, { expectedStatus: session.status });

  return { snapshot_id: snapshotId, approved_at: approvedAt.toISOString() };
}

/**
 * User transition back to open (from draft_ready or locked) to edit documents
 * or recategorize. Share handling (revocation) is enforced by the API layer.
 */
export async function reopenSession(
  context: Pick<TaxContext, 'userId' | 'business'>,
  taxSessionId: string,
) {
  const session = await assertTaxSessionAccess({ context, taxSessionId });
  if (!canTransitionSessionStatus(session.status, 'open')) {
    throw new InvalidSessionTransitionError(session.status, 'open');
  }
  return taxSessionStore.updateFirestoreTaxSession(context.userId, taxSessionId, {
    status: 'open',
    lockedAt: null,
    approvedAt: null,
    approvedSnapshotId: null,
  }, { expectedStatus: session.status });
}

export async function itemBelongsToTaxSession(
  context: Pick<TaxContext, 'userId' | 'business'>,
  taxSessionId: string,
  itemId: string,
): Promise<boolean> {
  const parsed = itemId.split(':');
  if (parsed.length !== 2) return false;
  const [kind, entityId] = parsed;
  const session = await taxSessionStore.getFirestoreTaxSessionById(context.userId, taxSessionId);
  if (!session) return false;

  if (kind === 'invoice') {
    const invoice = await getInvoiceFirebase(context.userId, entityId);
    return Boolean(
      invoice &&
        ((invoice.taxSessionId as string | null) === taxSessionId ||
          (!invoice.taxSessionId && session.status === 'open')),
    );
  }

  if (kind === 'expense') {
    const expense = await getExpenseFirebase(context.userId, entityId);
    return Boolean(
      expense &&
        ((expense.taxSessionId as string | null) === taxSessionId ||
          (!expense.taxSessionId && session.status === 'open')),
    );
  }

  if (kind === 'scanJob') {
    const scanJob = await new ScanJobRepository().getById(context.userId, entityId);
    return Boolean(
      scanJob &&
        (((scanJob as unknown as { taxSessionId?: string | null }).taxSessionId) === taxSessionId ||
          (!((scanJob as unknown as { taxSessionId?: string | null }).taxSessionId) &&
            session.status === 'open')),
    );
  }

  return false;
}
