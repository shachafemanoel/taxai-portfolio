
import { listReviewQueue } from '@/lib/product/state';
import {
  buildReportCsv,
  calculateSessionTotals,
  isDocumentIncluded,
  type FinancialDocument,
} from '@/lib/services/reporting-calculations';
import {
  listAllInvoiceDocsForUser,
  listAllExpenseDocsForUser,
  listAllScanJobDocsForUser,
  countScanJobsWithStatuses,
  listScanJobsForReview,
} from '@/lib/firebase/firestore-repository';
import { getFirestoreTaxSessionById } from '@/lib/session/firestore-tax-session-store';

const DEFAULT_CURRENCY = 'ILS';
const DUPLICATE_WARNING_CODES = new Set(['duplicate_invoice_number', 'near_duplicate']);

export type DashboardSummaryDto = {
  generatedAt: string;
  periodStart: string;
  periodEnd: string;
  currency: string;
  documentsThisMonth: number;
  processedToday: number;
  reviewPending: number;
  failedToday: number;
  incomeMonth: number;
  expenseMonth: number;
  vatEstimated: number;
};

export type DashboardActivityEventDto = {
  id: string;
  type: 'scan_job';
  status: string;
  linkedRecordType: string | null;
  linkedRecordId: string | null;
  source: string;
  originalFileName: string | null;
  createdAt: string;
};

export type DashboardIssueDto = {
  id: string;
  kind: 'review_queue' | 'failed_scan' | 'invalid_document';
  title: string;
  status: string;
  createdAt: string;
};

type ReviewQueueLikeItem = {
  id: string;
  title: string;
  aiStatus: string;
  createdAt: string;
  issues: string[];
};

export type SessionReportDto = {
  generatedAt: string;
  periodStart: string;
  periodEnd: string;
  currency: string;
  taxSessionId: string;
  totals: {
    income: number;
    expenses: number;
    deductibleExpenses: number;
    estimatedVatIn: number;
    estimatedVatOut: number;
    estimatedBalance: number;
  };
  missingDocuments: number;
  flaggedItems: number;
};

