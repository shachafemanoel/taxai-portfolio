export type ReviewItemKind = 'invoice' | 'expense' | 'scanJob';

export type ReviewValidationFixability = 'auto_fixable' | 'manual_review' | 'blocking';
export type ReviewValidationSeverity = 'info' | 'warning' | 'error';
export type ReviewValidationVerdict = 'approved' | 'needs_review' | 'blocked';

export interface ReviewValidationFinding {
  code: string;
  message: string;
  field: string | null;
  severity: ReviewValidationSeverity;
  fixability: ReviewValidationFixability;
  source: 'review_validator' | 'scan_validation' | 'critic';
}

export interface ReviewValidationReport {
  verdict: ReviewValidationVerdict;
  summary: string;
  findings: ReviewValidationFinding[];
  blockingCount: number;
  autoFixableCount: number;
  manualReviewCount: number;
  warningCount: number;
  duplicateWarningCount: number;
  provenance: string[];
}

export interface ReviewActionCapabilities {
  approve: boolean;
  rescan: boolean;
  manualEdit: boolean;
  gmailSearch: boolean;
  aiRepair: boolean;
  reclassify: boolean;
  markDuplicate: boolean;
  fullPipelineRescan: boolean;
  delete: boolean;
}

export interface ReviewRecordSnapshot {
  kind: Exclude<ReviewItemKind, 'scanJob'>;
  counterpartyName: string | null;
  invoiceNumber: string | null;
  amount: number | null;
  vat: number | null;
  totalAmount: number | null;
  date: string | null;
  taxId: string | null;
  currency: string | null;
  documentType: string | null;
  category: string | null;
  branch: string | null;
  address: string | null;
  paymentMethod: string | null;
  cardLastFour: string | null;
  installments: number | null;
}

export interface ReviewRecordPatch {
  counterpartyName?: string | null;
  invoiceNumber?: string | null;
  amount?: number | null;
  vat?: number | null;
  totalAmount?: number | null;
  date?: string | null;
  taxId?: string | null;
  currency?: string | null;
  documentType?: string | null;
  category?: string | null;
  branch?: string | null;
  address?: string | null;
  paymentMethod?: string | null;
  cardLastFour?: string | null;
  installments?: number | null;
}

export interface ReviewRescanRecordResult {
  mode: 'record_repair';
  suggestedPatch: ReviewRecordPatch;
  currentValidation: ReviewValidationReport;
  validation: ReviewValidationReport;
  meta: Record<string, unknown>;
}
