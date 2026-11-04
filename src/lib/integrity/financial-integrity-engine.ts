export type IntegritySeverity = 'info' | 'warning' | 'critical';

export type IntegrityIssue = {
  code: string;
  severity: IntegritySeverity;
  reason: string;
  field?: string;
  deterministic: boolean;
  suggestedFix?: string;
};

export type IntegrityReport = {
  status: 'valid' | 'invalid' | 'needs_attention';
  issues: IntegrityIssue[];
  validatedAt: string;
  version: string;
};

export interface IntegrityCheckableDocument {
  amount?: number | null;
  vat?: number | null;
  totalAmount?: number | null;
  currency?: string | null;
  documentType?: string | null;
  taxId?: string | null; // Sender or supplier
  invoiceNumber?: string | null;
}

export class FinancialIntegrityEngine {
  private static readonly ILS_CURRENCIES = new Set(['ILS', 'NIS']);
  private static readonly SUPPORTED_CURRENCIES = new Set(['ILS', 'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'CHF', 'JPY', 'NIS']);
  private static readonly MATH_TOLERANCE = 1.5; // Accept small rounding issues
  
  static validate(doc: IntegrityCheckableDocument): IntegrityReport {
    const issues: IntegrityIssue[] = [];

    // 1. Math Correctness
    if (doc.amount != null && doc.vat != null && doc.totalAmount != null) {
      if (doc.amount >= 0 && doc.totalAmount >= 0) {
        const expectedTotal = doc.amount + doc.vat;
        if (Math.abs(expectedTotal - doc.totalAmount) > this.MATH_TOLERANCE) {
          issues.push({
            code: 'MATH_MISMATCH',
            severity: 'critical',
            reason: `subtotal (${doc.amount}) + VAT (${doc.vat}) does not equal total (${doc.totalAmount})`,
            deterministic: true,
            suggestedFix: 'Recalculate VAT or Total based on exact OCR figures.',
          });
        }
      }
    }

    // 2. Negative Values
    if ((doc.amount != null && doc.amount < 0) || 
        (doc.totalAmount != null && doc.totalAmount < 0) || 
        (doc.vat != null && doc.vat < 0)) {
      issues.push({
        code: 'NEGATIVE_AMOUNT',
        severity: 'critical',
        reason: 'Amounts must be positive. Credit notes use positive values with a credit_note documentType.',
        deterministic: true,
      });
    }

    // 3. Currency Validation
    if (doc.currency && !this.SUPPORTED_CURRENCIES.has(doc.currency)) {
      issues.push({
        code: 'UNSUPPORTED_CURRENCY',
        severity: 'critical',
        field: 'currency',
        reason: `Currency ${doc.currency} is not recognized.`,
        deterministic: true,
      });
    }

    // 4. VAT Rate Check for ILS
    if (doc.currency && this.ILS_CURRENCIES.has(doc.currency) && doc.amount && doc.vat && doc.amount > 0) {
      const rate = doc.vat / doc.amount;
      // Accept between 10% and 22% as realistic historical/future bounds in Israel, or exactly 0
      if (doc.vat > 0 && (rate < 0.1 || rate > 0.22)) {
        issues.push({
          code: 'SUSPICIOUS_VAT_RATE',
          severity: 'warning',
          field: 'vat',
          reason: `Calculated VAT rate is ${(rate * 100).toFixed(1)}%. Normal ranges are 16-18%.`,
          deterministic: true,
        });
      }
    }

    // 5. Tax ID Validation (Israel)
    if (doc.taxId) {
      const digits = doc.taxId.replace(/\D/g, '');
      if (digits.length > 0 && (digits.length < 8 || digits.length > 10)) {
        issues.push({
          code: 'INVALID_TAX_ID_LENGTH',
          severity: 'warning',
          field: 'taxId',
          reason: `Tax ID has ${digits.length} digits. Israeli Tax IDs typically have 9.`,
          deterministic: true,
        });
      }
    }

    // Compute Status
    let status: IntegrityReport['status'] = 'valid';
    if (issues.some(i => i.severity === 'critical')) {
      status = 'invalid';
    } else if (issues.some(i => i.severity === 'warning')) {
      status = 'needs_attention';
    }

    return {
      status,
      issues,
      validatedAt: new Date().toISOString(),
      version: '1.0.0',
    };
  }
}
