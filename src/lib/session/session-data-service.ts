import {
  findLatestScanJobForLinkedRecord,
  listAllExpenseDocsForUser,
  listAllInvoiceDocsForUser,
  listAllScanJobDocsForUser,
} from '@/lib/firebase/firestore-repository';
import { listReviewQueue } from '@/lib/product/state';
import { isSoftDeletedRecord } from '@/lib/records/soft-delete';
import { getFirestoreTaxSessionById } from '@/lib/session/firestore-tax-session-store';
import { toCanonicalScanJobStatus } from '@/lib/documents/document-status';
import { isActiveAccountingRecord, isActiveSessionScanJob } from '@/lib/session/session-document-visibility';
import type {
  AgentRunStatus,
  AgentType,
  ScanJobStatus,
  TaxSessionStatus,
  ToolRunStatus,
  ToolType,
} from '@/lib/types/domain';

export interface SessionDocumentCounts {
  invoices: number;
  expenses: number;
  scanJobs: number;
}

export async function getSessionDocumentCounts(
  userId: string,
  taxSessionId: string,
): Promise<SessionDocumentCounts> {
  const scoped = await getScopedFirestoreData(userId, taxSessionId);
  return {
    invoices: scoped.invoices.length,
    expenses: scoped.expenses.length,
    scanJobs: scoped.scanJobs.length,
  };
}

export interface SessionInvoice {
  id: string;
  senderName: string;
  amount: number;
  vat: number;
  totalAmount: number;
  date: Date;
  invoiceNumber: string | null;
  currency: string | null;
  aiStatus: string | null;
}

export interface SessionExpense {
  id: string;
  description: string;
  amount: number;
  vat: number;
  totalAmount: number;
  date: Date;
  invoiceNumber: string | null;
  currency: string | null;
  aiStatus: string | null;
}

export type SessionDocumentKind = 'invoice' | 'expense' | 'scanJob';

export interface SessionDocumentListItem {
  id: string;
  kind: SessionDocumentKind;
  entityId: string;
  title: string;
  subtitle: string | null;
  status: string | null;
  amount: number | null;
  vat: number | null;
  totalAmount: number | null;
  currency: string;
  documentDate: string | null;
  createdAt: string;
  sourceFileUrl: string | null;
  originalFileName: string | null;
  mimeType: string | null;
  taxSessionId: string;
  isDeleted: boolean;
}

export interface SessionReviewQueueItem {
  id: string;
  kind: SessionDocumentKind;
  entityId: string;
  title: string;
  subtitle: string;
  amount: number;
  aiStatus: string;
  issues: string[];
  createdAt: string;
  recordDate: string | null;
  currentCounterpartyName: string | null;
  currentAmount: number;
  currentVat: number;
  currentTotalAmount: number;
  currentInvoiceNumber: string | null;
  currentTaxId: string | null;
  currentCategory: string | null;
  currentCurrency: string;
  currentDocumentType: string | null;
  sourceFileUrl: string | null;
  originalFileName: string | null;
  mimeType: string | null;
  linkedScanJobId: string | null;
}

export interface SessionAgentRunListItem {
  id: string;
  agentType: AgentType;
  status: AgentRunStatus;
  error: string | null;
  rulesVersion: string | null;
  traceId: string | null;
  startedAt: string;
  completedAt: string | null;
  toolRuns: Array<{
    id: string;
    toolType: ToolType;
    status: ToolRunStatus;
    error: string | null;
    rulesVersion: string | null;
    traceId: string | null;
    startedAt: string;
    completedAt: string | null;
  }>;
}

export interface SessionImportStatus {
  totals: Record<ScanJobStatus, number>;
  total: number;
  active: number;
  needsReview: number;
  failed: number;
  latestScanJob: {
    id: string;
    status: ScanJobStatus;
    originalFileName: string | null;
    errorCode: string | null;
    errorMessage: string | null;
    startedAt: string | null;
    completedAt: string | null;
    createdAt: string;
    updatedAt: string;
  } | null;
  recentScanJobs: Array<{
    id: string;
    status: ScanJobStatus;
    source: string;
    originalFileName: string | null;
    mimeType: string | null;
    fileSize: number | null;
    errorCode: string | null;
    errorMessage: string | null;
    pipelineMeta?: Record<string, unknown> | null;
    startedAt: string | null;
    completedAt: string | null;
    createdAt: string;
    updatedAt: string;
  }>;
}

function isoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function iso(value: Date | string): string {
  return isoOrNull(value) ?? new Date(0).toISOString();
}

