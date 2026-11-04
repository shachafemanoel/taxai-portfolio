import type { ReportingPeriod } from '@/lib/vat/types';
import type { SkillId } from '@/lib/chat/skill-types';

export interface AssistantOverviewSource {
  period: string;
  totalIncome: number;
  totalExpenses: number;
  vatToPay: number;
  netProfit: number;
  insights?: {
    summary?: string;
    warnings?: string[];
    businessHealthScore?: number;
  } | null;
}

export interface AssistantProductStateSource {
  reviewQueue: {
    total: number;
    invoices: number;
    expenses: number;
    scanJobs: number;
  };
  documentSummary: {
    totalDocuments: number;
    missingAlerts: number;
    expectedRuleSuggestionsCount: number;
  };
  automation: {
    gmailConnected: boolean;
    autoScanEnabled: boolean;
    autoReportEnabled: boolean;
    autoApprovalEnabled: boolean;
    autoApprovalThreshold: number;
    lastAutoScan: string | null;
    lastReportSent: string | null;
    importedFromGmail: number;
    autoImportedDocuments: number;
    documentsNeedingReview: number;
    blockedDocuments: number;
  };
  aging: {
    pendingInvoicesCount: number;
    pendingInvoicesTotal: number;
    overdueInvoicesCount: number;
    overdueInvoicesTotal: number;
  };
  businessProfile: {
    businessType: string;
    osekPaturThreshold: number;
    annualIncomeSoFar: number;
  };
}

export interface AssistantDashboardData {
  period: string;
  periodLabel: string;
  reportingPeriod: ReportingPeriod;
  months: string[];
  summary: {
    totalIncome: number;
    totalExpenses: number;
    vatToPay: number;
    netProfit: number;
    insightsSummary?: string;
    warnings: string[];
    businessHealthScore?: number;
  };
  reviewQueue: AssistantProductStateSource['reviewQueue'];
  documentSummary: AssistantProductStateSource['documentSummary'];
  automation: AssistantProductStateSource['automation'];
  businessProfile: {
    businessType: 'osek_mursheh' | 'osek_patur' | 'esek_zair' | 'company';
    osekPaturThreshold: number;
    annualIncomeSoFar: number;
  };
  aging: {
    pendingInvoicesCount: number;
    pendingInvoicesTotal: number;
    overdueInvoicesCount: number;
    overdueInvoicesTotal: number;
  };
  widgets: AssistantWidget[];
}

export interface OverviewAssistantWidget {
  type: 'overview';
  period: string;
  periodLabel: string;
  totalIncome: number;
  totalExpenses: number;
  vatToPay: number;
  netProfit: number;
  reviewQueueCount: number;
  missingDocumentsCount: number;
  gmailConnected: boolean;
  insightsSummary?: string;
  businessHealthScore?: number;
}

export interface VatSnapshotAssistantWidget {
  type: 'vat_snapshot';
  period: string;
  periodLabel: string;
  amountDue: number;
  outputVat: number;
  inputVatClaimed: number;
  blockedInputVat: number;
  filingStatus: string;
  complianceIssues: string[];
}

export interface ReviewQueueAssistantWidget {
  type: 'review_queue';
  total: number;
  invoices: number;
  expenses: number;
  scanJobs: number;
  missingDocumentsCount: number;
}

export interface TaxEstimateAssistantWidget {
  type: 'tax_estimate';
  taxYear: number;
  projectedTaxableIncome: number;
  totalEstimatedTaxBurden: number;
  suggestedMonthlyAdvance: number;
  estimatedIncomeTax: number;
  estimatedNationalInsurance: number;
  guidance?: string;
}

export interface NotificationAssistantWidget {
  type: 'notification';
  severity: 'info' | 'warning' | 'urgent';
  title: string;
  body: string;
  actionLabel?: string;
  actionSkill?: SkillId;
}

export type AssistantWidget =
  | OverviewAssistantWidget
  | VatSnapshotAssistantWidget
  | ReviewQueueAssistantWidget
  | TaxEstimateAssistantWidget
  | NotificationAssistantWidget;

export type AssistantIntent =
  | 'vat'
  | 'receipt'
  | 'financial_analysis'
  | 'tax_planning'
  | 'generic';
