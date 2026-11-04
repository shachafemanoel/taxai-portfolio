import { InvoiceValidationService } from '@/lib/invoice-processing/invoice-validation-service';
import type { FinalRecordKind, NormalizedInvoice } from '@/lib/invoice-processing/types';

export type DocumentValidationStatus =
  | 'VALID'
  | 'PARTIAL'
  | 'REVIEW_REQUIRED'
  | 'FAILED'
  | 'DUPLICATE_SUSPECTED';

export type ReviewReason =
  | 'LOW_CONFIDENCE'
  | 'MISSING_DATE'
  | 'MISSING_SUPPLIER'
  | 'MISSING_TOTAL'
  | 'DUPLICATE_SUSPECTED'
  | 'VAT_MISMATCH'
  | 'UNSUPPORTED_FILE';

export interface DocumentValidationResult {
  status: DocumentValidationStatus;
  reasons: ReviewReason[];
  duplicateWarning: string | null;
}

export class DocumentValidationService {
  constructor(private readonly validationService = new InvoiceValidationService()) {}

  async validate(params: {
    userId: string;
    kind: FinalRecordKind;
    invoice: NormalizedInvoice;
  }): Promise<DocumentValidationResult> {
    const outcome = await this.validationService.validate(params);
    const reasons: ReviewReason[] = [];

    if (outcome.validation.issues.some((issue) => issue.code === 'invalid_invoice_date')) reasons.push('MISSING_DATE');
    if (outcome.validation.issues.some((issue) => issue.code === 'missing_supplier_name')) reasons.push('MISSING_SUPPLIER');
    if (outcome.validation.issues.some((issue) => issue.code === 'missing_total_amount')) reasons.push('MISSING_TOTAL');
    if (outcome.validation.warnings.some((warning) => warning.code.includes('duplicate'))) reasons.push('DUPLICATE_SUSPECTED');
    if (outcome.validation.issues.some((issue) => issue.code === 'line_items_total_mismatch')) reasons.push('VAT_MISMATCH');

    if (outcome.validation.status === 'approved' && reasons.length === 0) {
      return { status: 'VALID', reasons, duplicateWarning: outcome.duplicateWarning };
    }

    if (reasons.includes('DUPLICATE_SUSPECTED')) {
      return { status: 'DUPLICATE_SUSPECTED', reasons, duplicateWarning: outcome.duplicateWarning };
    }

    if (outcome.validation.status === 'rejected') {
      return { status: 'FAILED', reasons, duplicateWarning: outcome.duplicateWarning };
    }

    return {
      status: reasons.length > 0 ? 'REVIEW_REQUIRED' : 'PARTIAL',
      reasons,
      duplicateWarning: outcome.duplicateWarning,
    };
  }
}
