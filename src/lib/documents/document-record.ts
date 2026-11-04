export type DocumentType =
  | 'income_invoice'
  | 'expense_invoice'
  | 'receipt'
  | 'payment_report'
  | 'unknown';

export type DocumentStatus =
  | 'imported'
  | 'parsed'
  | 'needs_review'
  | 'approved'
  | 'duplicate'
  | 'excluded'
  | 'exported';

export type DocumentSource = 'gmail' | 'manual_upload' | 'camera_scan';

export type ExtractionSource = 'template' | 'regex' | 'gemini' | 'manual';

export type DuplicateStatus = 'unique' | 'duplicate' | 'possible_duplicate';

export interface DocumentRecord {
  id: string;
  userId: string;

  source: DocumentSource;
  documentType: DocumentType;
  status: DocumentStatus;

  period: string;
  emailMessageId?: string;
  senderEmail?: string;
  receivedAt?: string;

  fileName: string;
  filePath: string;
  fileHash: string;

  documentNumber?: string;
  relatedDocumentNumber?: string;
  issuedAt?: string;

  issuerName?: string;
  issuerTaxId?: string;

  receiverName?: string;
  receiverTaxId?: string;

  subtotal?: number;
  vatRate?: number;
  vatAmount?: number;
  total?: number;
  currency?: string;

  withholdingTaxRate?: number;
  withholdingTaxAmount?: number;
  netPayment?: number;

  confidence: number;
  extractionSource: ExtractionSource;
  duplicateStatus?: DuplicateStatus;
  matchedDocumentId?: string;
  notes?: string;

  createdAt: string;
  updatedAt: string;
}

export interface BusinessProfile {
  userId: string;
  businessNameHe?: string;
  businessNameEn?: string;
  taxId: string;
  accountantName?: string;
  accountantEmail?: string;
  defaultReportingMode: 'monthly' | 'bimonthly';
}

export interface ImportJob {
  id: string;
  userId: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  fromDate: string;
  toDate: string;
  emailsFound: number;
  attachmentsDownloaded: number;
  documentsParsed: number;
  needsReview: number;
  duplicates: number;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExportJob {
  id: string;
  userId: string;
  period: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  approvedIncome: number;
  approvedExpenses: number;
  paymentReports: number;
  needsReview: number;
  duplicates: number;
  storagePath?: string;
  downloadUrl?: string;
  mode?: 'draft' | 'final';
  taxSessionId?: string;
  readiness?: AccountantPackageReadiness;
  driveFolderId?: string;
  driveFolderUrl?: string;
  summaryDocumentUrl?: string;
  zipDownloadUrl?: string;
  artifactManifest?: AccountantPackageArtifact[];
  warnings?: AccountantPackageIssue[];
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AccountantPackageIssue {
  code: string;
  message: string;
  documentId?: string;
}

export interface AccountantPackageArtifact {
  path: string;
  checksum?: string;
  size: number;
  documentId?: string;
}

export interface AccountantPackageReadiness {
  readyForFinal: boolean;
  blockers: AccountantPackageIssue[];
  warnings: AccountantPackageIssue[];
  counts: {
    income: number;
    expenses: number;
    supporting: number;
    needsReview: number;
    duplicates: number;
    outsidePeriod: number;
    missingDocuments: number;
  };
  totals: {
    incomeNet: number;
    incomeVat: number;
    incomeGross: number;
    expenseNet: number;
    expenseVat: number;
    expenseGross: number;
    withholdingTax: number;
    netVat: number;
  };
}

/** Documents that need manual review based on quality criteria */
export function shouldNeedsReview(doc: Partial<DocumentRecord>): boolean {
  if (doc.documentType === 'unknown') return true;
  if (!doc.documentNumber) return true;
  if (!doc.issuedAt) return true;
  if (!doc.total) return true;
  if (!doc.issuerName) return true;
  if (!doc.receiverName) return true;
  if (doc.confidence !== undefined && doc.confidence < 0.85) return true;
  if (doc.duplicateStatus === 'possible_duplicate') return true;

  // VAT math check when subtotal + vatAmount are present
  if (doc.subtotal && doc.vatAmount && doc.total) {
    const computed = Math.round((doc.subtotal + doc.vatAmount) * 100) / 100;
    const actual = Math.round(doc.total * 100) / 100;
    if (Math.abs(computed - actual) > 0.02) return true;
  }

  return false;
}

/** Derive the bimonthly or monthly period string (YYYY-MM) from a date */
export function periodFromDate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}
