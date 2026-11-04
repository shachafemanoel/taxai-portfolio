import { fixMissingFieldsFlow } from '@/lib/ai/workflows/fix-missing-fields.flow';
import type { ExtractedInvoice } from '@/lib/ai/processor';
import type { NormalizedInvoice, ValidationResult } from '@/lib/invoice-processing/types';
import type { ReviewRecordSnapshot } from '@/lib/review-queue/types';
import {
  applyReviewRecordPatch,
  applyPatchToNormalizedInvoice,
  canAutoApplyReviewValidation,
  createRecordSnapshotFromNormalizedInvoice,
  buildReviewValidationReport,
  reviewPatchFromSuggestion,
  validateReviewRecord,
} from '@/lib/review-queue/validation';
import type { ReviewValidationReport } from '@/lib/review-queue/types';

type RepairEvidence = {
  sourceType: 'record_content' | 'drive_file' | 'gmail_message' | 'gmail_thread' | 'gmail_related' | 'scan_job_file';
  label: string;
  text: string;
  quickExtract?: {
    invoiceNumber?: string | null;
    amount?: number | null;
    vat?: number | null;
    totalAmount?: number | null;
    taxId?: string | null;
    date?: string | null;
    merchantName?: string | null;
    currency?: string | null;
  };
};

type RepairParams = {
  snapshot: ReviewRecordSnapshot;
  validation: ReviewValidationReport;
  contentRaw?: string | null;
  evidence?: RepairEvidence[];
  recordHints?: {
    title?: string | null;
    senderEmail?: string | null;
    recordDate?: string | null;
  };
  provenance?: string[];
};

export async function repairReviewSnapshot(params: RepairParams) {
  const hasEvidence =
    (params.contentRaw && params.contentRaw.trim().length > 0) ||
    (params.evidence || []).some((item) => item.text.trim().length > 0);

  if (!hasEvidence || params.validation.findings.length === 0) {
    return {
      patch: {},
      repaired: params.snapshot,
      validation: params.validation,
      meta: {
        sourceCount: params.evidence?.length || 0,
        applied: false,
      },
    };
  }

  let result;
  try {
    result = await fixMissingFieldsFlow({
      contentRaw: params.contentRaw || '',
      isExpense: params.snapshot.kind === 'expense',
      current: {
        invoiceNumber: params.snapshot.invoiceNumber,
        amount: params.snapshot.amount,
        vat: params.snapshot.vat,
        totalAmount: params.snapshot.totalAmount,
        taxId: params.snapshot.taxId,
        date: params.snapshot.date,
      },
      recordHints: {
        title: params.recordHints?.title || params.snapshot.counterpartyName,
        senderEmail: params.recordHints?.senderEmail || null,
        recordDate: params.recordHints?.recordDate || params.snapshot.date,
      },
      evidence: (params.evidence || []).map((item) => ({
        sourceType: item.sourceType,
        label: item.label,
        text: item.text,
        quickExtract: item.quickExtract,
      })),
      validationFindings: params.validation.findings.map((finding) => ({
        code: finding.code,
        field: finding.field,
        message: finding.message,
        fixability: finding.fixability,
      })),
    });
  } catch {
    return {
      patch: {},
      repaired: params.snapshot,
      validation: params.validation,
      meta: {
        sourceCount: params.evidence?.length || 0,
        applied: false,
        sourceLabels: [],
        evidenceSummary: null,
        confidence: null,
      },
    };
  }

  const patch = reviewPatchFromSuggestion(result as unknown as Record<string, unknown>);
  const repaired = applyReviewRecordPatch(params.snapshot, patch);
  const validation = validateReviewRecord(repaired, {
    provenance: params.provenance || params.validation.provenance,
  });

  return {
    patch,
    repaired,
    validation:
      params.validation.findings.length === 0 && validation.findings.length === 0
        ? buildReviewValidationReport([], params.provenance || [])
        : validation,
    meta: {
      sourceCount: params.evidence?.length || 0,
      applied: Object.keys(patch).length > 0,
      sourceLabels: (result.sourceLabels || []).filter(Boolean),
      evidenceSummary: result.evidenceSummary || null,
      confidence: result.confidence ?? null,
    },
  };
}

import { DecisionLogger } from '@/lib/explainability/decision-logger';

