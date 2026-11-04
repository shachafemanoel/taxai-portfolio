import type { TaxSessionStatus } from '@/lib/types/domain';

export type { TaxSessionStatus };

export type SessionPermissionKey = 'upload' | 'review' | 'edit' | 'close' | 'reopen';

export interface SessionStatusConfig {
  label: string;
  color: string;
  badgeVariant: 'default' | 'secondary' | 'destructive' | 'outline';
  permissions: Partial<Record<SessionPermissionKey, boolean>>;
}

export interface TaxSessionSummary {
  id: string;
  status: TaxSessionStatus;
  taxYear: number;
  periodType: string;
  periodStart: string | Date;
  periodEnd: string | Date;
  label?: string | null;
  createdAt: string | Date;
}

export interface TaxSessionCounts {
  invoices: number;
  expenses: number;
  scanJobs: number;
  reviewQueue: number;
}

export interface TaxSessionDetails extends TaxSessionSummary {
  businessId: string;
  userId: string;
  lockedAt?: string | Date | null;
  closedAt?: string | Date | null;
  updatedAt: string | Date;
}

export interface AgentRunWithTools {
  id: string;
  agentType: string;
  status: string;
  startedAt: string | Date;
  completedAt?: string | Date | null;
  toolRuns: Array<{
    id: string;
    toolType: string;
    status: string;
    startedAt: string | Date;
    completedAt?: string | Date | null;
  }>;
}

export interface DocumentListItem {
  id: string;
  kind: 'invoice' | 'expense';
  date?: string | Date | null;
  amount?: number | null;
  currency?: string | null;
  vendor?: string | null;
  aiStatus?: string | null;
  taxSessionId?: string | null;
  createdAt: string | Date;
}
