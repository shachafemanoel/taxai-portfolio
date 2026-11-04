import { z } from 'genkit';
import { ai } from '@/lib/ai/genkit';
import {
  getInvoiceFirebase,
  getExpenseFirebase,
  listInvoicesFirebase,
  listExpensesFirebase,
  findDuplicateDocumentFirebase,
  updateInvoiceFirebase,
  updateExpenseFirebase,
} from '@/lib/firebase/app-data';
import {
  createRecordSnapshotFromInvoiceRecord,
  createRecordSnapshotFromExpenseRecord,
  validateReviewRecord,
} from '@/lib/review-queue/validation';
import { computeVatImpactPreview } from '@/lib/review-queue/vat-impact';
import { buildReviewProvenance, findLinkedScanJobForRecord } from '@/lib/review-queue/source-resolution';
import { listVatReportSnapshots } from '@/lib/vat/snapshot-service';
import { logAuditEvent } from '@/lib/audit/audit-logger';

// ─── Read Tools (no confirmation required) ───────────────────────────────────

export const searchDocumentsTool = ai.defineTool(
  {
    name: 'search_documents',
    description: 'Search invoices and expenses by keyword, date range, amount range, or status. Returns active (non-deleted) records only.',
    inputSchema: z.object({
      userId: z.string(),
      kind: z.enum(['invoice', 'expense', 'both']).default('both'),
      period: z.string().optional().describe('YYYY-MM period filter'),
      minAmount: z.number().optional(),
      maxAmount: z.number().optional(),
      needsReview: z.boolean().optional().describe('Filter by needsReview flag'),
    }),
    outputSchema: z.object({
      invoices: z.array(z.record(z.unknown())),
      expenses: z.array(z.record(z.unknown())),
      total: z.number(),
    }),
  },
  async (input) => {
    const [invoicesResult, expensesResult] = await Promise.all([
      input.kind !== 'expense' ? listInvoicesFirebase(input.userId, { period: input.period ?? null, page: 1, limit: 500 }) : Promise.resolve({ invoices: [], total: 0 }),
      input.kind !== 'invoice' ? listExpensesFirebase(input.userId, { period: input.period ?? null, page: 1, limit: 500 }) : Promise.resolve({ expenses: [], total: 0 }),
    ]);

    let invoices = invoicesResult.invoices as Record<string, unknown>[];
    let expenses = (expensesResult as { expenses: Record<string, unknown>[] }).expenses ?? [];

    if (input.minAmount !== undefined) {
      invoices = invoices.filter(i => Number(i.totalAmount) >= input.minAmount!);
      expenses = expenses.filter(e => Number(e.totalAmount) >= input.minAmount!);
    }
    if (input.maxAmount !== undefined) {
      invoices = invoices.filter(i => Number(i.totalAmount) <= input.maxAmount!);
      expenses = expenses.filter(e => Number(e.totalAmount) <= input.maxAmount!);
    }
    if (input.needsReview !== undefined) {
      invoices = invoices.filter(i => Boolean(i.needsReview) === input.needsReview);
      expenses = expenses.filter(e => Boolean(e.needsReview) === input.needsReview);
    }

    return { invoices, expenses, total: invoices.length + expenses.length };
  },
);