function numberOrNull(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function addIf(condition: boolean, message: string): string[] {
  return condition ? [message] : [];
}

type FirestoreDocRow = { id: string; data: Record<string, unknown> };

function isUnassignedToSession(data: Record<string, unknown>) {
  return !data.taxSessionId;
}

function matchesSession(
  data: Record<string, unknown>,
  taxSessionId: string,
  includeUnassigned: boolean,
) {
  return data.taxSessionId === taxSessionId || (includeUnassigned && isUnassignedToSession(data));
}


async function getScopedFirestoreData(userId: string, taxSessionId: string) {
  const session = await getFirestoreTaxSessionById(userId, taxSessionId);
  if (!session) {
    return {
      session: null,
      invoices: [] as FirestoreDocRow[],
      expenses: [] as FirestoreDocRow[],
      scanJobs: [] as FirestoreDocRow[],
    };
  }

  const includeUnassigned = session.status === 'open';
  const [invoiceDocs, expenseDocs, scanJobDocs] = await Promise.all([
    listAllInvoiceDocsForUser(userId),
    listAllExpenseDocsForUser(userId),
    listAllScanJobDocsForUser(userId),
  ]);

  const invoices = invoiceDocs.filter(
    (row) =>
      isActiveAccountingRecord(row.data) &&
      matchesSession(row.data, taxSessionId, includeUnassigned),
  );
  const expenses = expenseDocs.filter(
    (row) =>
      isActiveAccountingRecord(row.data) &&
      matchesSession(row.data, taxSessionId, includeUnassigned),
  );
  const scanJobs = scanJobDocs.filter(
    (row) => isActiveSessionScanJob(row.data) && matchesSession(row.data, taxSessionId, includeUnassigned),
  );

  return { session, invoices, expenses, scanJobs };
}

async function resolveInvoiceSourceFileUrl(userId: string, row: FirestoreDocRow) {
  const direct = typeof row.data.driveFileUrl === 'string' ? row.data.driveFileUrl : null;
  if (direct) return direct;
  const linked = await findLatestScanJobForLinkedRecord(userId, 'invoice', row.id);
  return typeof linked?.sourceFileUrl === 'string' ? linked.sourceFileUrl : null;
}

async function resolveExpenseSourceFileUrl(userId: string, row: FirestoreDocRow) {
  const direct =
    typeof row.data.imageUrl === 'string' && row.data.imageUrl.startsWith('http')
      ? row.data.imageUrl
      : null;
  if (direct) return direct;
  const linked = await findLatestScanJobForLinkedRecord(userId, 'expense', row.id);
  return typeof linked?.sourceFileUrl === 'string' ? linked.sourceFileUrl : null;
}

export async function listSessionInvoices(
  userId: string,
  taxSessionId: string,
  options: { limit?: number; offset?: number } = {},
): Promise<SessionInvoice[]> {
  const { limit = 50, offset = 0 } = options;
  const scoped = await getScopedFirestoreData(userId, taxSessionId);
  return scoped.invoices
    .sort(
      (a, b) =>
        new Date(String(b.data.date || b.data.createdAt || 0)).getTime() -
        new Date(String(a.data.date || a.data.createdAt || 0)).getTime(),
    )
    .slice(offset, offset + limit)
    .map((row) => ({
      id: row.id,
      senderName: String(row.data.senderName || 'Unknown'),
      amount: Number(row.data.amount || 0),
      vat: Number(row.data.vat || 0),
      totalAmount: Number(row.data.totalAmount || 0),
      date: new Date(String(row.data.date || row.data.createdAt || new Date().toISOString())),
      invoiceNumber: (row.data.invoiceNumber as string | null) ?? null,
      currency: (row.data.currency as string | null) ?? 'ILS',
      aiStatus: (row.data.aiStatus as string | null) ?? null,
    }));
}

export async function listSessionExpenses(
  userId: string,
  taxSessionId: string,
  options: { limit?: number; offset?: number } = {},
): Promise<SessionExpense[]> {
  const { limit = 50, offset = 0 } = options;
  const scoped = await getScopedFirestoreData(userId, taxSessionId);
  return scoped.expenses
    .sort(
      (a, b) =>
        new Date(String(b.data.date || b.data.createdAt || 0)).getTime() -
        new Date(String(a.data.date || a.data.createdAt || 0)).getTime(),
    )
    .slice(offset, offset + limit)
    .map((row) => ({
      id: row.id,
      description: String(row.data.description || 'Expense'),
      amount: Number(row.data.amount || 0),
      vat: Number(row.data.vat || 0),
      totalAmount: Number(row.data.totalAmount || 0),
      date: new Date(String(row.data.date || row.data.createdAt || new Date().toISOString())),
      invoiceNumber: (row.data.invoiceNumber as string | null) ?? null,
      currency: (row.data.currency as string | null) ?? 'ILS',
      aiStatus: (row.data.aiStatus as string | null) ?? null,
    }));
}

export async function getSessionStatus(
  userId: string,
  taxSessionId: string,
): Promise<TaxSessionStatus | null> {
  const session = await getFirestoreTaxSessionById(userId, taxSessionId);
  return session?.status ?? null;
}

export async function listSessionDocuments(
  userId: string,
  taxSessionId: string,
  options: { limit?: number; offset?: number } = {},
): Promise<SessionDocumentListItem[]> {
  const { limit = 100, offset = 0 } = options;
  const take = Math.min(Math.max(limit, 1), 250);
  const skip = Math.max(offset, 0);
  const perKindTake = take + skip;

  const scoped = await getScopedFirestoreData(userId, taxSessionId);
  const [invoiceItems, expenseItems] = await Promise.all([
    Promise.all(
      scoped.invoices.map(async (row) => ({
          id: `invoice:${row.id}`,
          kind: 'invoice' as const,
          entityId: row.id,
          title: String(row.data.senderName || 'הכנסה'),
          subtitle: (row.data.invoiceNumber as string | null) ?? null,
          status: (row.data.aiStatus as string | null) ?? null,
          amount: numberOrNull(Number(row.data.amount || Number.NaN)),
          vat: numberOrNull(Number(row.data.vat || Number.NaN)),
          totalAmount: numberOrNull(Number(row.data.totalAmount || Number.NaN)),
          currency: String(row.data.currency || 'ILS'),
          documentDate: isoOrNull(String(row.data.date || row.data.createdAt || '')),
          createdAt: iso(String(row.data.createdAt || row.data.date || new Date().toISOString())),
          sourceFileUrl: await resolveInvoiceSourceFileUrl(userId, row),
          originalFileName: null,
          mimeType: null,
          taxSessionId,
          isDeleted: isSoftDeletedRecord(row.data),
        })),
      ),
      Promise.all(
        scoped.expenses.map(async (row) => ({
          id: `expense:${row.id}`,
          kind: 'expense' as const,
          entityId: row.id,
          title: String(row.data.supplierName || row.data.description || 'הוצאה'),
          subtitle: (row.data.invoiceNumber as string | null) ?? null,
          status: (row.data.aiStatus as string | null) ?? null,
          amount: numberOrNull(Number(row.data.amount || Number.NaN)),
          vat: numberOrNull(Number(row.data.vat || Number.NaN)),
          totalAmount: numberOrNull(Number(row.data.totalAmount || Number.NaN)),
          currency: String(row.data.currency || 'ILS'),
          documentDate: isoOrNull(String(row.data.date || row.data.createdAt || '')),
          createdAt: iso(String(row.data.createdAt || row.data.date || new Date().toISOString())),
          sourceFileUrl: await resolveExpenseSourceFileUrl(userId, row),
          originalFileName: null,
          mimeType: null,
          taxSessionId,
          isDeleted: isSoftDeletedRecord(row.data),
        })),
      ),
    ]);

    const scanJobItems = scoped.scanJobs.map((row) => {
      const normalizedInvoice =
        row.data.normalizedInvoice && typeof row.data.normalizedInvoice === 'object'
          ? (row.data.normalizedInvoice as Record<string, unknown>)
          : null;

      return {
        id: `scanJob:${row.id}`,
        kind: 'scanJob' as const,
        entityId: row.id,
        title: String(row.data.originalFileName || 'מסמך בסריקה'),
        subtitle: (row.data.resolvedKind as string | null) ?? null,
        status: toCanonicalScanJobStatus(row.data.status as string | null | undefined),
        amount: numberOrNull(Number(normalizedInvoice?.subtotal ?? Number.NaN)),
        vat: numberOrNull(Number(normalizedInvoice?.taxAmount ?? Number.NaN)),
        totalAmount: numberOrNull(Number(normalizedInvoice?.totalAmount ?? Number.NaN)),
        currency: String(normalizedInvoice?.currency || 'ILS'),
        documentDate: normalizedInvoice?.invoiceDate
          ? isoOrNull(String(normalizedInvoice.invoiceDate))
          : null,
        createdAt: iso(String(row.data.createdAt || new Date().toISOString())),
        sourceFileUrl: (row.data.sourceFileUrl as string | null) ?? null,
        originalFileName: (row.data.originalFileName as string | null) ?? null,
        mimeType: (row.data.mimeType as string | null) ?? null,
        taxSessionId,
        isDeleted: row.data.isDeleted === true,
      };
    });

  return [...invoiceItems, ...expenseItems, ...scanJobItems]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(skip, skip + take);
}

export async function listSessionReviewQueue(
  userId: string,
  taxSessionId: string,
): Promise<SessionReviewQueueItem[]> {
  const session = await getFirestoreTaxSessionById(userId, taxSessionId);
  if (!session) return [];

  const reviewItems = await listReviewQueue(userId);
  const includeUnassigned = session.status === 'open';
  const [invoiceDocs, expenseDocs, scoped] = await Promise.all([
    listAllInvoiceDocsForUser(userId),
    listAllExpenseDocsForUser(userId),
    getScopedFirestoreData(userId, taxSessionId),
  ]);
  const invoiceIds = new Set(
    invoiceDocs
      .filter((row) => !row.data.deletedAt && matchesSession(row.data, taxSessionId, includeUnassigned))
      .map((row) => row.id),
  );
  const expenseIds = new Set(
    expenseDocs
      .filter((row) => !row.data.deletedAt && matchesSession(row.data, taxSessionId, includeUnassigned))
      .map((row) => row.id),
  );
  const scanJobIds = new Set(scoped.scanJobs.map((row) => row.id));

  const membership = reviewItems.map((item) => {
    const [kind, entityId] = String(item.id || '').split(':');
    if (!kind || !entityId) return false;
    if (kind === 'invoice') return invoiceIds.has(entityId);
    if (kind === 'expense') return expenseIds.has(entityId);
    if (kind === 'scanJob') return scanJobIds.has(entityId);
    return false;
  });

  // NOTE: dead Prisma fallback removed — Firestore is the only source
  return reviewItems.filter((_, index) => membership[index]) as unknown as SessionReviewQueueItem[];
}


export async function listSessionAgentRuns(
  _userId: string,
  _taxSessionId: string,
): Promise<SessionAgentRunListItem[]> {
  return [];
}

export async function getSessionImportStatus(
  userId: string,
  taxSessionId: string,
): Promise<SessionImportStatus> {
  const scoped = await getScopedFirestoreData(userId, taxSessionId);
  const totals = {
    pending: 0,
    queued: 0,
    uploaded: 0,
    processing: 0,
    processed: 0,
    needs_review: 0,
    ready_for_user_approval: 0,
    approved: 0,
    persisted: 0,
    rejected: 0,
    failed: 0,
    duplicate: 0,
    transient_failure: 0,
  } satisfies Record<ScanJobStatus, number>;

  const sorted = scoped.scanJobs
    .slice()
    .sort(
      (a, b) =>
        new Date(String(b.data.createdAt || 0)).getTime() -
        new Date(String(a.data.createdAt || 0)).getTime(),
    );

  for (const row of sorted) {
    const status = toCanonicalScanJobStatus(row.data.status as string | null | undefined) as ScanJobStatus;
    if (status in totals) {
      totals[status] += 1;
    } else {
      // Unknown status from older data — treat as needs_review to surface it
      totals.needs_review += 1;
    }
  }

  const latestScanJob = sorted[0] ?? null;
  const total = Object.values(totals).reduce((sum, count) => sum + count, 0);

  return {
    totals,
    total,
    active: totals.queued + totals.uploaded + totals.processing,
    needsReview: totals.needs_review + totals.rejected + totals.ready_for_user_approval,
    failed: totals.failed,
      latestScanJob: latestScanJob
        ? {
            id: latestScanJob.id,
            status: toCanonicalScanJobStatus(latestScanJob.data.status as string | null | undefined) as ScanJobStatus,
            originalFileName: (latestScanJob.data.originalFileName as string | null) ?? null,
            errorCode: (latestScanJob.data.errorCode as string | null) ?? null,
            errorMessage: (latestScanJob.data.errorMessage as string | null) ?? null,
            startedAt: isoOrNull(String(latestScanJob.data.startedAt || '')),
            completedAt: isoOrNull(String(latestScanJob.data.completedAt || '')),
            createdAt: iso(String(latestScanJob.data.createdAt || new Date().toISOString())),
            updatedAt: iso(String(latestScanJob.data.updatedAt || latestScanJob.data.createdAt || new Date().toISOString())),
          }
        : null,
      recentScanJobs: sorted.slice(0, 20).map((row) => ({
        id: row.id,
        status: toCanonicalScanJobStatus(row.data.status as string | null | undefined) as ScanJobStatus,
        source: String(row.data.source || 'upload'),
        originalFileName: (row.data.originalFileName as string | null) ?? null,
        mimeType: (row.data.mimeType as string | null) ?? null,
        fileSize: typeof row.data.fileSize === 'number' ? row.data.fileSize : null,
        errorCode: (row.data.errorCode as string | null) ?? null,
        errorMessage: (row.data.errorMessage as string | null) ?? null,
        pipelineMeta: (row.data.pipelineMeta as Record<string, unknown> | null) ?? null,
        startedAt: isoOrNull(String(row.data.startedAt || '')),
        completedAt: isoOrNull(String(row.data.completedAt || '')),
        createdAt: iso(String(row.data.createdAt || new Date().toISOString())),
        updatedAt: iso(String(row.data.updatedAt || row.data.createdAt || new Date().toISOString())),
      })),
    };
}
