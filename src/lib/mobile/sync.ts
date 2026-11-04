import {
  getExpenseFirebase,
  getInvoiceFirebase,
  getSettingsFirebase,
  listDeletedRecordsSince,
  softDeleteExpenseFirebase,
  softDeleteInvoiceFirebase,
  upsertSettingsFirebase,
} from '@/lib/firebase/app-data';
import { getFirebaseAdminFirestore } from '@/lib/firebase/admin';
import { normalizeInvoiceRecord, normalizeExpenseRecord } from '@/lib/firebase/shared';
import { resolveExistingAccountingRecord } from './identity-resolver';
import { isVatTripleConsistent } from '@/lib/vat/vat-math';
import { REVIEW_REASON, canonicalReviewReason } from '@/lib/review/review-reason-codes';
import { listTaxSessionsForContext } from '@/lib/session/tax-session-service';
import { createExpense, updateExpense } from '@/lib/services/expense.service';
import { createInvoice, updateInvoice } from '@/lib/services/invoice.service';
import { toMobileExpense, toMobileInvoice, toMobileTaxSession } from './sync-dto';
import {
  decodeCursor,
  encodeCursor,
  filterSortAndPageRecords,
  MobileSyncInputError,
  parseSince,
} from './sync-pagination';
import {
  MobileEntity,
  MobileSyncPushInput,
  MobileSyncRecord,
  mobileSyncRecordSchema,
  mobileSyncPushSchema,
} from './sync-schemas';

export {
  MobileSyncInputError,
  decodeCursor,
  encodeCursor,
  filterSortAndPageRecords,
  parseSince,
} from './sync-pagination';
export {
  mobileDeletedIdsSchema,
  mobileEntitySchema,
  mobileExpenseSchema,
  mobileInvoiceSchema,
  mobileProfileSchema,
  mobilePullEntitySchema,
  mobileSyncPushResponseSchema,
  mobileSyncPushResultSchema,
  mobileSyncPushSchema,
  mobileSyncRecordSchema,
  mobileTaxSessionSchema,
  mobileTombstoneRecordSchema,
  paginatedPullSchema,
} from './sync-schemas';

type MobileUser = {
  id: string;
  name?: string | null;
  email?: string | null;
};

type ExistingRecord = {
  id: string;
  kind: 'invoice' | 'expense';
  record: Record<string, unknown> | null;
  matchReason?: string;
  confidence?: number;
};

export type PaginatedEntity = MobileEntity;

export interface PaginatedPullParams {
  entity: PaginatedEntity;
  since?: string | null;
  cursor?: string | null;
  limit: number;
}

export interface PaginatedPullResult {
  entity: PaginatedEntity;
  data: Record<string, unknown>[];
  nextCursor: string | null;
  hasMore: boolean;
  totalCount: number;
  pulledAt: string;
}

export function createServerPullWatermark(now: Date = new Date()): string {
  return now.toISOString();
}

function parsePullBoundary(boundary: string): Date {
  const date = new Date(boundary);
  if (Number.isNaN(date.getTime())) {
    throw new MobileSyncInputError('INVALID_CURSOR', 'Invalid pull boundary');
  }
  return date;
}

function taxContext(user: MobileUser) {
  return { userId: user.id, business: { businessId: user.id, country: 'IL' as const } };
}

function recordDate(value?: string | null) {
  return value || new Date().toISOString();
}