export const getDocumentDetailsTool = ai.defineTool(
  {
    name: 'get_document_details',
    description: 'Get full details for a single invoice or expense, including raw OCR text, validation findings, and VAT impact.',
    inputSchema: z.object({
      userId: z.string(),
      kind: z.enum(['invoice', 'expense']),
      documentId: z.string(),
    }),
    outputSchema: z.object({
      record: z.record(z.unknown()).nullable(),
      validation: z.record(z.unknown()).nullable(),
      vatImpact: z.record(z.unknown()).nullable(),
      rawOcrText: z.string().nullable(),
      provenance: z.array(z.string()),
    }),
  },
  async (input) => {
    const record = input.kind === 'invoice'
      ? await getInvoiceFirebase(input.userId, input.documentId)
      : await getExpenseFirebase(input.userId, input.documentId);

    if (!record) return { record: null, validation: null, vatImpact: null, rawOcrText: null, provenance: [] };

    const data = record as Record<string, unknown>;
    const snapshot = input.kind === 'invoice'
      ? createRecordSnapshotFromInvoiceRecord(data)
      : createRecordSnapshotFromExpenseRecord(data);

    const [validation, linkedScanJob] = await Promise.all([
      validateReviewRecord(snapshot),
      findLinkedScanJobForRecord(input.userId, input.kind, input.documentId).catch(() => null),
    ]);

    const provenance = buildReviewProvenance({
      linkedScanJobId: linkedScanJob?.id ?? null,
      gmailMessageId: data.gmailMessageId as string | null,
      contentRaw: data.contentRaw as string | null,
      driveFileId: data.driveFileId as string | null,
    });

    const vatImpact = computeVatImpactPreview({
      kind: input.kind,
      totalAmount: Number(data.totalAmount ?? 0),
      vat: Number(data.vat ?? 0),
      category: data.category as string | null,
    });

    return {
      record: data,
      validation: validation as unknown as Record<string, unknown>,
      vatImpact: vatImpact as unknown as Record<string, unknown>,
      rawOcrText: (data.contentRaw as string | null) ?? null,
      provenance,
    };
  },
);

export const validateDocumentTool = ai.defineTool(
  {
    name: 'validate_document',
    description: 'Run deterministic validation on a document and return findings. Does not write anything.',
    inputSchema: z.object({
      userId: z.string(),
      kind: z.enum(['invoice', 'expense']),
      documentId: z.string(),
    }),
    outputSchema: z.object({
      verdict: z.string(),
      findings: z.array(z.record(z.unknown())),
      blockingCount: z.number(),
    }),
  },
  async (input) => {
    const record = input.kind === 'invoice'
      ? await getInvoiceFirebase(input.userId, input.documentId)
      : await getExpenseFirebase(input.userId, input.documentId);
    if (!record) return { verdict: 'not_found', findings: [], blockingCount: 0 };
    const data = record as Record<string, unknown>;
    const snapshot = input.kind === 'invoice'
      ? createRecordSnapshotFromInvoiceRecord(data)
      : createRecordSnapshotFromExpenseRecord(data);
    const validation = await validateReviewRecord(snapshot);
    return {
      verdict: validation.verdict,
      findings: validation.findings as unknown as Record<string, unknown>[],
      blockingCount: validation.blockingCount,
    };
  },
);

export const findDuplicateDocumentsTool = ai.defineTool(
  {
    name: 'find_duplicate_documents',
    description: 'Find potential duplicate records for a given document by checksum, name+date+amount match.',
    inputSchema: z.object({
      userId: z.string(),
      supplierName: z.string().optional(),
      totalAmount: z.number().optional(),
    }),
    outputSchema: z.object({
      duplicates: z.array(z.record(z.unknown())),
    }),
  },
  async (input) => {
    if (!input.supplierName) return { duplicates: [] };
    const result = await findDuplicateDocumentFirebase(input.userId, {
      supplierName: input.supplierName,
      totalAmount: input.totalAmount,
    }).catch(() => null);
    return { duplicates: result ? [result as Record<string, unknown>] : [] };
  },
);

