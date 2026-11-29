import type { DocumentRecord } from '@/lib/documents/document-record';

/** Expected extraction result for a Wolt income invoice (tax invoice DEMO-INV-001). */
export const WOLT_INCOME_INVOICE_FIELDS: Partial<DocumentRecord> = {
  documentType: 'income_invoice',
  documentNumber: 'DEMO-INV-001',
  issuerTaxId: '123456782',    // Wolt Israel tax ID
  receiverTaxId: '000000018',  // Synthetic freelancer tax ID (checksum-valid)
  subtotal: 1000.00,
  vatRate: 17,
  vatAmount: 170.00,
  total: 1170.00,
  currency: 'ILS',
};

/** Sample PDF text that would appear in a Wolt income invoice. */
export const WOLT_INCOME_INVOICE_TEXT = `
חשבונית מס
מספר מסמך: DEMO-INV-001
מספר עוסק מורשה מוציא: 123456782
מספר עוסק מורשה מקבל: 000000018
סכום לפני מע"מ: 1000.00
מע\"מ (17%): 170.00
סה\"כ לתשלום: 1170.00
`;