export async function attemptAutoRepairNormalizedInvoice(params: {
  kind: 'invoice' | 'expense';
  invoice: NormalizedInvoice;
  contentRaw?: string | null;
  recordHints?: {
    title?: string | null;
    senderEmail?: string | null;
    recordDate?: string | null;
  };
  legacyValidation?: ValidationResult | null;
  provenance?: string[];
  documentId?: string; // Add documentId parameter
}) {
  const snapshot = createRecordSnapshotFromNormalizedInvoice(params.kind, params.invoice);
  const initialValidation = validateReviewRecord(snapshot, {
    legacyValidation: params.legacyValidation,
    provenance: params.provenance || [],
  });

  const repair = await repairReviewSnapshot({
    snapshot,
    validation: initialValidation,
    contentRaw: params.contentRaw,
    evidence: params.contentRaw?.trim()
      ? [
          {
            sourceType: 'record_content',
            label: 'OCR text',
            text: params.contentRaw,
          },
        ]
      : [],
    recordHints: params.recordHints,
    provenance: params.provenance,
  });

  const autoApplied = canAutoApplyReviewValidation(repair.validation) && Object.keys(repair.patch).length > 0;
  
  if (autoApplied && params.documentId) {
    await DecisionLogger.logDecision({
      documentId: params.documentId,
      reason: 'Auto-repaired using fixMissingFieldsFlow based on evidence.',
      confidenceFactors: repair.meta.confidence ? [`confidence: ${repair.meta.confidence}`] : [],
      triggeredRules: ['AUTO_REPAIR_ON_INGESTION']
    });
  }

  const repairedInvoice = Object.keys(repair.patch).length
    ? applyPatchToNormalizedInvoice(params.invoice, repair.patch)
    : params.invoice;

  return {
    initialValidation,
    validation: repair.validation,
    patch: repair.patch,
    invoice: canAutoApplyReviewValidation(repair.validation) ? repairedInvoice : params.invoice,
    autoApplied,
    meta: repair.meta,
  };
}

function createSnapshotFromExtracted(
  kind: 'invoice' | 'expense',
  data: Partial<ExtractedInvoice>,
  title?: string | null,
): ReviewRecordSnapshot {
  return {
    kind,
    counterpartyName: data.senderName || title || null,
    invoiceNumber: data.invoiceNumber || null,
    amount: data.amount ?? null,
    vat: data.vat ?? null,
    totalAmount: data.totalAmount ?? null,
    date: data.date || null,
    taxId: data.senderTaxId || null,
    currency: data.currency || 'ILS',
    documentType: null,
    category: data.category || null,
    branch: null,
    address: null,
    paymentMethod: null,
    cardLastFour: null,
    installments: null,
  };
}

function applyPatchToExtracted(
  data: Partial<ExtractedInvoice>,
  patch: Record<string, unknown>,
): Partial<ExtractedInvoice> {
  const counterpartyName =
    typeof patch.counterpartyName === 'string'
      ? patch.counterpartyName
      : typeof patch.counterpartyName === 'number'
        ? String(patch.counterpartyName)
        : null;
  return {
    ...data,
    ...(patch.counterpartyName !== undefined ? { senderName: counterpartyName || '' } : {}),
    ...(patch.invoiceNumber !== undefined ? { invoiceNumber: patch.invoiceNumber as string | undefined } : {}),
    ...(patch.amount !== undefined ? { amount: Number(patch.amount || 0) } : {}),
    ...(patch.vat !== undefined ? { vat: Number(patch.vat || 0) } : {}),
    ...(patch.totalAmount !== undefined ? { totalAmount: Number(patch.totalAmount || 0) } : {}),
    ...(patch.date !== undefined ? { date: String(patch.date || '') } : {}),
    ...(patch.taxId !== undefined ? { senderTaxId: (patch.taxId as string | null) || undefined } : {}),
    ...(patch.currency !== undefined ? { currency: String(patch.currency || 'ILS') } : {}),
    ...(patch.category !== undefined ? { category: (patch.category as string | null) || undefined } : {}),
  };
}

export async function attemptAutoRepairExtractedRecord(params: {
  kind: 'invoice' | 'expense';
  extracted: Partial<ExtractedInvoice>;
  contentRaw?: string | null;
  recordHints?: {
    title?: string | null;
    senderEmail?: string | null;
    recordDate?: string | null;
  };
  provenance?: string[];
}) {
  const snapshot = createSnapshotFromExtracted(params.kind, params.extracted, params.recordHints?.title);
  const initialValidation = validateReviewRecord(snapshot, {
    provenance: params.provenance || [],
  });

  const repair = await repairReviewSnapshot({
    snapshot,
    validation: initialValidation,
    contentRaw: params.contentRaw,
    evidence: params.contentRaw?.trim()
      ? [
          {
            sourceType: 'record_content',
            label: 'OCR text',
            text: params.contentRaw,
          },
        ]
      : [],
    recordHints: params.recordHints,
    provenance: params.provenance,
  });

  const repaired = Object.keys(repair.patch).length
    ? applyPatchToExtracted(params.extracted, repair.patch as Record<string, unknown>)
    : params.extracted;

  return {
    initialValidation,
    validation: repair.validation,
    patch: repair.patch,
    extracted: canAutoApplyReviewValidation(repair.validation) ? repaired : params.extracted,
    autoApplied: canAutoApplyReviewValidation(repair.validation) && Object.keys(repair.patch).length > 0,
    meta: repair.meta,
  };
}