export const findSuspiciousAmountsTool = ai.defineTool(
  {
    name: 'find_suspicious_amounts',
    description: 'Find documents with math mismatches or unusually large amounts (> 50,000 ILS).',
    inputSchema: z.object({
      userId: z.string(),
      period: z.string().optional(),
    }),
    outputSchema: z.object({
      suspicious: z.array(z.record(z.unknown())),
    }),
  },
  async (input) => {
    const [invResult, expResult] = await Promise.all([
      listInvoicesFirebase(input.userId, { period: input.period ?? null, page: 1, limit: 10000 }),
      listExpensesFirebase(input.userId, { period: input.period ?? null, page: 1, limit: 10000 }),
    ]);
    const all = [
      ...invResult.invoices.map(i => ({ ...i, _kind: 'invoice' })),
      ...(expResult as { expenses: Record<string, unknown>[] }).expenses.map(e => ({ ...e, _kind: 'expense' })),
    ] as Record<string, unknown>[];

    const suspicious = all.filter(doc => {
      const total = Number(doc.totalAmount ?? 0);
      const vat = Number(doc.vat ?? 0);
      const subtotal = Number(doc.amount ?? doc.subtotal ?? 0);
      const mathOk = Math.abs(subtotal + vat - total) < 0.1;
      return !mathOk || total > 50000;
    });

    return { suspicious };
  },
);

export const explainDocumentProblemTool = ai.defineTool(
  {
    name: 'explain_document_problem',
    description: 'Return a human-readable Hebrew explanation of why a document needs review.',
    inputSchema: z.object({
      userId: z.string(),
      kind: z.enum(['invoice', 'expense']),
      documentId: z.string(),
    }),
    outputSchema: z.object({
      explanation: z.string(),
      reviewReasons: z.array(z.string()),
    }),
  },
  async (input) => {
    const record = input.kind === 'invoice'
      ? await getInvoiceFirebase(input.userId, input.documentId)
      : await getExpenseFirebase(input.userId, input.documentId);
    if (!record) return { explanation: 'המסמך לא נמצא', reviewReasons: [] };
    const data = record as Record<string, unknown>;
    const reviewReasons = Array.isArray(data.reviewReasons) ? data.reviewReasons as string[] : [];
    const validationNotes = data.validationNotes as string | null;
    const explanation = reviewReasons.length > 0
      ? `המסמך דורש בדיקה מהסיבות הבאות: ${reviewReasons.join(', ')}.${validationNotes ? ` פרטים: ${validationNotes}` : ''}`
      : 'המסמך דורש בדיקה ידנית.';
    return { explanation, reviewReasons };
  },
);

export const compareVatPeriodsTool = ai.defineTool(
  {
    name: 'compare_vat_periods',
    description: 'Compare VAT snapshots for two bimonthly periods side-by-side.',
    inputSchema: z.object({
      userId: z.string(),
      periodA: z.string(),
      periodB: z.string(),
    }),
    outputSchema: z.object({
      periodA: z.record(z.unknown()).nullable(),
      periodB: z.record(z.unknown()).nullable(),
      delta: z.record(z.number()),
    }),
  },
  async (input) => {
    const snapshots = await listVatReportSnapshots(input.userId);
    const snapshotA = snapshots.find(s => s.period === input.periodA) ?? null;
    const snapshotB = snapshots.find(s => s.period === input.periodB) ?? null;

    const delta: Record<string, number> = {};
    if (snapshotA && snapshotB) {
      delta.outputVat = snapshotB.outputVat - snapshotA.outputVat;
      delta.inputVat = snapshotB.inputVat - snapshotA.inputVat;
      delta.netVat = snapshotB.netVat - snapshotA.netVat;
      delta.totalIncome = snapshotB.totalIncome - snapshotA.totalIncome;
      delta.totalExpenses = snapshotB.totalExpenses - snapshotA.totalExpenses;
    }

    return {
      periodA: snapshotA as unknown as Record<string, unknown>,
      periodB: snapshotB as unknown as Record<string, unknown>,
      delta,
    };
  },
);

