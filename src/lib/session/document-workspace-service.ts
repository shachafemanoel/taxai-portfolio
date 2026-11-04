import {
  getSessionDocumentCounts,
  getSessionImportStatus,
  listSessionDocuments,
  listSessionReviewQueue,
  type SessionDocumentKind,
  type SessionDocumentListItem,
  type SessionImportStatus,
  type SessionReviewQueueItem,
} from '@/lib/session/session-data-service';
import { getDocumentCapabilities } from '@/lib/invoice-processing/document-capabilities';
import { toCanonicalScanJobStatus } from '@/lib/documents/document-status';

export type WorkspaceDocumentStage =
  | 'processing'
  | 'needs_review'
  | 'ready_to_approve'
  | 'approved'
  | 'failed'
  | 'duplicate';

export interface WorkspaceVatImpact {
  direction: 'output' | 'input' | 'unknown';
  vatAmount: number;
  includedInReport: boolean;
  summary: string;
}

export interface WorkspaceSource {
  label: string;
  sourceFileUrl: string | null;
  originalFileName: string | null;
  mimeType: string | null;
  fileDownloadPath: string | null;
  isPdf: boolean;
}

export interface WorkspaceDocument {
  id: string;
  kind: SessionDocumentKind;
  entityId: string;
  stage: WorkspaceDocumentStage;
  title: string;
  subtitle: string | null;
  status: string | null;
  amount: number | null;
  vat: number | null;
  totalAmount: number | null;
  currency: string;
  documentDate: string | null;
  createdAt: string;
  source: WorkspaceSource;
  vatImpact: WorkspaceVatImpact;
  review: {
    issueCount: number;
    issues: string[];
    currentCounterpartyName: string | null;
    currentInvoiceNumber: string | null;
    currentTaxId: string | null;
    linkedScanJobId: string | null;
  } | null;
  actions: {
    canApprove: boolean;
    canEdit: boolean;
    canRescan: boolean;
    canRetry: boolean;
    canManuallyComplete: boolean;
    canDelete: boolean;
    blockingReasons: string[];
    recoveryActions: string[];
  };
}

export interface DocumentWorkspace {
  counts: {
    invoices: number;
    expenses: number;
    scanJobs: number;
    reviewQueue: number;
  };
  importStatus: SessionImportStatus;
  activeJobs: SessionImportStatus['recentScanJobs'];
  documents: WorkspaceDocument[];
}

const ACTIVE_SCAN_STATUSES = new Set(['uploaded', 'queued', 'processing']);
const FAILED_SCAN_STATUSES = new Set(['failed', 'rejected']);
const REVIEW_STATUSES = new Set(['needs_review']);
const READY_STATUSES = new Set(['approved', 'ready_for_user_approval']);
const PERSISTED_STATUSES = new Set(['persisted']);
const DUPLICATE_CODES = new Set(['duplicate_invoice_number', 'near_duplicate']);

function sourceLabel(document: SessionDocumentListItem) {
  if (document.kind === 'scanJob') return 'סריקה / העלאה';
  if (document.sourceFileUrl) return 'קובץ מקור';
  return document.kind === 'invoice' ? 'חשבונית הכנסה' : 'הוצאה';
}