export function computeMobileAiStatus(record: MobileSyncRecord): {
  aiStatus: string;
  needsReview: boolean;
  validationNotes: string;
  reviewReasons: string[];
} {
  // Canonicalize incoming reasons so legacy sentences and device codes dedupe
  // against the codes added below instead of accumulating duplicates.
  const reviewReasons = new Set<string>((record.reviewReasons ?? []).map(canonicalReviewReason));
  if (!record.totalAmount || record.totalAmount <= 0) reviewReasons.add(REVIEW_REASON.missingTotalAmount);
  if (!record.invoiceNumber?.trim()) reviewReasons.add(REVIEW_REASON.missingInvoiceNumber);
  if (!record.checksum?.trim()) reviewReasons.add(REVIEW_REASON.missingSourceFile);
  if (!record.supplierTaxId?.trim() && !record.customerTaxId?.trim()) reviewReasons.add(REVIEW_REASON.missingTaxId);
  if (!isVatTripleConsistent(Number(record.subtotal || 0), Number(record.vatAmount || 0), Number(record.totalAmount || 0))) {
    reviewReasons.add(REVIEW_REASON.vatTotalMismatch);
  }
  if (record.businessRelevance === 'personal') reviewReasons.add(REVIEW_REASON.personalExpense);
  if (!record.kind) reviewReasons.add(REVIEW_REASON.uncertainClassification);

  const mergedReasons = Array.from(reviewReasons);
  const explicitNotes = record.validationNotes?.trim();
  const needsReview = record.needsReview === true || mergedReasons.length > 0;
  return {
    aiStatus: needsReview ? 'NEEDS_REVIEW' : 'PROCESSED',
    needsReview,
    validationNotes: explicitNotes || mergedReasons.join('; '),
    reviewReasons: mergedReasons,
  };
}

function invoicePayload(record: MobileSyncRecord) {
  const { aiStatus, needsReview, validationNotes, reviewReasons } = computeMobileAiStatus(record);
  return {
    senderName: record.counterpartyName || record.title || 'VEGA',
    senderEmail: '',
    amount: record.subtotal,
    vat: record.vatAmount,
    totalAmount: record.totalAmount,
    withholdingTax: null,
    date: recordDate(record.date),
    period: recordDate(record.date).slice(0, 7),
    category: record.category,
    aiStatus,
    needsReview,
    validationNotes: validationNotes || undefined,
    reviewReasons: reviewReasons.length > 0 ? reviewReasons : undefined,
    invoiceNumber: record.invoiceNumber,
    senderTaxId: record.supplierTaxId ?? record.customerTaxId ?? null,
    currency: record.currency,
    taxSessionId: record.taxSessionId,
    mobileExternalId: record.localId,
    sourceExternalId: `vega:${record.localId}`,
    fileChecksum: record.checksum,
    documentType: record.documentType,
    businessRelevance: record.businessRelevance,
    extractionVersion: record.extractionVersion,
    vatPeriod: record.vatPeriod ?? undefined,
    reportingPeriod: record.reportingPeriod ?? undefined,
    notTaxRelevant: Boolean(record.excludedAt),
    exclusionReason: record.exclusionReason ?? null,
    exclusionNote: record.exclusionNote ?? null,
    excludedAt: record.excludedAt ? new Date(record.excludedAt) : null,
    relatedFiles: record.relatedFiles ?? undefined,
  };
}

function expensePayload(record: MobileSyncRecord) {
  const { aiStatus, needsReview, validationNotes, reviewReasons } = computeMobileAiStatus(record);
  return {
    description: record.title || record.counterpartyName || 'VEGA expense',
    amount: record.subtotal,
    vat: record.vatAmount,
    totalAmount: record.totalAmount,
    withholdingTax: null,
    date: recordDate(record.date),
    category: record.category,
    aiStatus,
    needsReview,
    validationNotes: validationNotes || undefined,
    reviewReasons: reviewReasons.length > 0 ? reviewReasons : undefined,
    invoiceNumber: record.invoiceNumber,
    supplierTaxId: record.supplierTaxId ?? record.customerTaxId ?? null,
    currency: record.currency,
    taxSessionId: record.taxSessionId,
    mobileExternalId: record.localId,
    sourceExternalId: `vega:${record.localId}`,
    fileChecksum: record.checksum,
    documentType: record.documentType,
    businessRelevance: record.businessRelevance,
    extractionVersion: record.extractionVersion,
    vatPeriod: record.vatPeriod ?? undefined,
    reportingPeriod: record.reportingPeriod ?? undefined,
    notTaxRelevant: Boolean(record.excludedAt),
    exclusionReason: record.exclusionReason ?? null,
    exclusionNote: record.exclusionNote ?? null,
    excludedAt: record.excludedAt ? new Date(record.excludedAt) : null,
    relatedFiles: record.relatedFiles ?? undefined,
  };
}

