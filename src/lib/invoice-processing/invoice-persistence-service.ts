import {
  createExpenseFirebase,
  createInvoiceFirebase,
  findRecordByChecksumFirebase,
  getExpenseFirebase,
  getInvoiceFirebase,
  updateExpenseFirebase,
  updateInvoiceFirebase,
} from '@/lib/firebase/app-data';
import { buildEmbeddingText, updateExpenseEmbedding, updateInvoiceEmbedding } from '@/lib/ai/rag';
import { PersistenceError } from '@/lib/invoice-processing/errors';
import type {
  FinalRecordKind,
  NormalizedInvoice,
  PersistedRecordInfo,
  StoredFileReference,
  ValidationResult,
  PersistUploadedRecordParams,
} from '@/lib/invoice-processing/types';
import { FinancialIntegrityEngine } from '@/lib/integrity/financial-integrity-engine';
import { logAuditEvent } from '@/lib/audit/audit-logger';
import { updateInvoiceCategoryFirebase } from '@/lib/firebase/invoice-repository';
import { updateExpenseCategoryFirebase } from '@/lib/firebase/expense-repository';

/**
 * Records the AI's initial category choice in the document's audit trail
 * (category_history). Additive, non-fatal — never blocks persistence.
 */
async function recordInitialAiCategory(
  kind: FinalRecordKind,
  userId: string,
  recordId: string,
  category: string | null | undefined,
) {
  if (!recordId || !category) return;
  const entry = {
    from_category: '',
    to_category: category,
    changed_by: 'ai' as const,
    changed_at: new Date().toISOString(),
    reason: null,
  };
  try {
    if (kind === 'invoice') {
      await updateInvoiceCategoryFirebase(userId, recordId, category, entry);
    } else {
      await updateExpenseCategoryFirebase(userId, recordId, category, entry);
    }
  } catch {
    /* non-fatal */
  }
}

function legacyAiStatus(validation: ValidationResult) {
  return validation.status === 'approved' ? 'PROCESSED' : 'FLAGGED';
}

function buildEmbeddingSource(kind: FinalRecordKind, invoice: NormalizedInvoice) {
  return buildEmbeddingText({
    senderName: invoice.supplierName || '',
    taxId: invoice.issuerTaxId || '',
    isIncome: kind === 'invoice',
    category: invoice.category || '',
    totalAmount: invoice.totalAmount || 0,
    currency: invoice.currency || 'ILS',
    period: invoice.invoiceDate?.slice(0, 7) || '',
    invoiceNumber: invoice.invoiceNumber || '',
  });
}