export const explainVatReportTool = ai.defineTool(
  {
    name: 'explain_vat_report',
    description: 'Return a human-readable breakdown of a VAT report snapshot.',
    inputSchema: z.object({
      userId: z.string(),
      snapshotId: z.string().optional().describe('If omitted, uses the most recent snapshot'),
    }),
    outputSchema: z.object({
      explanation: z.string(),
      snapshot: z.record(z.unknown()).nullable(),
    }),
  },
  async (input) => {
    const snapshots = await listVatReportSnapshots(input.userId);
    const snapshot = input.snapshotId
      ? snapshots.find(s => s.id === input.snapshotId) ?? null
      : snapshots[0] ?? null;

    if (!snapshot) return { explanation: 'לא נמצא דוח מע"מ שמור.', snapshot: null };

    const explanation =
      `דוח מע"מ לתקופה ${snapshot.period} (נוצר: ${new Date(snapshot.generatedAt).toLocaleDateString('he-IL')}): ` +
      `הכנסות ${snapshot.totalIncome.toLocaleString('he-IL')} ₪, ` +
      `מע"מ תוצאות ${snapshot.outputVat.toLocaleString('he-IL')} ₪, ` +
      `מע"מ תשומות ${snapshot.inputVat.toLocaleString('he-IL')} ₪, ` +
      `יתרת מע"מ לתשלום ${snapshot.netVat.toLocaleString('he-IL')} ₪. ` +
      `כלל ${snapshot.includedInvoiceIds.length} חשבוניות ו-${snapshot.includedExpenseIds.length} הוצאות.`;

    return { explanation, snapshot: snapshot as unknown as Record<string, unknown> };
  },
);

// ─── Write Tools (require confirmationToken) ──────────────────────────────────

export const rerunDocumentValidationTool = ai.defineTool(
  {
    name: 'rerun_document_validation',
    description: 'Re-run deterministic validation and persist the result (needsReview + aiStatus). Requires confirmed=true.',
    inputSchema: z.object({
      userId: z.string(),
      kind: z.enum(['invoice', 'expense']),
      documentId: z.string(),
      confirmed: z.boolean().default(false),
    }),
    outputSchema: z.object({
      requiresConfirmation: z.boolean(),
      preview: z.record(z.unknown()).optional(),
      result: z.record(z.unknown()).optional(),
    }),
  },
  async (input) => {
    const record = input.kind === 'invoice'
      ? await getInvoiceFirebase(input.userId, input.documentId)
      : await getExpenseFirebase(input.userId, input.documentId);
    if (!record) return { requiresConfirmation: false, result: { error: 'not_found' } };

    const data = record as Record<string, unknown>;
    const snapshot = input.kind === 'invoice'
      ? createRecordSnapshotFromInvoiceRecord(data)
      : createRecordSnapshotFromExpenseRecord(data);
    const validation = await validateReviewRecord(snapshot);
    const needsReview = validation.verdict !== 'approved';
    const aiStatus = needsReview ? 'FLAGGED' : 'PROCESSED';

    if (!input.confirmed) {
      return {
        requiresConfirmation: true,
        preview: {
          documentId: input.documentId,
          currentNeedsReview: data.needsReview,
          currentAiStatus: data.aiStatus,
          proposedNeedsReview: needsReview,
          proposedAiStatus: aiStatus,
          findings: validation.findings,
        },
      };
    }

    const update = input.kind === 'invoice'
      ? await updateInvoiceFirebase(input.userId, input.documentId, { needsReview, aiStatus, updatedAt: new Date() })
      : await updateExpenseFirebase(input.userId, input.documentId, { needsReview, aiStatus, updatedAt: new Date() });

    await logAuditEvent({
      userId: input.userId,
      eventType: 'agent_tool_write',
      metadata: { tool: 'rerun_document_validation', documentId: input.documentId, kind: input.kind, needsReview, aiStatus },
    });

    return { requiresConfirmation: false, result: { success: Boolean(update), needsReview, aiStatus, validation } };
  },
);