function parseRecordUpdatedAt(record: MobileSyncRecord): Date {
  const updatedAt = record.updatedAt ? new Date(record.updatedAt) : new Date();
  return Number.isNaN(updatedAt.getTime()) ? new Date() : updatedAt;
}

function isIncomingOlder(record: Pick<MobileSyncRecord, 'updatedAt'>, existing: Record<string, unknown> | null | undefined): boolean {
  if (!existing?.updatedAt || !record.updatedAt) return false;
  const incomingUpdatedAt = new Date(record.updatedAt);
  const existingUpdatedAt = new Date(String(existing.updatedAt));
  if (Number.isNaN(incomingUpdatedAt.getTime()) || Number.isNaN(existingUpdatedAt.getTime())) return false;
  return incomingUpdatedAt.getTime() < existingUpdatedAt.getTime();
}

export type SyncPushDecision =
  | { action: 'skip'; status: 'skipped_checksum_conflict' | 'skipped_deleted_on_server' | 'skipped_older_than_server' | 'skipped_not_found' }
  | { action: 'soft_delete' }
  | { action: 'ack_delete' }
  | { action: 'create' }
  | { action: 'update' };

/**
 * Pure conflict-resolution policy for one pushed record. Wire statuses are
 * unchanged; the iOS SyncEngine switches on them (see SyncEngine.pushPending).
 *
 * Precedence: kind conflict → server tombstone wins → server newer wins →
 * delete handling → create/update.
 */
export function decideSyncPushAction(
  record: Pick<MobileSyncRecord, 'kind' | 'isDeleted' | 'updatedAt'>,
  existing: Pick<ExistingRecord, 'kind' | 'record'> | null,
): SyncPushDecision {
  if (existing && existing.kind !== record.kind) {
    return { action: 'skip', status: 'skipped_checksum_conflict' };
  }
  if (existing?.record?.isDeleted === true && !record.isDeleted) {
    return { action: 'skip', status: 'skipped_deleted_on_server' };
  }
  if (existing?.record && isIncomingOlder(record, existing.record)) {
    return { action: 'skip', status: 'skipped_older_than_server' };
  }
  if (record.isDeleted) {
    if (!existing) return { action: 'skip', status: 'skipped_not_found' };
    return existing.record?.isDeleted === true ? { action: 'ack_delete' } : { action: 'soft_delete' };
  }
  return existing ? { action: 'update' } : { action: 'create' };
}

function changedAfter(sinceDate: Date | null) {
  return (row: Record<string, unknown>) => {
    if (!sinceDate) return true;
    const updatedAt = row.updatedAt ?? row.createdAt ?? row.date;
    if (!updatedAt) return true;
    return new Date(String(updatedAt)).getTime() >= sinceDate.getTime();
  };
}

/**
 * Load a page of invoice or expense rows directly from Firestore,
 * pushing the `since` filter and cursor-based pagination to the database.
 *
 * This replaces the old `loadRows()` which fetched up to 100,000 records
 * into memory and then filtered/paginated in JavaScript.
 *
 * Relies on the composite index: [isDeleted ASC, updatedAt ASC] which is
 * defined in firestore.indexes.json.
 */
