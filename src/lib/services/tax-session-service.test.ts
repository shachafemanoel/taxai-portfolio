import test from 'node:test';
import assert from 'node:assert/strict';
import { TaxSessionService } from '@/lib/services/tax-session-summary-service';

test('TaxSessionService.getSessionVat requests VAT summary scoped to taxSessionId', async () => {
  const calls: Array<{ userId: string; periodOverride: string | null | undefined; taxSessionId?: string }> = [];
  const service = new TaxSessionService(async (userId, periodOverride, options) => {
    calls.push({ userId, periodOverride, taxSessionId: options?.taxSessionId });
    return {
      period: '2026-03',
      totalIncome: 1000,
      totalExpenses: 100,
      outputVat: 180,
      inputVat: 18,
      netVat: 162,
      withholdingTax: 0,
      nextDeadline: new Date('2026-05-15'),
      reportingPeriod: 'bimonthly',
      isDue: false,
      blockedInputVat: 0,
      blockedExpenseCount: 0,
      claimReadyInputVat: 18,
    };
  });

  const vat = await service.getSessionVat('user_1', 'session_123');

  assert.deepEqual(calls, [{ userId: 'user_1', periodOverride: null, taxSessionId: 'session_123' }]);
  assert.equal(vat.taxSessionId, 'session_123');
  assert.equal(vat.period, '2026-03');
});
