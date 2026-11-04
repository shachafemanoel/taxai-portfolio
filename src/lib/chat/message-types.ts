import type { AssistantWidget } from '@/lib/dashboard/assistant-types';
import type { SkillChip, SkillId } from './skill-types';

export type { SkillId, SkillChip };

// Base fields shared by all message types
interface BaseMessage {
  id: string;
  role: 'assistant' | 'user';
  timestamp: Date;
}

export interface TextMessage extends BaseMessage {
  type: 'text';
  text: string;
  isStreaming?: boolean;
}

export interface ThinkingMessage extends BaseMessage {
  type: 'thinking';
}

export interface UploadProgressMessage extends BaseMessage {
  type: 'upload_progress';
  fileName: string;
  fileSize: number;
  status: 'queued' | 'uploading' | 'processing' | 'needs_input' | 'duplicate' | 'success' | 'error';
  scanJobId?: string;
  errorMsg?: string;
  progressIndex?: number;
  progressTotal?: number;
  aiData?: {
    senderName?: string;
    totalAmount?: number;
    category?: string;
    isIncome?: boolean;
  };
  interruptPayload?: {
    missing: {
      totalAmount?: boolean;
      invoiceNumber?: boolean;
    };
    hintInvoiceNumber?: string;
    classificationHint?: string;
  };
}

export interface FinancialSummaryCard extends BaseMessage {
  type: 'financial_summary_card';
  period: string;
  periodLabel: string;
  totalIncome: number;
  totalExpenses: number;
  vatToPay: number;
  netProfit: number;
  reviewQueueCount: number;
  missingDocumentsCount: number;
  isLoading: boolean;
  insights?: string;
}

export interface SkillChipsMessage extends BaseMessage {
  type: 'skill_chips';
  chips: SkillChip[];
}

export interface NotificationCard extends BaseMessage {
  type: 'notification_card';
  severity: 'info' | 'warning' | 'urgent';
  title: string;
  body: string;
  actionLabel?: string;
  actionSkill?: SkillId;
}

export interface SkillResultMessage extends BaseMessage {
  type: 'skill_result';
  skill: SkillId;
  title: string;
  summary: string;
  data?: unknown;
  actionLabel?: string;
}

export interface AssistantWidgetMessage extends BaseMessage {
  type: 'assistant_widget';
  widget: AssistantWidget;
}

export type ChatMessage =
  | TextMessage
  | ThinkingMessage
  | UploadProgressMessage
  | FinancialSummaryCard
  | SkillChipsMessage
  | NotificationCard
  | SkillResultMessage
  | AssistantWidgetMessage;