function isPdfSource(mimeType: string | null, originalFileName: string | null, sourceFileUrl: string | null) {
  return mimeType === 'application/pdf' ||
    /\.pdf(?:$|[?#])/i.test(originalFileName || '') ||
    /\.pdf(?:$|[?#])/i.test(sourceFileUrl || '');
}

function buildVatImpact(document: SessionDocumentListItem, stage: WorkspaceDocumentStage): WorkspaceVatImpact {
  const vatAmount = Number(document.vat ?? 0);
  const direction = document.kind === 'invoice' ? 'output' : document.kind === 'expense' ? 'input' : 'unknown';
  const includedInReport = stage === 'approved' || stage === 'ready_to_approve';
  const directionLabel = direction === 'output' ? 'מע״מ עסקאות' : direction === 'input' ? 'מע״מ תשומות' : 'השפעת מע״מ';

  return {
    direction,
    vatAmount,
    includedInReport,
    summary:
      vatAmount > 0
        ? `${directionLabel}: ₪${vatAmount.toLocaleString('he-IL')}${includedInReport ? '' : ' לאחר אישור'}`
        : 'אין השפעת מע״מ מזוהה עדיין',
  };
}

function stageFromDocument(
  document: SessionDocumentListItem,
  review: SessionReviewQueueItem | undefined,
): WorkspaceDocumentStage {
  const normalizedStatus = document.kind === 'scanJob'
    ? toCanonicalScanJobStatus(document.status)
    : String(document.status || '').toLowerCase();
  const issues = review?.issues ?? [];

  if (issues.some((issue) => DUPLICATE_CODES.has(issue))) return 'duplicate';
  if (FAILED_SCAN_STATUSES.has(normalizedStatus)) return 'failed';
  if (ACTIVE_SCAN_STATUSES.has(normalizedStatus)) return 'processing';
  if (document.kind === 'scanJob') {
    // ScanJob: check canonical approved/ready statuses first, then fall through to review
    if (READY_STATUSES.has(normalizedStatus)) return 'ready_to_approve';
    if (PERSISTED_STATUSES.has(normalizedStatus)) return 'approved';
    if (REVIEW_STATUSES.has(normalizedStatus)) return 'needs_review';
    return 'processing';
  }
  // Invoice/Expense records: presence in review queue takes priority
  if (review) return 'needs_review';
  if (REVIEW_STATUSES.has(normalizedStatus)) return 'needs_review';
  if (normalizedStatus === 'approved' || normalizedStatus === 'processed') return 'approved';
  return 'ready_to_approve';
}

function toWorkspaceDocument(
  document: SessionDocumentListItem,
  reviewById: Map<string, SessionReviewQueueItem>,
): WorkspaceDocument {
  const review = reviewById.get(document.id);
  const stage = stageFromDocument(document, review);
  const sourceFileUrl = review?.sourceFileUrl ?? document.sourceFileUrl;
  const originalFileName = review?.originalFileName ?? document.originalFileName;
  const mimeType = review?.mimeType ?? document.mimeType;
  const hasDownloadableFile = Boolean(sourceFileUrl || originalFileName || mimeType);

  return {
    id: document.id,
    kind: document.kind,
    entityId: document.entityId,
    stage,
    title: review?.title || document.title,
    subtitle: review?.subtitle || document.subtitle,
    status: document.status,
    amount: document.amount,
    vat: document.vat,
    totalAmount: document.totalAmount,
    currency: document.currency,
    documentDate: document.documentDate,
    createdAt: document.createdAt,
    source: {
      label: sourceLabel(document),
      sourceFileUrl,
      originalFileName,
      mimeType,
      fileDownloadPath: hasDownloadableFile
        ? `/api/mobile/documents/${encodeURIComponent(document.id)}/file`
        : null,
      isPdf: isPdfSource(mimeType, originalFileName, sourceFileUrl),
    },
    vatImpact: buildVatImpact(document, stage),
    review: review
      ? {
          issueCount: review.issues.length,
          issues: review.issues,
          currentCounterpartyName: review.currentCounterpartyName,
          currentInvoiceNumber: review.currentInvoiceNumber,
          currentTaxId: review.currentTaxId,
          linkedScanJobId: review.linkedScanJobId,
        }
      : null,
    actions: (() => {
      const caps = getDocumentCapabilities({
        kind: document.kind,
        stage,
        status: document.status,
        totalAmount: document.totalAmount,
        documentDate: document.documentDate,
        title: document.title,
        amount: document.amount,
        vat: document.vat,
        isDeleted: document.isDeleted,
        reviewIssues: review?.issues ?? [],
        linkedScanJobId: review?.linkedScanJobId ?? null,
      });
      return {
        canApprove: caps.canApprove,
        canEdit: caps.canEdit,
        canRescan: document.kind === 'scanJob' || Boolean(review?.linkedScanJobId),
        canRetry: caps.canRetry,
        canManuallyComplete: caps.canManuallyComplete,
        canDelete: caps.canDelete,
        blockingReasons: caps.blockingReasons,
        recoveryActions: caps.recoveryActions,
      };
    })(),
  };
}

export async function getDocumentWorkspace(
  userId: string,
  taxSessionId: string,
): Promise<DocumentWorkspace> {
  const [counts, documents, reviewQueue, importStatus] = await Promise.all([
    getSessionDocumentCounts(userId, taxSessionId),
    listSessionDocuments(userId, taxSessionId, { limit: 200 }),
    listSessionReviewQueue(userId, taxSessionId),
    getSessionImportStatus(userId, taxSessionId),
  ]);

  const reviewById = new Map(reviewQueue.map((item) => [item.id, item]));
  const activeJobs = importStatus.recentScanJobs.filter((job) =>
    ACTIVE_SCAN_STATUSES.has(String(job.status).toLowerCase()),
  );

  return {
    counts: {
      ...counts,
      reviewQueue: reviewQueue.length,
    },
    importStatus,
    activeJobs,
    documents: documents.map((document) => toWorkspaceDocument(document, reviewById)),
  };
}
