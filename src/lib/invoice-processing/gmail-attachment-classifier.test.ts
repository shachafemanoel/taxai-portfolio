import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyGmailAttachmentRole,
  isPaymentNotificationDocumentText,
  isPaymentReceiptDocumentText,
  isTaxComplianceArchiveDocumentText,
  isWithholdingTaxDocumentText,
} from '@/lib/gmail/attachment-classifier';

test('classifyGmailAttachmentRole keeps payment notices as supporting evidence', () => {
  const notice = `
    הודעת תשלום
    מספר חשבונית ספק 143999-0000002
    סכום ברוטו 118.00
    סכום לתשלום 112.10
    במידה ויש ניכוי מס במקור, סכום זה זוכה מהתשלום
  `;
  assert.equal(isPaymentNotificationDocumentText(notice), true);
  assert.equal(classifyGmailAttachmentRole({ filename: 'payment.pdf', rawText: notice }), 'supporting_report');
  assert.equal(classifyGmailAttachmentRole({ filename: 'payment.pdf', rawText: 'םולשת תעדוה' }), 'supporting_report');
});

test('classifyGmailAttachmentRole marks Dalkan S file as primary invoice', () => {
  assert.equal(
    classifyGmailAttachmentRole({
      filename: 'DR0000049133_002033904S_202602.pdf',
      mimeType: 'application/pdf',
    }),
    'primary_invoice',
  );
});

test('classifyGmailAttachmentRole keeps a receipt with withholding as a payment receipt', () => {
  const receiptText = `
    קבלה (דוח על תשלומים) 116000106
    סה"כ הכנסות: 652.43
    אחוז ניכוי במקור: 5.00%
    סכום הניכוי: -32.62
    סכום סופי לתשלום: 619.81
  `;

  assert.equal(isPaymentReceiptDocumentText(receiptText, 'receipt.pdf'), true);
  assert.equal(
    classifyGmailAttachmentRole({ filename: 'receipt.pdf', rawText: receiptText }),
    'payment_receipt',
  );
});

test('classifyGmailAttachmentRole recognizes reversed Hebrew payment receipt text', () => {
  assert.equal(
    classifyGmailAttachmentRole({
      filename: 'receipt.pdf',
      rawText: '116999001 (םימולשת לע חוד) הלבק\n5.00% :רוקמב יוכינ זוחא',
    }),
    'payment_receipt',
  );
});

test('classifyGmailAttachmentRole keeps a combined tax invoice receipt as the tax document', () => {
  assert.equal(
    classifyGmailAttachmentRole({
      filename: 'document.pdf',
      rawText: 'חשבונית מס / קבלה מספר 123 סה״כ 118.00',
    }),
    'primary_invoice',
  );
});

test('classifyGmailAttachmentRole marks Dalkan D1/D2 files as supporting reports', () => {
  assert.equal(
    classifyGmailAttachmentRole({
      filename: 'DR0000049133_002033904D1_202602.pdf',
      mimeType: 'application/pdf',
    }),
    'supporting_report',
  );
  assert.equal(
    classifyGmailAttachmentRole({
      filename: 'DR0000049133_002033904D2_202602.pdf',
      mimeType: 'application/pdf',
    }),
    'supporting_report',
  );
});

test('classifyGmailAttachmentRole preserves withholding and tax archive patterns', () => {
  assert.equal(isWithholdingTaxDocumentText('אישור ניכוי מס במקור לשנת 2026'), true);
  assert.equal(isTaxComplianceArchiveDocumentText('דוח מע"מ תקופתי', '', 'vat.pdf'), true);
  assert.equal(
    classifyGmailAttachmentRole({
      filename: 'withholding.pdf',
      rawText: 'withholding tax certificate',
    }),
    'withholding_tax',
  );
});
