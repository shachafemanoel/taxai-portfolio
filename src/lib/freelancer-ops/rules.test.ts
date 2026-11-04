import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFreelancerOpsProfile } from './profile';
import {
  adjustDeadlineForShabbat,
  buildThresholdMonitor,
  buildUpcomingDeadlines,
  getAllocationThresholdIls,
  requiresAllocationNumber,
} from './rules';

test('normalizes freelancer business type aliases and esek zair override', () => {
  assert.equal(normalizeFreelancerOpsProfile({ businessType: 'self_employed' }).businessType, 'osek_murshe');
  assert.equal(normalizeFreelancerOpsProfile({ businessType: 'osek_patur' }).vatFilingFrequency, 'annual');
  assert.equal(normalizeFreelancerOpsProfile({ businessType: 'osek_patur', isEsekZair: true }).businessType, 'esek_zair');
});

test('allocation threshold changes during 2026', () => {
  assert.equal(getAllocationThresholdIls(new Date('2025-12-31T00:00:00Z')), 20_000);
  assert.equal(getAllocationThresholdIls(new Date('2026-01-01T00:00:00Z')), 10_000);
  assert.equal(getAllocationThresholdIls(new Date('2026-06-01T00:00:00Z')), 5_000);
});

test('allocation number requirement applies only to VAT-bearing osek murshe tax invoices over threshold', () => {
  assert.equal(requiresAllocationNumber({
    businessType: 'osek_murshe',
    amountBeforeVat: 10_001,
    vatAmount: 1_800,
    documentType: 'tax_invoice',
    date: new Date('2026-01-10T00:00:00Z'),
  }), true);

  assert.equal(requiresAllocationNumber({
    businessType: 'osek_patur',
    amountBeforeVat: 50_000,
    vatAmount: 0,
    documentType: 'receipt',
    date: new Date('2026-01-10T00:00:00Z'),
  }), false);
});

test('patur threshold monitor reports warning bands and projection', () => {
  const monitor = buildThresholdMonitor({
    businessType: 'osek_patur',
    annualRevenue: 105_000,
    firstIncomeDate: new Date('2026-01-01T00:00:00Z'),
    now: new Date('2026-06-30T00:00:00Z'),
  });

  assert.equal(monitor.applies, true);
  assert.equal(monitor.band, 'warning_85');
  assert.equal(monitor.projectionStatus, 'available');
  assert.ok((monitor.projectedAnnualRevenue || 0) > monitor.ceiling);
});

test('shabbat deadline moves to sunday', () => {
  assert.equal(
    adjustDeadlineForShabbat(new Date('2026-01-31T00:00:00Z')).toISOString().slice(0, 10),
    '2026-02-01',
  );
});

test('detailed VAT deadline uses the 23rd', () => {
  const profile = normalizeFreelancerOpsProfile({
    businessType: 'osek_murshe',
    vatFilingFrequency: 'detailed',
  });
  const deadlines = buildUpcomingDeadlines(profile, new Date('2026-01-01T00:00:00Z'));
  const vatDeadline = deadlines.find((deadline) => deadline.type === 'vat');

  assert.equal(vatDeadline?.period, '2026-01');
  assert.equal(vatDeadline?.dueDate, '2026-02-23');
  assert.equal(vatDeadline?.sourceRule, 'detailed_vat_monthly_23');
});
