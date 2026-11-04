import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAssistantDashboardData,
  buildAssistantNotifications,
  selectChatWidgetKinds,
} from '@/lib/dashboard/assistant-widgets';

const overview = {
  period: '2026-01-02',
  totalIncome: 125000,
  totalExpenses: 41000,
  vatToPay: 7800,
  netProfit: 79000,
  insights: {
    summary: 'ההוצאות נשלטות, אבל יש פער במסמכי ספקים.',
    warnings: ['יש 2 מסמכים חסרים'],
    businessHealthScore: 8,
  },
};

const productState = {
  reviewQueue: {
    total: 4,
    invoices: 1,
    expenses: 2,
    scanJobs: 1,
  },
  documentSummary: {
    totalDocuments: 27,
    missingAlerts: 2,
    expectedRuleSuggestionsCount: 1,
  },
  automation: {
    gmailConnected: false,
    autoScanEnabled: true,
    autoReportEnabled: false,
    autoApprovalEnabled: false,
    autoApprovalThreshold: 90,
    lastAutoScan: null,
    lastReportSent: null,
    importedFromGmail: 14,
    autoImportedDocuments: 11,
    documentsNeedingReview: 4,
    blockedDocuments: 1,
  },
  aging: {
    pendingInvoicesCount: 2,
    pendingInvoicesTotal: 3000,
    overdueInvoicesCount: 1,
    overdueInvoicesTotal: 1500,
  },
  businessProfile: {
    businessType: 'osek_patur',
    osekPaturThreshold: 122833,
    annualIncomeSoFar: 85000,
  },
};

test('buildAssistantDashboardData maps overview totals and real product-state counts', () => {
  const data = buildAssistantDashboardData(overview, productState, {
    period: '2026-01-02',
    periodLabel: 'ינואר-פברואר 2026',
    reportingPeriod: 'bimonthly',
    months: ['2026-01', '2026-02'],
  });

  assert.equal(data.summary.totalIncome, 125000);
  assert.equal(data.summary.totalExpenses, 41000);
  assert.equal(data.summary.vatToPay, 7800);
  assert.equal(data.summary.netProfit, 79000);
  assert.equal(data.reviewQueue.total, 4);
  assert.equal(data.documentSummary.missingAlerts, 2);
  assert.equal(data.widgets[0]?.type, 'overview');
  assert.equal(data.widgets[1]?.type, 'review_queue');
});

test('buildAssistantNotifications emits review, missing-doc, and Gmail notices from product state', () => {
  const notifications = buildAssistantNotifications(productState);

  assert.equal(notifications.length, 3);
  assert.equal(notifications[0]?.actionSkill, 'review_queue');
  assert.equal(notifications[1]?.actionSkill, 'vat_report');
  assert.equal(notifications[2]?.actionSkill, 'gmail_import');
});

test('selectChatWidgetKinds returns the expected widgets for classified finance intents', () => {
  assert.deepEqual(selectChatWidgetKinds('vat'), ['vat_snapshot']);
  assert.deepEqual(selectChatWidgetKinds('tax_planning'), ['tax_estimate', 'vat_snapshot']);
  assert.deepEqual(selectChatWidgetKinds('financial_analysis'), ['overview', 'review_queue', 'notification']);
  assert.deepEqual(selectChatWidgetKinds('generic'), []);
});