async function loadRowsFirestoreNative(
  user: MobileUser,
  entity: 'invoices' | 'expenses',
  sinceDate: Date | null,
  cursorData: { updatedAt: string; id: string } | null,
  boundaryDate: Date,
  boundary: string,
  limit: number,
): Promise<{ rows: Record<string, unknown>[]; totalCount: number; hasMore: boolean; nextCursor: string | null }> {
  const firestore = getFirebaseAdminFirestore();
  if (!firestore) {
    throw new Error('Firestore Admin is required for mobile sync pagination');
  }

  const col = firestore.collection('users').doc(user.id).collection(entity);

  // Build the filtered query — push since to Firestore
  let q: FirebaseFirestore.Query = col.where('isDeleted', '==', false);
  if (sinceDate && !Number.isNaN(sinceDate.getTime())) {
    q = q.where('updatedAt', '>', sinceDate);
  }
  q = q.where('updatedAt', '<=', boundaryDate);
  q = q.orderBy('updatedAt', 'asc').orderBy('__name__', 'asc');

  // Apply cursor if present
  if (cursorData) {
    const cursorTs = new Date(cursorData.updatedAt);
    q = q.startAfter(cursorTs, cursorData.id);
  }

  // Fetch one extra to detect hasMore
  const [pageSnap, countSnap] = await Promise.all([
    q.limit(limit + 1).get(),
    // totalCount: count of the full filtered set (without the cursor offset)
    (() => {
      let countQ: FirebaseFirestore.Query = col.where('isDeleted', '==', false);
      if (sinceDate && !Number.isNaN(sinceDate.getTime())) {
        countQ = countQ.where('updatedAt', '>', sinceDate);
      }
      countQ = countQ.where('updatedAt', '<=', boundaryDate);
      return countQ.count().get();
    })(),
  ]);

  const hasMore = pageSnap.docs.length > limit;
  const docs = hasMore ? pageSnap.docs.slice(0, limit) : pageSnap.docs;
  const totalCount = countSnap.data().count;

  const normalize = entity === 'invoices' ? normalizeInvoiceRecord : normalizeExpenseRecord;
  const rows = docs.map((doc) => {
    const data = { id: doc.id, ...doc.data() };
    return normalize(data) as Record<string, unknown>;
  });

  const lastDoc = docs[docs.length - 1];
  let nextCursor: string | null = null;
  if (hasMore && lastDoc) {
    const lastData = lastDoc.data();
    const lastUpdatedAt = lastData.updatedAt?.toDate
      ? lastData.updatedAt.toDate().toISOString()
      : new Date(lastData.updatedAt ?? Date.now()).toISOString();
    nextCursor = encodeCursor(lastUpdatedAt, lastDoc.id, boundary);
  }

  return { rows, totalCount, hasMore, nextCursor };
}

function toMobileRows(entity: MobileEntity, rows: Record<string, unknown>[]) {
  if (entity === 'sessions') return rows.map(toMobileTaxSession);
  if (entity === 'invoices') return rows.map(toMobileInvoice);
  return rows.map(toMobileExpense);
}

/**
 * Legacy bulk-pull (used by GET /api/mobile/sync/pull).
 * Now uses Firestore-native filtering when possible.
 * Marked deprecated — iOS should use pull-v2 (buildPaginatedPull) instead.
 *
 * @deprecated Use buildPaginatedPull with pull-v2 endpoint.
 */
export async function buildMobileSyncPull(user: MobileUser, since?: string | null) {
  const sinceDate = parseSince(since);
  const pulledAt = createServerPullWatermark();
  const boundaryDate = parsePullBoundary(pulledAt);

  // Use Firestore-native queries with a practical cap instead of 100K in-memory load
  const LEGACY_PULL_CAP = 500;
  const [settings, sessions, invResult, expResult, deletedInvoicesRecords, deletedExpensesRecords] = await Promise.all([
    getSettingsFirebase(user.id),
    listTaxSessionsForContext(taxContext(user)),
    loadRowsFirestoreNative(user, 'invoices', sinceDate, null, boundaryDate, pulledAt, LEGACY_PULL_CAP),
    loadRowsFirestoreNative(user, 'expenses', sinceDate, null, boundaryDate, pulledAt, LEGACY_PULL_CAP),
    listDeletedRecordsSince(user.id, 'invoices', sinceDate),
    listDeletedRecordsSince(user.id, 'expenses', sinceDate),
  ]);

  const includeChanged = changedAfter(sinceDate);

  return {
    pulledAt,
    user,
    profile: settings,
    taxSessions: (sessions as unknown as Record<string, unknown>[]).filter(includeChanged).map(toMobileTaxSession),
    invoices: invResult.rows.map(toMobileInvoice),
    expenses: expResult.rows.map(toMobileExpense),
    deletedIds: {
      invoices: deletedInvoicesRecords.map(r => r.id),
      expenses: deletedExpensesRecords.map(r => r.id),
    },
    reports: {
      invoiceCount: invResult.totalCount,
      expenseCount: expResult.totalCount,
    },
  };
}

