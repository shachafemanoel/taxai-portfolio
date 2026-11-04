import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInvoiceAgingSummary, buildUtilityBillStatus } from './summary';

test('invoice aging buckets pending invoices and totals by client', () => {
  const now = new Date('2026-07-01T00:00:00Z');
  const summary = buildInvoiceAgingSummary([
    {
      id: 'current',
      senderName: 'Client A',
      totalAmount: 1_000,
      paidAmount: 100,
      paymentStatus: 'pending',
      dueDate: '2026-06-20T00:00:00Z',
      date: '2026-06-01T00:00:00Z',
    },
    {
      id: 'days30',
      senderName: 'Client A',
      totalAmount: 2_000,
      paidAmount: 0,
      paymentStatus: 'pending',
      dueDate: '2026-05-20T00:00:00Z',
      date: '2026-05-01T00:00:00Z',
    },
    {
      id: 'paid',
      senderName: 'Client B',
      totalAmount: 3_000,
      paidAmount: 3_000,
      paymentStatus: 'paid',
      dueDate: '2026-02-01T00:00:00Z',
    },
  ], 'osek_murshe', now);

  assert.equal(summary.current.count, 1);
  assert.equal(summary.days30.count, 1);
  assert.equal(summary.totalOutstanding, 2_900);
  assert.equal(summary.byClient[0].clientName, 'Client A');
  assert.equal(summary.byClient[0].totalOutstanding, 2_900);
});

test('invoice aging flags missing allocation number for osek murshe threshold invoices', () => {
  const summary = buildInvoiceAgingSummary([
    {
      id: 'inv-1',
      senderName: 'Big Client',
      amount: 5_001,
      vat: 900.18,
      totalAmount: 5_901.18,
      paidAmount: 0,
      paymentStatus: 'pending',
      documentType: 'tax_invoice',
      date: '2026-06-02T00:00:00Z',
    },
  ], 'osek_murshe', new Date('2026-06-10T00:00:00Z'));

  assert.equal(summary.allocationIssues.length, 1);
  assert.equal(summary.allocationIssues[0].invoiceId, 'inv-1');
});

test('utility status marks matching missing document alerts', () => {
  const status = buildUtilityBillStatus([
    { label: 'חשמל', message: 'חסרה הוצאה צפויה "חשמל" עבור יוני' },
  ]);

  assert.equal(status.find((item) => item.provider === 'חשמל')?.status, 'missing');
  assert.equal(status.find((item) => item.provider === 'מים')?.status, 'tracked');
});
