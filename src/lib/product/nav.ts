import { LayoutDashboard, FileDown, ClipboardList, MoreHorizontal, Receipt, ShieldCheck, Shield, MessageSquare, Bot, Trash2 } from 'lucide-react';
import type { DashboardTab } from '@/components/dashboard/DashboardTabs';
import type { SkillChip } from '@/lib/chat/skill-types';

export type DashboardMainTabId = 'home' | 'upload' | 'docs';

export interface DashboardMainTabConfig {
  id: DashboardMainTabId;
  label: string;
  icon: typeof LayoutDashboard;
  /**
   * Which dashboard tab should be activated when this main tab is selected.
   */
  primaryTab: DashboardTab;
}

export interface DashboardSecondaryTabConfig {
  id: DashboardTab;
  label: string;
  icon: typeof LayoutDashboard;
}

interface DashboardNavConfig {
  mainTabs: DashboardMainTabConfig[];
  moreTabs: DashboardSecondaryTabConfig[];
}

/**
 * Central navigation model for the main dashboard area.
 *
 * - Main tabs are the minimal, always-visible options (bottom nav + desktop tabs).
 * - Secondary tabs live under the “More” affordance or inside page-level sections.
 */
export const chatSkills: SkillChip[] = [
  { id: 'upload_document',    label: 'העלאת מסמך',      icon: 'Upload',       description: 'העלה חשבונית או קבלה' },
  { id: 'gmail_import',       label: 'ייבוא Gmail',      icon: 'Mail',         description: 'ייבא מסמכים מהאימייל' },
  { id: 'vat_report',         label: 'דוח מע״מ',         icon: 'Receipt',      description: 'הפק דוח מע״מ לתקופה' },
  { id: 'review_queue',       label: 'תור בדיקה',        icon: 'ShieldCheck',  description: 'בדוק פריטים הממתינים לאישור' },
  { id: 'financial_insights', label: 'תובנות פיננסיות', icon: 'TrendingUp',   description: 'סיכום מצב כספי' },
  { id: 'tax_estimate',       label: 'הערכת מס',         icon: 'Calculator',   description: 'הערכת מס הכנסה ומקדמות' },
  { id: 'tax_documents',      label: 'מסמכי מס',         icon: 'FileText',     description: 'חלץ אישורי ניכוי מס' },
];

export const dashboardNav: DashboardNavConfig = {
  mainTabs: [
    {
      id: 'home',
      label: 'בית',
      icon: LayoutDashboard,
      primaryTab: 'overview',
    },
    {
      id: 'upload',
      label: 'העלאה',
      icon: FileDown,
      primaryTab: 'import',
    },
    {
      id: 'docs',
      label: 'מסמכים',
      icon: ClipboardList,
      primaryTab: 'tracking',
    },
  ],
  moreTabs: [
    {
      id: 'review',
      label: 'לבדיקה',
      icon: ShieldCheck,
    },
    {
      id: 'vat',
      label: 'מרכז מע״מ',
      icon: Receipt,
    },
    {
      id: 'tax-docs',
      label: 'מסמכי מס',
      icon: Shield,
    },
    {
      id: 'assistant',
      label: 'עוזר AI',
      icon: MessageSquare,
    },
    {
      id: 'agency',
      label: 'סוכנים',
      icon: Bot,
    },
    {
      id: 'trash',
      label: 'אשפה',
      icon: Trash2,
    },
  ],
};
