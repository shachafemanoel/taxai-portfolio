import 'server-only';

import {
  getSettingsFirebase,
  listExpensesFirebase,
  listInvoicesFirebase,
  listNeedsReviewFirebase,
  countNeedsReviewFirebase,
  getAnnualTurnoverFirebase,
  getInvoiceAgingFirebase,
} from '@/lib/firebase/app-data';
import { countScanJobsWithStatuses, listScanJobsForReview } from '@/lib/firebase/firestore-repository';
import type { NormalizedInvoice, ValidationResult } from '@/lib/invoice-processing/types';
import { normalizeSettingsRecord } from '@/lib/settings/normalize';
import { getAccountantReportData } from '@/lib/reports/generator';
import { buildReviewProvenance, findLinkedScanJobForRecord } from '@/lib/review-queue/source-resolution';
import {
  buildReviewValidationReport,
  createRecordSnapshotFromExpenseRecord,
  createRecordSnapshotFromInvoiceRecord,
  createRecordSnapshotFromNormalizedInvoice,
  validateReviewRecord,
} from '@/lib/review-queue/validation';

export type ActivationChecklistItem = {
  id: string;
  label: string;
  description: string;
  href: string;
  completed: boolean;
};

export type ProductState = {
  onboardingState: {
    step: string;
    completed: boolean;
    completedAt: string | null;
    primaryUseCase: string;
    industryTemplate: string;
  };
  activationChecklist: ActivationChecklistItem[];
  reviewQueue: {
    total: number;
    invoices: number;
    expenses: number;
    scanJobs: number;
  };
  documentSummary: {
    totalDocuments: number;
    missingAlerts: number;
    expectedRuleSuggestionsCount: number;
  };
  automation: {
    gmailConnected: boolean;
    autoScanEnabled: boolean;
    autoReportEnabled: boolean;
    autoApprovalEnabled: boolean;
    autoApprovalThreshold: number;
    lastAutoScan: string | null;
    lastReportSent: string | null;
    importedFromGmail: number;
    autoImportedDocuments: number;
    documentsNeedingReview: number;
    blockedDocuments: number;
  };
  businessProfile: {
    businessType: string;
    osekPaturThreshold: number;
    annualIncomeSoFar: number;
  };
  aging: {
    pendingInvoicesCount: number;
    pendingInvoicesTotal: number;
    overdueInvoicesCount: number;
    overdueInvoicesTotal: number;
  };
};