function parseInvoiceDate(invoiceDate: string | null) {
  const fallback = new Date();
  if (!invoiceDate) return fallback;
  const parsed = new Date(invoiceDate);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

export class InvoicePersistenceService {
  async getPersistedRecord(
    userId: string,
    kind: FinalRecordKind,
    recordId: string,
  ): Promise<Record<string, unknown> | null> {
    if (!recordId) return null;

    if (kind === 'invoice') {
      return await getInvoiceFirebase(userId, recordId);
    }

    return await getExpenseFirebase(userId, recordId);
  }

  async persist(params: PersistUploadedRecordParams): Promise<PersistedRecordInfo> {
    const invoiceDate = parseInvoiceDate(params.invoice.invoiceDate);
    const period = invoiceDate.toISOString().slice(0, 7);
    const aiStatus = legacyAiStatus(params.validation);
    const contentRaw = params.rawText || '';
    const storageRef = params.storedFile?.storageRef || null;
    const sourceFileUrl = params.storedFile?.sourceFileUrl || null;
    const fileChecksum = params.fileChecksum || null;

    // ── Idempotency guard ────────────────────────────────────────────────────
    // If we have a fileChecksum, check whether an accounting record for this
    // exact file already exists. If it does:
    //   - same kind → update the existing record instead of creating a duplicate
    //   - different kind → return the existing record as-is (do not write)
    let resolvedExistingId = params.existingRecordId || null;
    if (fileChecksum && !resolvedExistingId) {
      try {
        const existing = await findRecordByChecksumFirebase(params.userId, fileChecksum);
        if (existing) {
          if (existing.kind === params.kind) {
            // Same collection — update, don't create
            resolvedExistingId = existing.id;
          } else {
            // Different collection — file already saved under a different kind.
            // Return the existing record without writing to avoid cross-collection contamination.
            const existingData =
              existing.kind === 'invoice'
                ? await getInvoiceFirebase(params.userId, existing.id)
                : await getExpenseFirebase(params.userId, existing.id);
            if (existingData) {
              return { type: existing.kind, data: existingData as Record<string, unknown> };
            }
          }
        }
      } catch {
        // Non-fatal — proceed without idempotency check
      }
    }

    try {
      const integrityReport = FinancialIntegrityEngine.validate({
        amount: params.invoice.subtotal,
        vat: params.invoice.taxAmount,
        totalAmount: params.invoice.totalAmount,
        currency: params.invoice.currency,
        documentType: params.invoice.documentType,
        taxId: params.invoice.issuerTaxId,
        invoiceNumber: params.invoice.invoiceNumber,
      });

      if (params.kind === 'invoice') {
        const payload = {
          senderName: params.invoice.supplierName || 'לא ידוע',
          senderEmail: '',
          amount: params.invoice.subtotal || 0,
          vat: params.invoice.taxAmount || 0,
          totalAmount: params.invoice.totalAmount || 0,
          withholdingTax: params.invoice.withholdingTax ?? null,
          invoiceNumber: params.invoice.invoiceNumber || null,
          senderTaxId: params.invoice.issuerTaxId || null,
          currency: params.invoice.currency || 'ILS',
          date: invoiceDate,
          period,
          category: params.invoice.category || null,
          branch: params.invoice.branch || null,
          address: params.invoice.address || null,
          documentType: params.invoice.documentType || null,
          driveFileId: storageRef,
          driveFileUrl: sourceFileUrl,
          aiStatus,
          contentRaw,
          summary: params.summary ?? null,
          taxSessionId: params.taxSessionId ?? null,
          fileChecksum,
          gmailMessageId: params.gmailMessageId ?? null,
          gmailAttachmentId: params.gmailAttachmentId ?? null,
          integrityStatus: integrityReport.status,
          integrityIssues: integrityReport.issues,
        };
        const created = resolvedExistingId
          ? await updateInvoiceFirebase(params.userId, resolvedExistingId, payload)
          : await createInvoiceFirebase(params.userId, payload);
        if (!created) {
          throw new PersistenceError('Invoice record could not be updated');
        }
        const createdRecord = created as Record<string, unknown>;

        await logAuditEvent({
          userId: params.userId,
          taxSessionId: params.taxSessionId ?? null,
          eventType: resolvedExistingId ? 'invoice_updated' : 'invoice_created',
          entityType: 'invoice',
          entityId: String(createdRecord.id || ''),
          newValue: payload,
          source: 'persistence_service',
          metadata: { fileChecksum }
        });

        if (!resolvedExistingId) {
          await recordInitialAiCategory(
            'invoice',
            params.userId,
            String(createdRecord.id || ''),
            params.invoice.category,
          );
        }

        try {
          await updateInvoiceEmbedding(
            String(createdRecord.id || ''),
            buildEmbeddingSource('invoice', params.invoice),
            params.userId,
          );
        } catch {
          /* non-fatal */
        }

        return {
          type: 'invoice',
          data: createdRecord,
        };
      }

      const payload = {
        description: params.invoice.supplierName || 'הוצאה מצולמת',
        amount: params.invoice.subtotal || 0,
        vat: params.invoice.taxAmount || 0,
        totalAmount: params.invoice.totalAmount || 0,
        withholdingTax: params.invoice.withholdingTax ?? null,
        invoiceNumber: params.invoice.invoiceNumber || null,
        supplierTaxId: params.invoice.issuerTaxId || null,
        currency: params.invoice.currency || 'ILS',
        date: invoiceDate,
        category: params.invoice.category || null,
        imageUrl: sourceFileUrl,
        driveFileId: storageRef,
        branch: params.invoice.branch || null,
        address: params.invoice.address || null,
        documentType: params.invoice.documentType || null,
        paymentMethod: params.invoice.paymentDetails?.method || null,
        cardLastFour: params.invoice.paymentDetails?.cardLastFour || null,
        installments: params.invoice.paymentDetails?.installments || null,
        contentRaw,
        summary: params.summary ?? null,
        aiStatus,
        taxSessionId: params.taxSessionId ?? null,
        fileChecksum,
        gmailMessageId: params.gmailMessageId ?? null,
        gmailAttachmentId: params.gmailAttachmentId ?? null,
        integrityStatus: integrityReport.status,
        integrityIssues: integrityReport.issues,
      };
      const created = resolvedExistingId
        ? await updateExpenseFirebase(params.userId, resolvedExistingId, payload)
        : await createExpenseFirebase(params.userId, payload);
      if (!created) {
        throw new PersistenceError('Expense record could not be updated');
      }
      const createdRecord = created as Record<string, unknown>;

      await logAuditEvent({
        userId: params.userId,
        taxSessionId: params.taxSessionId ?? null,
        eventType: resolvedExistingId ? 'expense_updated' : 'expense_created',
        entityType: 'expense',
        entityId: String(createdRecord.id || ''),
        newValue: payload,
        source: 'persistence_service',
        metadata: { fileChecksum }
      });

      if (!resolvedExistingId) {
        await recordInitialAiCategory(
          'expense',
          params.userId,
          String(createdRecord.id || ''),
          params.invoice.category,
        );
      }

      try {
        await updateExpenseEmbedding(
          String(createdRecord.id || ''),
          buildEmbeddingSource('expense', params.invoice),
          params.userId,
        );
      } catch {
        /* non-fatal */
      }

      return {
        type: 'expense',
        data: createdRecord,
      };
    } catch (error) {
      throw new PersistenceError(error instanceof Error ? error.message : 'Unknown persistence error');
    }
  }
}
