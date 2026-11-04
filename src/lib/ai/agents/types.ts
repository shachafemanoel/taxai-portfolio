/**
 * AI Agency System — Agent Types
 * Multi-agent architecture for automated accounting operations
 */

export type AgentName =
  | 'document-agent'
  | 'vat-agent'
  | 'expense-agent'
  | 'invoice-agent'
  | 'report-agent'
  | 'supervisor-agent';

export type AgentStatus = 'idle' | 'thinking' | 'working' | 'done' | 'error';

export type AgentTaskType =
  // Document Agent
  | 'extract_document'
  | 'classify_document'
  | 'validate_document'
  // VAT Agent
  | 'calculate_vat'
  | 'generate_vat_report'
  | 'check_vat_compliance'
  | 'estimate_vat_payment'
  // Expense Agent
  | 'categorize_expense'
  | 'check_deductibility'
  | 'summarize_expenses'
  // Invoice Agent
  | 'verify_invoice'
  | 'match_invoice'
  | 'flag_duplicate'
  | 'summarize_income'
  // Report Agent
  | 'generate_period_report'
  | 'generate_insights'
  | 'send_report'
  | 'export_report'
  // Supervisor
  | 'full_period_analysis'
  | 'auto_process_queue'
  | 'health_check';

export interface AgentMessage {
  role: 'agent' | 'user' | 'system';
  agentName?: AgentName;
  content: string;
  timestamp: Date;
  metadata?: Record<string, unknown>;
}

export interface AgentTask {
  id: string;
  type: AgentTaskType;
  agent: AgentName;
  status: AgentStatus;
  input: Record<string, unknown>;
  output?: Record<string, unknown>;
  error?: string;
  startedAt?: Date;
  completedAt?: Date;
  messages: AgentMessage[];
}

export interface AgencySession {
  sessionId: string;
  userId: string;
  tasks: AgentTask[];
  createdAt: Date;
  updatedAt: Date;
  overallStatus: 'running' | 'completed' | 'failed';
}

export interface AgentCapability {
  name: AgentName;
  displayName: string;
  displayNameHe: string;
  description: string;
  descriptionHe: string;
  tasks: AgentTaskType[];
  icon: string;
  color: string;
}

export const AGENT_CAPABILITIES: AgentCapability[] = [
  {
    name: 'document-agent',
    displayName: 'Document Agent',
    displayNameHe: 'סוכן מסמכים',
    description: 'Extracts, classifies and validates uploaded documents',
    descriptionHe: 'חילוץ, סיווג ואימות מסמכים שהועלו למערכת',
    tasks: ['extract_document', 'classify_document', 'validate_document'],
    icon: '📄',
    color: 'blue',
  },
  {
    name: 'vat-agent',
    displayName: 'VAT Agent',
    displayNameHe: 'סוכן מע"מ',
    description: 'Calculates VAT, generates reports and checks compliance',
    descriptionHe: 'חישוב מע"מ, הפקת דוחות ובדיקת תאימות לחוק',
    tasks: ['calculate_vat', 'generate_vat_report', 'check_vat_compliance', 'estimate_vat_payment'],
    icon: '🧮',
    color: 'purple',
  },
  {
    name: 'expense-agent',
    displayName: 'Expense Agent',
    displayNameHe: 'סוכן הוצאות',
    description: 'Categorizes expenses and checks VAT deductibility',
    descriptionHe: 'סיווג הוצאות ובדיקת ניכויי מע"מ לפי החוק הישראלי',
    tasks: ['categorize_expense', 'check_deductibility', 'summarize_expenses'],
    icon: '💸',
    color: 'rose',
  },
  {
    name: 'invoice-agent',
    displayName: 'Invoice Agent',
    displayNameHe: 'סוכן חשבוניות',
    description: 'Verifies invoices, matches records and flags duplicates',
    descriptionHe: 'אימות חשבוניות, התאמת רשומות וזיהוי כפילויות',
    tasks: ['verify_invoice', 'match_invoice', 'flag_duplicate', 'summarize_income'],
    icon: '🧾',
    color: 'emerald',
  },
  {
    name: 'report-agent',
    displayName: 'Report Agent',
    displayNameHe: 'סוכן דוחות',
    description: 'Generates period reports, insights and exports',
    descriptionHe: 'הפקת דוחות תקופתיים, תובנות וייצוא נתונים',
    tasks: ['generate_period_report', 'generate_insights', 'send_report', 'export_report'],
    icon: '📊',
    color: 'amber',
  },
  {
    name: 'supervisor-agent',
    displayName: 'Supervisor Agent',
    displayNameHe: 'סוכן מנהל',
    description: 'Orchestrates all agents, runs full period analysis and auto-processing',
    descriptionHe: 'מתאם בין כל הסוכנים, מנהל ניתוח תקופתי ועיבוד אוטומטי',
    tasks: ['full_period_analysis', 'auto_process_queue', 'health_check'],
    icon: '🤖',
    color: 'indigo',
  },
];

export interface AgencyRequest {
  task: AgentTaskType;
  userId: string;
  period?: string;
  documentId?: string;
  expenseId?: string;
  invoiceId?: string;
  prompt?: string;
  options?: Record<string, unknown>;
}

export interface AgencyResponse {
  sessionId: string;
  agentName: AgentName;
  task: AgentTaskType;
  status: AgentStatus;
  result?: Record<string, unknown>;
  messages: AgentMessage[];
  error?: string;
}