function startOfDay(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function startOfMonth(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function nextMonth(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
}

function toIso(date: Date) {
  return date.toISOString();
}

function hasDuplicateWarning(validationResult: unknown) {
  if (!validationResult || typeof validationResult !== 'object') return false;
  const warnings = (validationResult as { warnings?: Array<{ code?: string }> }).warnings;
  if (!Array.isArray(warnings)) return false;
  return warnings.some((warning) => (warning?.code ? DUPLICATE_WARNING_CODES.has(warning.code) : false));
}

async function buildDocumentMap(userId: string, where: { taxSessionId?: string; from?: Date; to?: Date }) {
  const [invoices, expenses, scanJobs] = await Promise.all([
    listAllInvoiceDocsForUser(userId),
    listAllExpenseDocsForUser(userId),
    listAllScanJobDocsForUser(userId),
  ]);

  const dateFilter = where.from && where.to ? { gte: where.from, lt: where.to } : null;

  const invoiceDocs = invoices
    .map(i => i.data)
    .filter(i => i.isDeleted !== true && i.notTaxRelevant !== true)
    .filter(i => !where.taxSessionId || i.taxSessionId === where.taxSessionId)
    .filter(i => !dateFilter || (new Date(i.date as any) >= dateFilter.gte && new Date(i.date as any) < dateFilter.lt));

  const expenseDocs = expenses
    .map(e => e.data)
    .filter(e => e.isDeleted !== true && e.notTaxRelevant !== true)
    .filter(e => !where.taxSessionId || e.taxSessionId === where.taxSessionId)
    .filter(e => !dateFilter || (new Date(e.date as any) >= dateFilter.gte && new Date(e.date as any) < dateFilter.lt));

  const latestScanByRecord = new Map<string, { status: string; duplicateWarning: boolean }>();
  for (const job of scanJobs.map(j => j.data)) {
    if (!job.linkedRecordId || latestScanByRecord.has(job.linkedRecordId as string)) continue;
    latestScanByRecord.set(job.linkedRecordId as string, {
      status: String(job.status),
      duplicateWarning: hasDuplicateWarning(job.validationResult),
    });
  }

  const docs: FinancialDocument[] = [
    ...invoiceDocs.map((invoice) => {
      const scan = latestScanByRecord.get(invoice.id as string);
      return {
        id: invoice.id as string,
        kind: 'invoice' as const,
        amount: Number(invoice.amount || 0),
        vat: Number(invoice.vat || 0),
        totalAmount: Number(invoice.totalAmount || 0),
        createdAt: new Date(invoice.createdAt as any),
        date: new Date(invoice.date as any),
        aiStatus: String(invoice.aiStatus || 'MANUAL_REVIEW'),
        currency: String(invoice.currency || DEFAULT_CURRENCY),
        taxSessionId: (invoice.taxSessionId as string | null) || null,
        invoiceNumber: (invoice.invoiceNumber as string | null) || null,
        needsReview: invoice.needsReview === true,
        businessRelevance: (invoice.businessRelevance as string | null) || null,
        validationResult: invoice.validationResult,
        scanStatus: scan?.status,
        duplicateWarning: scan?.duplicateWarning,
      };
    }),
    ...expenseDocs.map((expense) => {
      const scan = latestScanByRecord.get(expense.id as string);
      return {
        id: expense.id as string,
        kind: 'expense' as const,
        amount: Number(expense.amount || 0),
        vat: Number(expense.vat || 0),
        totalAmount: Number(expense.totalAmount || 0),
        createdAt: new Date(expense.createdAt as any),
        date: new Date(expense.date as any),
        aiStatus: String(expense.aiStatus || 'MANUAL_REVIEW'),
        currency: String(expense.currency || DEFAULT_CURRENCY),
        taxSessionId: (expense.taxSessionId as string | null) || null,
        invoiceNumber: (expense.invoiceNumber as string | null) || null,
        needsReview: expense.needsReview === true,
        businessRelevance: (expense.businessRelevance as string | null) || null,
        validationResult: expense.validationResult,
        scanStatus: scan?.status,
        duplicateWarning: scan?.duplicateWarning,
      };
    }),
  ];

  return docs;
}

export async function getDashboardSummary(userId: string, now: Date = new Date()): Promise<DashboardSummaryDto> {
  const monthStart = startOfMonth(now);
  const monthEnd = nextMonth(now);
  const todayStart = startOfDay(now);

  const [monthDocuments, reviewQueue, failedToday] = await Promise.all([
    buildDocumentMap(userId, { from: monthStart, to: monthEnd }),
    listReviewQueue(userId),
    countScanJobsWithStatuses(userId, ['failed', 'transient_failure', 'rejected']),
  ]);

  const totals = calculateSessionTotals(monthDocuments);
  const processedToday = monthDocuments.filter((doc) => isDocumentIncluded(doc) && doc.createdAt >= todayStart).length;

  return {
    generatedAt: toIso(now),
    periodStart: toIso(monthStart),
    periodEnd: toIso(monthEnd),
    currency: DEFAULT_CURRENCY,
    documentsThisMonth: totals.documentCount,
    processedToday,
    reviewPending: reviewQueue.length,
    failedToday,
    incomeMonth: totals.income,
    expenseMonth: totals.expenses,
    vatEstimated: totals.estimatedBalance,
  };
}

export async function getDashboardActivity(userId: string, limit = 20): Promise<{
  generatedAt: string;
  periodStart: string;
  periodEnd: string;
  currency: string;
  events: DashboardActivityEventDto[];
}> {
  const now = new Date();
  const monthStart = startOfMonth(now);
  const monthEnd = nextMonth(now);

  const jobs = (await listAllScanJobDocsForUser(userId))
    .map(d => d.data)
    .sort((a, b) => new Date(b.createdAt as string).getTime() - new Date(a.createdAt as string).getTime())
    .slice(0, limit);

  return {
    generatedAt: toIso(now),
    periodStart: toIso(monthStart),
    periodEnd: toIso(monthEnd),
    currency: DEFAULT_CURRENCY,
    events: jobs.map((job) => ({
      id: job.id as string,
      type: 'scan_job' as const,
      status: String(job.status),
      linkedRecordType: job.linkedRecordType as string | null,
      linkedRecordId: job.linkedRecordId as string | null,
      source: String(job.source),
      originalFileName: job.originalFileName as string | null,
      createdAt: typeof job.createdAt === 'string' ? job.createdAt : toIso(job.createdAt as Date),
    })),
  };
}

export async function getDashboardIssues(userId: string, limit = 50): Promise<{
  generatedAt: string;
  periodStart: string;
  periodEnd: string;
  currency: string;
  issues: DashboardIssueDto[];
}> {
  const now = new Date();
  const monthStart = startOfMonth(now);
  const monthEnd = nextMonth(now);

  const [reviewQueue, failedScans, invalidDocuments] = await Promise.all([
    listReviewQueue(userId),
    listScanJobsForReview(userId, limit).then(jobs => jobs.filter(j => ['failed', 'rejected', 'transient_failure'].includes(String(j.status)))),
    listAllInvoiceDocsForUser(userId).then(docs => docs.map(d => d.data).filter(d => ['FLAGGED', 'MANUAL_REVIEW'].includes(String(d.aiStatus))).slice(0, limit)),
  ]);

  const reviewIssues: DashboardIssueDto[] = (reviewQueue as ReviewQueueLikeItem[]).slice(0, limit).map((item) => ({
    id: item.id,
    kind: 'review_queue' as const,
    title: item.title,
    status: item.aiStatus,
    createdAt: item.createdAt,
  }));

  const failedIssues: DashboardIssueDto[] = failedScans.map((scan) => ({
    id: scan.id as string,
    kind: 'failed_scan' as const,
    title: (scan.originalFileName as string) || 'Failed scan job',
    status: String(scan.status),
    createdAt: typeof scan.createdAt === 'string' ? scan.createdAt : toIso(scan.createdAt as Date),
  }));

  const invalidIssues: DashboardIssueDto[] = invalidDocuments.map((doc) => ({
    id: doc.id as string,
    kind: 'invalid_document' as const,
    title: (doc.senderName as string) || 'Unknown sender',
    status: 'FLAGGED',
    createdAt: typeof doc.createdAt === 'string' ? doc.createdAt : toIso(doc.createdAt as Date),
  }));

  return {
    generatedAt: toIso(now),
    periodStart: toIso(monthStart),
    periodEnd: toIso(monthEnd),
    currency: DEFAULT_CURRENCY,
    issues: [...reviewIssues, ...failedIssues, ...invalidIssues]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit),
  };
}

export async function getSessionReport(userId: string, taxSessionId: string): Promise<SessionReportDto> {
  const session = await getFirestoreTaxSessionById(userId, taxSessionId);

  if (!session) {
    throw new Error('Tax session not found');
  }

  const [documents, reviewQueue] = await Promise.all([
    buildDocumentMap(userId, { taxSessionId }),
    listReviewQueue(userId),
  ]);
  const totals = calculateSessionTotals(documents);

  const flaggedItems = documents.filter((doc) => !isDocumentIncluded(doc)).length;
  const missingDocuments = (reviewQueue as ReviewQueueLikeItem[]).filter((item) =>
    item.issues.some((issue) => issue.includes('חסר')),
  ).length;

  return {
    generatedAt: toIso(new Date()),
    periodStart: toIso(session.periodStart),
    periodEnd: toIso(session.periodEnd),
    currency: DEFAULT_CURRENCY,
    taxSessionId: session.id,
    totals: {
      income: totals.income,
      expenses: totals.expenses,
      deductibleExpenses: totals.deductibleExpenses,
      estimatedVatIn: totals.estimatedVatIn,
      estimatedVatOut: totals.estimatedVatOut,
      estimatedBalance: totals.estimatedBalance,
    },
    missingDocuments,
    flaggedItems,
  };
}

export async function getCurrentMonthReport(userId: string, now: Date = new Date()) {
  const periodStart = startOfMonth(now);
  const periodEnd = nextMonth(now);
  const docs = await buildDocumentMap(userId, { from: periodStart, to: periodEnd });
  const totals = calculateSessionTotals(docs);

  return {
    generatedAt: toIso(now),
    periodStart: toIso(periodStart),
    periodEnd: toIso(periodEnd),
    currency: DEFAULT_CURRENCY,
    totals: {
      income: totals.income,
      expenses: totals.expenses,
      deductibleExpenses: totals.deductibleExpenses,
      estimatedVatIn: totals.estimatedVatIn,
      estimatedVatOut: totals.estimatedVatOut,
      estimatedBalance: totals.estimatedBalance,
    },
    documentCount: totals.documentCount,
  };
}

export { buildReportCsv, calculateSessionTotals, isDocumentIncluded };
