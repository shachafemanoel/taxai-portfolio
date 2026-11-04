/**
 * Israeli VAT Reporting Types
 * Based on israeli-vat-reporting skill
 */

import type { ExpectedDocumentRule } from '@/lib/expected-documents';

export type BusinessType = 'osek_morsheh' | 'osek_patur' | 'amuta' | 'chevra';
export type ReportingPeriod = 'monthly' | 'bimonthly' | 'annual';
export type TransactionType = 'standard' | 'zero_rated' | 'exempt';
export type ClaimEligibility = 'claimable' | 'needs_review' | 'not_claimable';

export interface VATConfiguration {
  businessType: BusinessType;
  reportingPeriod: ReportingPeriod;
  annualTurnover: number;
  taxId: string;
  businessName: string;
  vatRate: number; // 0.18 as of 2025
  driveFolderId?: string;
  spreadsheetId?: string;
  businessDescription?: string;
  expectedDocumentRules?: ExpectedDocumentRule[];
}

export interface VATTransaction {
  id: string;
  date: Date;
  amount: number; // Pre-VAT amount in original currency
  vat: number;   // VAT in original currency
  totalAmount: number; // Total in original currency
  type: TransactionType;
  category?: string;
  description: string;
  invoiceNumber?: string;
  taxId?: string;
  isDeductible?: boolean;
  /** Bug 4 fix: withholding tax from both invoices and expenses */
  withholdingTax?: number;
  claimEligibility?: ClaimEligibility;
  deductibleVat?: number;
  blockedVat?: number;
  allocationNumberRequired?: boolean;
  allocationNumberPresent?: boolean;
  reviewReasons?: string[];
  /** Foreign currency fields — populated when currency !== 'ILS' */
  foreignCurrency?: string;
  exchangeRate?: number;   // Bank of Israel representative rate (1 unit of foreign = X ILS)
  amountIls?: number;      // totalAmount converted to ILS for VAT calculation purposes
  /** True when supplier is Osek Patur (VAT-exempt) — no input VAT deductible */
  vatExemptSupplier?: boolean;
}

export interface VATReport {
  period: string; // Format: "2026-01" or "2026-01-02" for bi-monthly
  totalSalesInclVat: number;      // Field 1
  zeroRatedSales: number;         // Field 2
  exemptSales: number;            // Field 3
  outputVat: number;              // Field 4
  totalPurchasesInclVat: number;  // Field 5
  inputVatClaimed: number;        // Field 6
  netVat: number;                 // Field 7
  adjustments: number;            // Field 8
  amountDue: number;              // Field 9
  /** May be an ISO string after JSON from the API */
  deadline: Date | string;
  filingStatus: 'draft' | 'ready' | 'submitted' | 'paid';
}

export interface VATSummary {
  period: string;
  totalIncome: number;
  totalExpenses: number;
  outputVat: number;
  inputVat: number;
  netVat: number;
  withholdingTax: number;
  nextDeadline: Date;
  reportingPeriod: ReportingPeriod;
  isDue: boolean;
  blockedInputVat?: number;
  blockedExpenseCount?: number;
  claimReadyInputVat?: number;
}
export interface VATInsight {
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'error';
  category?: string;
  suggestedAction?: string;
  action?: string;
}

export interface DeductionRule {
  category: string;
  deductibleRatio: number; // 0 to 1
  notes: string;
}

export interface ExpenseVatSplitAllocation {
  category: string;
  categoryHe: string;
  amount: number;
  deductibleRatio: number;
  deductibleVat: number;
  blockedVat: number;
}

export interface ExpenseVatAssessment {
  claimEligibility: ClaimEligibility;
  deductibilityRatio: number;
  deductibleVat: number;
  blockedVat: number;
  isRecognizedTaxInvoice: boolean;
  allocationNumber?: string | null;
  allocationNumberRequired: boolean;
  allocationNumberPresent: boolean;
  deductionRule: string;
  reviewReasons: string[];
  splitAllocations: ExpenseVatSplitAllocation[];
  categoryCode?: number;
  foreignCurrency?: string;
  exchangeRate?: number;
  amountIls?: number;
  vatExemptSupplier?: boolean;
}

export interface VatBlockedExpenseSummary {
  expenseId: string;
  description: string;
  vat: number;
  claimEligibility: ClaimEligibility;
  reviewReasons: string[];
  allocationNumberRequired: boolean;
  allocationNumberPresent: boolean;
}

export interface VatFilingReadiness {
  claimReadyInputVat: number;
  blockedInputVat: number;
  blockedExpenseCount: number;
  complianceIssues: string[];
  readinessNotes: string[];
  riskFlags: string[];
  blockedExpenses: VatBlockedExpenseSummary[];
  manualDeadline: string;
  onlineDeadline: string;
  detailedPaymentDeadline: string;
  ready: boolean;
}

