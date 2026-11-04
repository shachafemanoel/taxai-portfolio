import type { DocumentRecord } from '@/lib/documents/document-record';

/** Expected extraction result for a Wolt payment report (withholding tax report #116000013). */
export const WOLT_PAYMENT_REPORT_FIELDS: Partial<DocumentRecord> = {
  documentType: 'payment_report',
  documentNumber: '116000013',
  relatedDocumentNumber: '111000013',
  receiverTaxId: '123456782',   // Wolt Israel tax ID (receiver of payment report)
  withholdingTaxRate: 5,
  withholdingTaxAmount: 31.04,
  netPayment: 589.79,
  total: 620.83,
  currency: 'ILS',
};

/** Sample PDF text that would appear in a Wolt withholding tax (ניכוי במקור) report. */
export const WOLT_PAYMENT_REPORT_TEXT = `
אישור ניכוי מס במקור
מספר מסמך: 116000013
מסמך קשור: 111000013
מספר עוסק מורשה: 123456782
ניכוי במקור (5%): 31.04
סה"כ לפני ניכוי: 620.83
סכום לתשלום נטו: 589.79
`;