export const approveDocumentTool = ai.defineTool(
  {
    name: 'approve_document',
    description: 'Approve a document: sets aiStatus=PROCESSED, needsReview=false. Requires confirmed=true.',
    inputSchema: z.object({
      userId: z.string(),
      kind: z.enum(['invoice', 'expense']),
      documentId: z.string(),
      confirmed: z.boolean().default(false),
    }),
    outputSchema: z.object({
      requiresConfirmation: z.boolean(),
      preview: z.record(z.unknown()).optional(),
      result: z.record(z.unknown()).optional(),
    }),
  },
  async (input) => {
    if (!input.confirmed) {
      return {
        requiresConfirmation: true,
        preview: {
          documentId: input.documentId,
          kind: input.kind,
          action: 'approve',
          changes: { aiStatus: 'PROCESSED', needsReview: false },
        },
      };
    }

    const update = input.kind === 'invoice'
      ? await updateInvoiceFirebase(input.userId, input.documentId, { aiStatus: 'PROCESSED', needsReview: false, updatedAt: new Date() })
      : await updateExpenseFirebase(input.userId, input.documentId, { aiStatus: 'PROCESSED', needsReview: false, updatedAt: new Date() });

    await logAuditEvent({
      userId: input.userId,
      eventType: 'agent_tool_write',
      metadata: { tool: 'approve_document', documentId: input.documentId, kind: input.kind },
    });

    return { requiresConfirmation: false, result: { success: Boolean(update) } };
  },
);

export const markDocumentNeedsReviewTool = ai.defineTool(
  {
    name: 'mark_document_needs_review',
    description: 'Flag a document for manual review: sets needsReview=true, aiStatus=MANUAL_REVIEW. Requires confirmed=true.',
    inputSchema: z.object({
      userId: z.string(),
      kind: z.enum(['invoice', 'expense']),
      documentId: z.string(),
      reason: z.string().optional(),
      confirmed: z.boolean().default(false),
    }),
    outputSchema: z.object({
      requiresConfirmation: z.boolean(),
      preview: z.record(z.unknown()).optional(),
      result: z.record(z.unknown()).optional(),
    }),
  },
  async (input) => {
    if (!input.confirmed) {
      return {
        requiresConfirmation: true,
        preview: {
          documentId: input.documentId,
          kind: input.kind,
          action: 'mark_needs_review',
          reason: input.reason,
          changes: { aiStatus: 'MANUAL_REVIEW', needsReview: true },
        },
      };
    }

    const validationNote = input.reason ? `; AGENT_FLAG: ${input.reason}` : '';
    const record = input.kind === 'invoice'
      ? await getInvoiceFirebase(input.userId, input.documentId)
      : await getExpenseFirebase(input.userId, input.documentId);
    const existing = (record as Record<string, unknown> | null)?.validationNotes ?? '';

    const update = input.kind === 'invoice'
      ? await updateInvoiceFirebase(input.userId, input.documentId, {
          needsReview: true, aiStatus: 'MANUAL_REVIEW',
          validationNotes: String(existing) + validationNote,
          updatedAt: new Date(),
        })
      : await updateExpenseFirebase(input.userId, input.documentId, {
          needsReview: true, aiStatus: 'MANUAL_REVIEW',
          validationNotes: String(existing) + validationNote,
          updatedAt: new Date(),
        });

    await logAuditEvent({
      userId: input.userId,
      eventType: 'agent_tool_write',
      metadata: { tool: 'mark_document_needs_review', documentId: input.documentId, kind: input.kind, reason: input.reason },
    });

    return { requiresConfirmation: false, result: { success: Boolean(update) } };
  },
);

export const READ_TOOLS = [
  searchDocumentsTool,
  getDocumentDetailsTool,
  validateDocumentTool,
  findDuplicateDocumentsTool,
  findSuspiciousAmountsTool,
  explainDocumentProblemTool,
  compareVatPeriodsTool,
  explainVatReportTool,
];

export const WRITE_TOOLS = [
  rerunDocumentValidationTool,
  approveDocumentTool,
  markDocumentNeedsReviewTool,
];

export const ALL_ACCOUNTING_TOOLS = [...READ_TOOLS, ...WRITE_TOOLS];
