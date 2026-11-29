import type { DocumentRecord } from '@/lib/documents/document-record';

/** Expected extraction result for a Wolt payment report (withholding tax report DEMO-REP-001). */
export const WOLT_PAYMENT_REPORT_FIELDS: Partial<DocumentRecord> = {
  documentType: 'payment_report',
  documentNumber: 'DEMO-REP-001',
  relatedDocumentNumber: 'DEMO-INV-001',
  receiverTaxId: '123456782',   // Wolt Israel tax ID (receiver of payment report)
  withholdingTaxRate: 5,
  withholdingTaxAmount: 58.50,
  netPayment: 1111.50,
  total: 1170.00,
  currency: 'ILS',
};

/** Sample PDF text that would appear in a Wolt withholding tax (ניכוי במקור) report. */
export const WOLT_PAYMENT_REPORT_TEXT = `
אישור ניכוי מס במקור
מספר מסמך: DEMO-REP-001
מסמך קשור: DEMO-INV-001
מספר עוסק מורשה: 123456782
ניכוי במקור (5%): 58.50
סה"כ לפני ניכוי: 1170.00
סכום לתשלום נטו: 1111.50
`;