export const VAT_DEDUCTION_RULES: Record<string, DeductionRule> = {
  office:               { category: 'office',               deductibleRatio: 1.0,  notes: 'Fully deductible' },
  fuel:                 { category: 'fuel',                 deductibleRatio: 2/3,  notes: 'Vehicle expenses: 2/3 deductible per Israeli tax law' },
  food:                 { category: 'food',                 deductibleRatio: 0.0,  notes: 'Entertainment/meals: Not deductible' },
  software:             { category: 'software',             deductibleRatio: 1.0,  notes: 'Fully deductible' },
  transport:            { category: 'transport',            deductibleRatio: 2/3,  notes: 'Vehicle related: 2/3 deductible' },
  electricity:          { category: 'electricity',          deductibleRatio: 1.0,  notes: 'Fully deductible' },
  water:                { category: 'water',                deductibleRatio: 1.0,  notes: 'Fully deductible' },
  telecom:              { category: 'telecom',              deductibleRatio: 1.0,  notes: 'Fully deductible' },
  insurance:            { category: 'insurance',            deductibleRatio: 1.0,  notes: 'Fully deductible' },
  rent:                 { category: 'rent',                 deductibleRatio: 1.0,  notes: 'Fully deductible' },
  accounting:           { category: 'accounting',           deductibleRatio: 1.0,  notes: 'Fully deductible' },
  marketing:            { category: 'marketing',            deductibleRatio: 1.0,  notes: 'Fully deductible' },
  professional_services:{ category: 'professional_services',deductibleRatio: 1.0,  notes: 'Fully deductible' },
  vehicle:              { category: 'vehicle',              deductibleRatio: 2/3,  notes: 'Vehicle expenses: 2/3 deductible per Israeli tax law' },
  entertainment:        { category: 'entertainment',        deductibleRatio: 0.0,  notes: 'Not deductible' },
  gifts:                { category: 'gifts',                deductibleRatio: 0.0,  notes: 'Not deductible' },
  salary:               { category: 'salary',               deductibleRatio: 0.0,  notes: 'Payroll: no input VAT to deduct' },
  subcontractors:       { category: 'subcontractors',       deductibleRatio: 1.0,  notes: 'Fully deductible if tax invoice issued' },
  travel:               { category: 'travel',               deductibleRatio: 1.0,  notes: 'Fully deductible (business travel)' },
  depreciation:         { category: 'depreciation',         deductibleRatio: 0.0,  notes: 'Depreciation is non-cash; no VAT applicable' },
  other:                { category: 'other',                deductibleRatio: 1.0,  notes: 'Default: fully deductible (verify with accountant)' },
};

/**
 * Israeli Tax Authority expense category codes (כרטיסי הוצאה).
 * Per il-invoice-organizer skill Step 4 — used for accountant-ready export.
 */
export interface ILExpenseCategoryCode {
  code: number;
  nameHe: string;
  nameEn: string;
  internalCategory: string; // Maps to VAT_DEDUCTION_RULES key
  deductibleRatio: number;
}

export const IL_EXPENSE_CATEGORY_CODES: ILExpenseCategoryCode[] = [
  { code: 10,  nameHe: 'שכר עבודה',          nameEn: 'Salary & Wages',          internalCategory: 'salary',               deductibleRatio: 0.0 },
  { code: 20,  nameHe: 'קבלני משנה',           nameEn: 'Subcontractors',          internalCategory: 'subcontractors',       deductibleRatio: 1.0 },
  { code: 30,  nameHe: 'שכירות',               nameEn: 'Rent',                    internalCategory: 'rent',                 deductibleRatio: 1.0 },
  { code: 40,  nameHe: 'חומרי משרד',           nameEn: 'Office Supplies',         internalCategory: 'office',               deductibleRatio: 1.0 },
  { code: 50,  nameHe: 'תקשורת',               nameEn: 'Communications & Hosting', internalCategory: 'telecom',             deductibleRatio: 1.0 },
  { code: 60,  nameHe: 'שירותים מקצועיים',     nameEn: 'Professional Services',   internalCategory: 'professional_services',deductibleRatio: 1.0 },
  { code: 70,  nameHe: 'רכב',                  nameEn: 'Vehicle Expenses',        internalCategory: 'vehicle',              deductibleRatio: 2/3 },
  { code: 80,  nameHe: 'נסיעות',               nameEn: 'Travel',                  internalCategory: 'travel',               deductibleRatio: 1.0 },
  { code: 90,  nameHe: 'שיווק ופרסום',         nameEn: 'Marketing & Advertising', internalCategory: 'marketing',            deductibleRatio: 1.0 },
  { code: 100, nameHe: 'ביטוח',                nameEn: 'Insurance',               internalCategory: 'insurance',            deductibleRatio: 1.0 },
  { code: 110, nameHe: 'פחת',                  nameEn: 'Depreciation',            internalCategory: 'depreciation',         deductibleRatio: 0.0 },
  { code: 999, nameHe: 'הוצאות אחרות',         nameEn: 'Other',                   internalCategory: 'other',                deductibleRatio: 1.0 },
];

/** Map internal string category to IL Tax Authority code */
export function getILCategoryCode(category: string): ILExpenseCategoryCode {
  return (
    IL_EXPENSE_CATEGORY_CODES.find((c) => c.internalCategory === category) ??
    IL_EXPENSE_CATEGORY_CODES.find((c) => c.code === 999)!
  );
}