function isoOrNull(value: unknown) {
  if (!value) return null;
  if (typeof (value as { toDate?: unknown }).toDate === 'function') {
    return ((value as { toDate: () => Date }).toDate()).toISOString();
  }
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function toISOString(value: unknown): string {
  const iso = isoOrNull(value);
  return iso ?? new Date().toISOString();
}

function isReviewInvoice(invoice: {
  aiStatus?: string | null;
  invoiceNumber?: string | null;
  totalAmount?: number | null;
}) {
  return (
    invoice.aiStatus === 'FLAGGED' ||
    invoice.aiStatus === 'MANUAL_REVIEW' ||
    invoice.aiStatus === 'NEEDS_REVIEW' ||
    !invoice.invoiceNumber ||
    Number(invoice.totalAmount || 0) <= 0
  );
}

function isReviewExpense(expense: {
  aiStatus?: string | null;
  invoiceNumber?: string | null;
  totalAmount?: number | null;
}) {
  return (
    expense.aiStatus === 'FLAGGED' ||
    expense.aiStatus === 'MANUAL_REVIEW' ||
    expense.aiStatus === 'NEEDS_REVIEW' ||
    !expense.invoiceNumber ||
    Number(expense.totalAmount || 0) <= 0
  );
}

function gmailGapHint(gmailMessageId: unknown, missingInvoiceNo: boolean, missingTotal: boolean) {
  if (!gmailMessageId || typeof gmailMessageId !== 'string' || !gmailMessageId.trim()) return [] as string[];
  if (!missingInvoiceNo && !missingTotal) return [];
  return ['ניתן להשלים שדות מקבצים נוספים באותה הודעת Gmail'];
}

function isBlockedAiStatus(aiStatus: unknown) {
  return aiStatus === 'REJECTED' || aiStatus === 'FAILED';
}

function isAutoImportedRecord(record: {
  gmailMessageId?: string | null;
  aiStatus?: string | null;
  invoiceNumber?: string | null;
  totalAmount?: number | null;
}) {
  return Boolean(
    record.gmailMessageId &&
      record.aiStatus === 'PROCESSED' &&
      record.invoiceNumber &&
      Number(record.totalAmount || 0) > 0,
  );
}

export async function getProductState(
  userId: string,
  options: { skipDocumentReport?: boolean } = {},
): Promise<ProductState> {
  const currentYear = new Date().getFullYear();
  const [settingsRaw, annualIncomeSoFar, aging] = await Promise.all([
    getSettingsFirebase(userId),
    getAnnualTurnoverFirebase(userId, currentYear),
    getInvoiceAgingFirebase(userId),
  ]);
  
  const settings = normalizeSettingsRecord(settingsRaw as Record<string, unknown> | null);

  const [invoiceResult, expenseResult, scanJobReviewCount, reviewCounts] = await Promise.all([
    listInvoicesFirebase(userId, { page: 1, limit: 250 }),
    listExpensesFirebase(userId, { page: 1, limit: 250 }),
    countScanJobsWithStatuses(userId, ['needs_review', 'rejected']),
    countNeedsReviewFirebase(userId),
  ]);

  const invoiceReviewCount = reviewCounts.invoices;
  const expenseReviewCount = reviewCounts.expenses;
  const totalDocuments = invoiceResult.total + expenseResult.total;
  const hasImportedDocuments = totalDocuments > 0;
  const hasEnoughDocuments = totalDocuments >= 3;
  const hasReviewedItems =
    totalDocuments > 0 && invoiceReviewCount + expenseReviewCount + scanJobReviewCount < totalDocuments;
  const businessProfileComplete = Boolean(
    settings.businessName && settings.userName && settings.taxId && settings.businessDescription,
  );
  const accountantConfigured = Boolean(settings.accountantEmail);
  const allInvoices = invoiceResult.invoices as Array<Record<string, unknown>>;
  const allExpenses = expenseResult.expenses as Array<Record<string, unknown>>;
  const allRecords = [...allInvoices, ...allExpenses];
  const importedFromGmail = allRecords.filter(
    (record) => typeof record.gmailMessageId === 'string' && record.gmailMessageId.trim(),
  ).length;
  const autoImportedDocuments = allRecords.filter((record) =>
    isAutoImportedRecord({
      gmailMessageId: (record.gmailMessageId as string | null) ?? null,
      aiStatus: (record.aiStatus as string | null) ?? null,
      invoiceNumber: (record.invoiceNumber as string | null) ?? null,
      totalAmount: Number(record.totalAmount || 0),
    }),
  ).length;
  const blockedDocuments = allRecords.filter((record) => isBlockedAiStatus(record.aiStatus)).length;
  const autoApprovalThreshold =
    typeof settings.autoApprovalThreshold === 'number' ? settings.autoApprovalThreshold : 90;

  const reportData = options.skipDocumentReport
    ? null
    : await getAccountantReportData(userId).catch(() => null);

  return {
    onboardingState: {
      step: settings.onboardingStep,
      completed: Boolean(settings.onboardingCompletedAt),
      completedAt: isoOrNull(settings.onboardingCompletedAt),
      primaryUseCase: settings.primaryUseCase,
      industryTemplate: settings.industryTemplate,
    },
    activationChecklist: [
      {
        id: 'business_profile',
        label: 'השלמת פרטי העסק',
        description: 'שם עסק, בעלים, ח.פ/ע.מ ותיאור פעילות.',
        href: '/onboarding',
        completed: businessProfileComplete,
      },
      {
        id: 'first_connection',
        label: 'חיבור מקור מסמכים',
        description: 'Gmail או העלאה ידנית ראשונה.',
        href: '/dashboard?tab=import',
        completed: hasImportedDocuments,
      },
      {
        id: 'first_import',
        label: 'ייבוא של לפחות 3 מסמכים',
        description: 'כדי שהמערכת תתחיל לייצר תמונת מצב עסקית.',
        href: '/dashboard?tab=import',
        completed: hasEnoughDocuments,
      },
      {
        id: 'first_review',
        label: 'בדיקה ואישור של רשומות',
        description: 'אישור או תיקון מסמכים שדורשים תשומת לב.',
        href: '/dashboard?tab=review',
        completed: hasReviewedItems,
      },
      {
        id: 'accountant_email',
        label: 'הגדרת רואה חשבון',
        description: 'כדי לאפשר שיתוף ושליחת דוחות מהירה.',
        href: '/onboarding',
        completed: accountantConfigured,
      },
    ],
    reviewQueue: {
      total: invoiceReviewCount + expenseReviewCount + scanJobReviewCount,
      invoices: invoiceReviewCount,
      expenses: expenseReviewCount,
      scanJobs: scanJobReviewCount,
    },
    documentSummary: {
      totalDocuments,
      missingAlerts: reportData?.missingDocumentAlerts.length || 0,
      expectedRuleSuggestionsCount: reportData?.expectedRuleSuggestionsCount || 0,
    },
    automation: {
      gmailConnected: Boolean((settings as Record<string, unknown>).gmailRefreshToken),
      autoScanEnabled: Boolean(settings.autoScanEnabled),
      autoReportEnabled: Boolean(settings.autoReportEnabled),
      autoApprovalEnabled: Boolean((settings as Record<string, unknown>).autoApprovalEnabled),
      autoApprovalThreshold,
      lastAutoScan: isoOrNull((settings as Record<string, unknown>).lastAutoScan),
      lastReportSent: isoOrNull((settings as Record<string, unknown>).lastReportSent),
      importedFromGmail,
      autoImportedDocuments,
      documentsNeedingReview: invoiceReviewCount + expenseReviewCount + scanJobReviewCount,
      blockedDocuments,
    },
    businessProfile: {
      businessType: (settings.businessType as any) || 'osek_patur',
      osekPaturThreshold: Number(settings.osekPaturThreshold || 122833),
      annualIncomeSoFar,
    },
    aging,
  };
}

export async function listReviewQueue(userId: string) {
  const { invoices, expenses } = await listNeedsReviewFirebase(userId);
  const items: Array<Record<string, unknown>> = [];

  const invoiceItems = await Promise.all(
    (invoices as Array<Record<string, unknown>>).map(async (invoice) => {
      const gmid = (invoice as { gmailMessageId?: string | null }).gmailMessageId;
      const missNo = !invoice.invoiceNumber;
      const missTot = Number(invoice.totalAmount || 0) <= 0;
      const linkedScanJob = await findLinkedScanJobForRecord(userId, 'invoice', String(invoice.id));
      const validationSummary = validateReviewRecord(createRecordSnapshotFromInvoiceRecord(invoice), {
        provenance: buildReviewProvenance({
          linkedScanJobId: linkedScanJob?.id || null,
          gmailMessageId: gmid ?? null,
          contentRaw: (invoice.contentRaw as string | null) || null,
          driveFileId: (invoice.driveFileId as string | null) || null,
        }),
      });

      return {
        id: `invoice:${String(invoice.id)}`,
        kind: 'invoice',
        entityId: String(invoice.id),
        title: String(invoice.senderName || 'הכנסה'),
        subtitle: String(invoice.invoiceNumber || 'חסר מספר חשבונית'),
        amount: Number(invoice.totalAmount || 0),
        aiStatus: String(invoice.aiStatus || 'MANUAL_REVIEW'),
        issues: [
          ...(invoice.aiStatus === 'FLAGGED' || invoice.aiStatus === 'MANUAL_REVIEW' || invoice.aiStatus === 'NEEDS_REVIEW'
            ? ['נדרשת בדיקה ידנית']
            : []),
          ...(missNo ? ['חסר מספר חשבונית'] : []),
          ...(missTot ? ['חסר סכום כולל'] : []),
          ...gmailGapHint(gmid, missNo, missTot),
        ],
        createdAt: String(invoice.createdAt || new Date().toISOString()),
        gmailMessageId: gmid ?? null,
        recordDate: (invoice as { date?: string | Date }).date
          ? new Date(String((invoice as { date: string | Date }).date)).toISOString()
          : null,
        currentCounterpartyName: (invoice.senderName as string | null) ?? null,
        currentAmount: Number((invoice as { amount?: number }).amount || 0),
        currentVat: Number((invoice as { vat?: number }).vat || 0),
        currentTotalAmount: Number(invoice.totalAmount || 0),
        currentInvoiceNumber: (invoice.invoiceNumber as string | null) ?? null,
        currentTaxId: ((invoice as { senderTaxId?: string | null }).senderTaxId as string | null) ?? null,
        currentCategory: (invoice.category as string | null) ?? null,
        currentCurrency: (invoice.currency as string | null) ?? 'ILS',
        currentDocumentType: (invoice.documentType as string | null) ?? null,
        currentBranch: (invoice.branch as string | null) ?? null,
        currentAddress: (invoice.address as string | null) ?? null,
        sourceFileUrl: linkedScanJob?.sourceFileUrl || (invoice.driveFileUrl as string | null) || null,
        originalFileName: linkedScanJob?.originalFileName || null,
        mimeType: linkedScanJob?.mimeType || null,
        availableActions: {
          approve: true,
          rescan: true,
          manualEdit: true,
          gmailSearch: Boolean(gmid),
          aiRepair: true,
          reclassify: true,
          markDuplicate: true,
          fullPipelineRescan: false,
          delete: true,
        },
        validationSummary,
        canRescan: Boolean(linkedScanJob?.id || gmid || invoice.contentRaw),
        linkedScanJobId: linkedScanJob?.id || null,
      };
    }),
  );
  items.push(...invoiceItems);

  const expenseItems = await Promise.all(
    (expenses as Array<Record<string, unknown>>).map(async (expense) => {
      const gmid = (expense as { gmailMessageId?: string | null }).gmailMessageId;
      const missNo = !expense.invoiceNumber;
      const missTot = Number(expense.totalAmount || 0) <= 0;
      const linkedScanJob = await findLinkedScanJobForRecord(userId, 'expense', String(expense.id));
      const validationSummary = validateReviewRecord(createRecordSnapshotFromExpenseRecord(expense), {
        provenance: buildReviewProvenance({
          linkedScanJobId: linkedScanJob?.id || null,
          gmailMessageId: gmid ?? null,
          contentRaw: (expense.contentRaw as string | null) || null,
          driveFileId: (expense.driveFileId as string | null) || null,
        }),
      });

      return {
        id: `expense:${String(expense.id)}`,
        kind: 'expense',
        entityId: String(expense.id),
        title: String(expense.description || 'הוצאה'),
        subtitle: String(expense.invoiceNumber || 'חסר מספר חשבונית'),
        amount: Number(expense.totalAmount || 0),
        aiStatus: String(expense.aiStatus || 'MANUAL_REVIEW'),
        issues: [
          ...(expense.aiStatus === 'FLAGGED' || expense.aiStatus === 'MANUAL_REVIEW' || expense.aiStatus === 'NEEDS_REVIEW'
            ? ['נדרשת בדיקה ידנית']
            : []),
          ...(missNo ? ['חסר מספר חשבונית'] : []),
          ...(missTot ? ['חסר סכום כולל'] : []),
          ...gmailGapHint(gmid, missNo, missTot),
        ],
        createdAt: String(expense.createdAt || new Date().toISOString()),
        gmailMessageId: gmid ?? null,
        recordDate: (expense as { date?: string | Date }).date
          ? new Date(String((expense as { date: string | Date }).date)).toISOString()
          : null,
        currentCounterpartyName: (expense.description as string | null) ?? null,
        currentAmount: Number((expense as { amount?: number }).amount || 0),
        currentVat: Number((expense as { vat?: number }).vat || 0),
        currentTotalAmount: Number(expense.totalAmount || 0),
        currentInvoiceNumber: (expense.invoiceNumber as string | null) ?? null,
        currentTaxId: ((expense as { supplierTaxId?: string | null }).supplierTaxId as string | null) ?? null,
        currentCategory: (expense.category as string | null) ?? null,
        currentCurrency: (expense.currency as string | null) ?? 'ILS',
        currentDocumentType: (expense.documentType as string | null) ?? null,
        currentBranch: (expense.branch as string | null) ?? null,
        currentAddress: (expense.address as string | null) ?? null,
        currentPaymentMethod: (expense.paymentMethod as string | null) ?? null,
        currentCardLastFour: (expense.cardLastFour as string | null) ?? null,
        currentInstallments: Number((expense as { installments?: number | null }).installments || 0) || null,
        sourceFileUrl:
          linkedScanJob?.sourceFileUrl ||
          (typeof expense.imageUrl === 'string' && expense.imageUrl.startsWith('http') ? expense.imageUrl : null),
        originalFileName: linkedScanJob?.originalFileName || null,
        mimeType: linkedScanJob?.mimeType || null,
        availableActions: {
          approve: true,
          rescan: true,
          manualEdit: true,
          gmailSearch: Boolean(gmid),
          aiRepair: true,
          reclassify: true,
          markDuplicate: true,
          fullPipelineRescan: false,
          delete: true,
        },
        validationSummary,
        canRescan: Boolean(linkedScanJob?.id || gmid || expense.contentRaw),
        linkedScanJobId: linkedScanJob?.id || null,
      };
    }),
  );
  items.push(...expenseItems);

  const scanJobs = await listScanJobsForReview(userId, 50);
  items.push(
    ...scanJobs.map((job) => {
      const normalizedInvoice =
        job.normalizedInvoice && typeof job.normalizedInvoice === 'object'
          ? (job.normalizedInvoice as Record<string, unknown>)
          : null;
      const resolvedKind = job.resolvedKind === 'expense' ? 'expense' : 'invoice';
      const validationSummary = normalizedInvoice
        ? validateReviewRecord(
            createRecordSnapshotFromNormalizedInvoice(
              resolvedKind,
              job.normalizedInvoice as NormalizedInvoice,
            ),
            {
              legacyValidation:
                job.validationResult && typeof job.validationResult === 'object'
                  ? (job.validationResult as ValidationResult)
                  : null,
              provenance: buildReviewProvenance({
                linkedScanJobId: String(job.id),
                contentRaw: (job.rawText as string | null) || null,
                driveFileId: (job.storageRef as string | null) || null,
              }),
            },
          )
        : buildReviewValidationReport(
            [],
            buildReviewProvenance({
              linkedScanJobId: String(job.id),
              contentRaw: (job.rawText as string | null) || null,
              driveFileId: (job.storageRef as string | null) || null,
            }),
          );

      return {
        id: `scanJob:${job.id}`,
        kind: 'scanJob',
        entityId: job.id,
        title: (job.originalFileName as string) || 'מסמך בסריקה',
        subtitle: job.status === 'rejected' ? 'המסמך נדחה' : 'דורש בדיקה',
        amount: Number(normalizedInvoice?.totalAmount || 0),
        aiStatus: job.status,
        issues: [
          ...(job.validationResult && typeof job.validationResult === 'object'
            ? [
                ...(((job.validationResult as { issues?: Array<{ message?: string }> }).issues || []).map(
                  (issue) => issue.message || 'נדרשת בדיקה',
                )),
                ...(((job.validationResult as { warnings?: Array<{ message?: string }> }).warnings || []).map(
                  (warning) => warning.message || 'נמצאה אזהרה',
                )),
              ]
            : []),
        ].slice(0, 4),
        createdAt: toISOString(job.createdAt),
        recordDate: normalizedInvoice?.invoiceDate ? isoOrNull(normalizedInvoice.invoiceDate) : null,
        currentCounterpartyName: (normalizedInvoice?.supplierName as string | null) ?? null,
        currentAmount: Number(normalizedInvoice?.subtotal || 0),
        currentVat: Number(normalizedInvoice?.taxAmount || 0),
        currentTotalAmount: Number(normalizedInvoice?.totalAmount || 0),
        currentInvoiceNumber: (normalizedInvoice?.invoiceNumber as string | null) ?? null,
        currentTaxId: (normalizedInvoice?.issuerTaxId as string | null) ?? null,
        currentCategory: (normalizedInvoice?.category as string | null) ?? null,
        currentCurrency: (normalizedInvoice?.currency as string | null) ?? 'ILS',
        currentDocumentType: (normalizedInvoice?.documentType as string | null) ?? null,
        currentBranch: (normalizedInvoice?.branch as string | null) ?? null,
        currentAddress: (normalizedInvoice?.address as string | null) ?? null,
        sourceFileUrl: job.sourceFileUrl || null,
        originalFileName: job.originalFileName || null,
        mimeType: job.mimeType || null,
        availableActions: {
          approve: true,
          rescan: true,
          manualEdit: false,
          gmailSearch: false,
          aiRepair: false,
          reclassify: false,
          markDuplicate: true,
          fullPipelineRescan: true,
          delete: false,
        },
        validationSummary,
        canRescan: Boolean(job.storageRef),
        linkedScanJobId: String(job.id),
      };
    }),
  );

  return items.sort(
    (a, b) => new Date(String(b.createdAt)).getTime() - new Date(String(a.createdAt)).getTime(),
  );
}
