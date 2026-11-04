import type { DocumentRecord } from '@/lib/documents/document-record';

/** Expected extraction result for a Wolt income invoice (tax invoice #111000013). */
export const WOLT_INCOME_INVOICE_FIELDS: Partial<DocumentRecord> = {
  documentType: 'income_invoice',
  documentNumber: '111000013',
  issuerTaxId: '123456782',    // Wolt Israel tax ID
  receiverTaxId: '515887156',  // Freelancer tax ID
  subtotal: 530.63,
  vatRate: 17,
  vatAmount: 90.20,
  total: 620.83,
  currency: 'ILS',
};

/** Sample PDF text that would appear in a Wolt income invoice. */
export const WOLT_INCOME_INVOICE_TEXT = `
חשבונית מס
מספר מסמך: 111000013
מספר עוסק מורשה מוציא: 123456782
מספר עוסק מורשה מקבל: 515887156
סכום לפני מע"מ: 530.63
מע"מ (17%): 90.20
סה"כ לתשלום: 620.83
`;