export async function buildPaginatedPull(user: MobileUser, params: PaginatedPullParams): Promise<PaginatedPullResult> {
  const sinceDate = parseSince(params.since);
  const cursorData = decodeCursor(params.cursor);
  const pulledAt = cursorData?.pullStartedAt ?? createServerPullWatermark();
  const boundaryDate = parsePullBoundary(pulledAt);

  if (params.entity === 'sessions') {
    // Sessions are small enough to load in-memory; no Firestore-native path needed
    const allRows = await listTaxSessionsForContext(taxContext(user)).then(
      (rows) => rows as unknown as Record<string, unknown>[],
    );
    const { page, nextCursor, hasMore, totalCount } = filterSortAndPageRecords(allRows, {
      sinceDate,
      cursorData,
      limit: params.limit,
      boundaryDate,
      boundary: pulledAt,
    });
    return {
      entity: params.entity,
      data: toMobileRows(params.entity, page),
      nextCursor,
      hasMore,
      totalCount,
      pulledAt,
    };
  }

  // invoices | expenses — use Firestore-native pagination
  const { rows, totalCount, hasMore, nextCursor } = await loadRowsFirestoreNative(
    user,
    params.entity,
    sinceDate,
    cursorData,
    boundaryDate,
    pulledAt,
    params.limit,
  );

  return {
    entity: params.entity,
    data: toMobileRows(params.entity, rows),
    nextCursor,
    hasMore,
    totalCount,
    pulledAt,
  };
}

export async function buildDeletedIdsPull(user: MobileUser, since?: string | null) {
  const sinceDate = parseSince(since);
  const pulledAt = createServerPullWatermark();
  const [deletedInvoices, deletedExpenses] = await Promise.all([
    listDeletedRecordsSince(user.id, 'invoices', sinceDate),
    listDeletedRecordsSince(user.id, 'expenses', sinceDate),
  ]);
  return {
    invoices: deletedInvoices.map(r => r.id),
    expenses: deletedExpenses.map(r => r.id),
    // Enriched tombstone records for fallback client-side matching by sourceExternalId / fileChecksum
    tombstones: {
      invoices: deletedInvoices,
      expenses: deletedExpenses,
    },
    pulledAt,
  };
}

async function resolveExistingRecord(user: MobileUser, record: MobileSyncRecord): Promise<ExistingRecord | null> {
  const result = await resolveExistingAccountingRecord({
    userId: user.id,
    kind: record.kind,
    remoteId: record.remoteId,
    mobileExternalId: record.localId,
    fileChecksum: record.checksum,
    invoiceNumber: record.invoiceNumber,
  });

  if (!result.found || !result.recordId) return null;

  // Reject low-confidence statistical matches to prevent silently merging
  // unrelated records. Threshold: 0.80. Matches below this (e.g. date+amount
  // fuzzy at 0.65) are treated as new records; a dataRepairIssue can surface
  // the near-match for human review in a future pass.
  const CONFIDENCE_THRESHOLD = 0.80;
  if ((result.confidence ?? 1) < CONFIDENCE_THRESHOLD) {
    console.info(
      `[sync] Low-confidence match (${result.confidence}) for localId=${record.localId} via ${result.matchReason} — treating as new record`,
    );
    return null;
  }

  const kind = result.recordType ?? record.kind;
  const existing = kind === 'invoice'
    ? await getInvoiceFirebase(user.id, result.recordId)
    : await getExpenseFirebase(user.id, result.recordId);

  return { id: result.recordId, kind, record: existing, matchReason: result.matchReason, confidence: result.confidence };
}

async function softDeleteResolved(user: MobileUser, existing: ExistingRecord, deletedAt: Date) {
  if (existing.kind === 'invoice') {
    return softDeleteInvoiceFirebase(user.id, existing.id, deletedAt);
  }
  return softDeleteExpenseFirebase(user.id, existing.id, deletedAt);
}

export async function applyMobileSyncPush(user: MobileUser, input: MobileSyncPushInput) {
  if (input.profile) {
    await upsertSettingsFirebase(user.id, {
      businessName: input.profile.businessName ?? undefined,
      userName: input.profile.ownerName ?? undefined,
      taxId: input.profile.taxId ?? undefined,
      mobileUpdatedAt: input.profile.updatedAt ?? new Date().toISOString(),
    });
  }

  const allSessions = input.records.some((r) => !r.taxSessionId && r.date)
    ? await listTaxSessionsForContext(taxContext(user))
    : [];
  const openSession = allSessions.find((s) => (s as { status?: string }).status === 'open');

  // Phase 1: Parse + resolve all existing records in parallel (reads are independent).
  // Writes remain sequential below to preserve deterministic accounting order.
  const parsedAndResolved = await Promise.all(
    input.records.map(async (record) => {
      const parsedRecord = mobileSyncRecordSchema.parse(record);
      const existing = await resolveExistingRecord(user, parsedRecord);
      return { parsedRecord, existing };
    }),
  );

  const results = [];
  for (const { parsedRecord, existing } of parsedAndResolved) {
    // Wrap each record write in try-catch so a single failure doesn't abort the batch.
    // The client receives per-record status and can retry only failed records.
    try {
      const decision = decideSyncPushAction(parsedRecord, existing);

      if (decision.action === 'skip') {
        results.push({
          localId: parsedRecord.localId,
          kind: parsedRecord.kind,
          remoteId: decision.status === 'skipped_checksum_conflict' || decision.status === 'skipped_not_found' ? null : existing?.id ?? null,
          status: decision.status,
        });
        continue;
      }

      if (decision.action === 'soft_delete' || decision.action === 'ack_delete') {
        if (decision.action === 'soft_delete' && existing) {
          await softDeleteResolved(user, existing, parseRecordUpdatedAt(parsedRecord));
        }
        results.push({ localId: parsedRecord.localId, kind: parsedRecord.kind, remoteId: existing?.id ?? null, status: 'deleted_synced' });
        continue;
      }

      let resolvedTaxSessionId = parsedRecord.taxSessionId ?? null;
      if (!resolvedTaxSessionId && parsedRecord.date && openSession) {
        resolvedTaxSessionId = openSession.id;
      }

      const recordWithSession = { ...parsedRecord, taxSessionId: resolvedTaxSessionId };

      if (parsedRecord.kind === 'invoice') {
        const saved = existing
          ? await updateInvoice({ userId: user.id }, existing.id, invoicePayload(recordWithSession))
          : await createInvoice({ userId: user.id }, invoicePayload(recordWithSession));
        results.push({ localId: parsedRecord.localId, kind: parsedRecord.kind, remoteId: saved?.id ?? existing?.id ?? null, status: 'synced', taxSessionId: resolvedTaxSessionId ?? undefined });
        continue;
      }

      const saved = existing
        ? await updateExpense({ userId: user.id }, existing.id, expensePayload(recordWithSession))
        : await createExpense({ userId: user.id }, expensePayload(recordWithSession));
      results.push({ localId: parsedRecord.localId, kind: parsedRecord.kind, remoteId: saved?.id ?? existing?.id ?? null, status: 'synced', taxSessionId: resolvedTaxSessionId ?? undefined });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      console.error(`[applyMobileSyncPush] Failed to sync record ${parsedRecord.localId}:`, err);
      results.push({
        localId: parsedRecord.localId,
        kind: parsedRecord.kind,
        remoteId: null,
        status: 'failed',
        error: message,
      });
    }
  }

  return {
    syncedAt: new Date().toISOString(),
    results,
  };
}
