'use client';

import React from 'react';
import {
  MessageSquare,
  InboxIcon,
  FileText,
  Receipt,
  TrendingUp,
  BarChart3,
  Plus,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { SidePanelView } from '@/components/chat/CollapsibleSidePanel';
import type { SkillId } from '@/lib/chat/skill-types';
import type { AssistantDashboardData } from '@/lib/dashboard/assistant-types';

type NavKey = 'chat' | 'inbox' | 'docs' | 'vat' | 'insights' | 'reports';

interface NavItem {
  key: NavKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  count?: number | null;
}

interface Props {
  active: NavKey;
  context: AssistantDashboardData;
  userName?: string | null;
  period: string;
  onNav: (key: NavKey) => void;
  onNewChat: () => void;
  onOpenPanel: (view: SidePanelView) => void;
  onSkillTrigger: (id: SkillId) => void;
  onLogout: () => void;
  onPeriodShift: (delta: -1 | 1) => void;
}

function NavItemRow({
  item,
  isActive,
  onClick,
}: {
  item: NavItem;
  isActive: boolean;
  onClick: () => void;
}) {
  const Icon = item.icon;
  return (
    <button
      onClick={onClick}
      className={[
        'relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13.5px] font-medium transition-all duration-100 text-right',
        isActive
          ? 'bg-[rgba(212,151,15,0.06)] text-[#F0C040]'
          : 'text-[#9AA4B2] hover:bg-white/[0.04] hover:text-[#EBF0F5]',
      ].join(' ')}
    >
      {/* Active indicator bar on the right side */}
      {isActive && (
        <span className="absolute right-0 top-2 bottom-2 w-0.5 rounded-full bg-[#D4970F]" />
      )}
      <Icon className="h-4 w-4 shrink-0" />
      <span className="flex-1">{item.label}</span>
      {item.count != null && (
        <span
          className={[
            'rounded-full px-1.5 py-px font-mono text-[11px]',
            isActive
              ? 'bg-[rgba(212,151,15,0.12)] text-[#F0C040]'
              : 'bg-white/[0.04] text-[#5F6B7C]',
          ].join(' ')}
        >
          {item.count}
        </span>
      )}
    </button>
  );
}

export function MaazenSidebar({
  active,
  context,
  userName,
  period,
  onNav,
  onNewChat,
  onOpenPanel,
  onSkillTrigger,
  onLogout,
  onPeriodShift,
}: Props) {
  const router = useRouter();

  const navItems: NavItem[] = [
    { key: 'chat',     label: 'שיחה',       icon: MessageSquare, count: null },
    { key: 'inbox',    label: 'נכנסים',     icon: InboxIcon,     count: context.reviewQueue.total || null },
    { key: 'docs',     label: 'מסמכים',     icon: FileText,      count: context.documentSummary.totalDocuments || null },
    { key: 'vat',      label: 'דוח מע״מ',   icon: Receipt,       count: null },
    { key: 'insights', label: 'תובנות',     icon: TrendingUp,    count: context.documentSummary.missingAlerts || null },
    { key: 'reports',  label: 'דוחות',      icon: BarChart3,     count: null },
  ];

  const handleNav = (key: NavKey) => {
    onNav(key);
    if (key === 'inbox')    onOpenPanel('review');
    if (key === 'docs')     onOpenPanel('tracking');
    if (key === 'vat')      onOpenPanel('vat');
    if (key === 'insights') onSkillTrigger('financial_insights');
    if (key === 'reports')  onOpenPanel('tax-docs');
  };

  // Derive user initials for avatar
  const initials = userName
    ? userName.split(' ').map(w => w[0]).slice(0, 2).join('')
    : 'א';

  return (
    <aside
      className="flex flex-col gap-1 overflow-hidden border-r border-white/[0.06] bg-[rgba(7,12,22,0.6)] backdrop-blur-[18px]"
      style={{ padding: '20px 16px' }}
      dir="rtl"
    >
      {/* Brand */}
      <div className="mb-4 flex items-center gap-2.5 px-2.5 pb-5">
        <div
          className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg font-bold text-[18px] text-[#070C16]"
          style={{
            background: 'linear-gradient(135deg, #D4970F, #8A5F09)',
            fontFamily: 'var(--font-display)',
          }}
        >
          מ
        </div>
        <div>
          <div
            className="text-[18px] font-semibold leading-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            מאזן
          </div>
          <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#5F6B7C]">
            MAAZEN · AI
          </div>
        </div>
      </div>

      {/* New chat button */}
      <button
        onClick={onNewChat}
        className="mb-2.5 flex w-full items-center justify-start gap-2.5 rounded-lg border border-[rgba(212,151,15,0.28)] bg-[rgba(212,151,15,0.06)] px-2.5 py-2 text-[13.5px] font-semibold text-[#F0C040] transition-colors hover:bg-[rgba(212,151,15,0.12)]"
      >
        <Plus className="h-4 w-4" />
        <span className="flex-1">שיחה חדשה</span>
        <kbd className="rounded border border-white/10 bg-white/5 px-1 font-mono text-[10px] text-[#5F6B7C]">
          ⌘N
        </kbd>
      </button>

      {/* Nav section */}
      <div className="px-1 pb-1.5 pt-3 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-[#5F6B7C]">
        ניווט
      </div>
      {navItems.map((item) => (
        <NavItemRow
          key={item.key}
          item={item}
          isActive={active === item.key}
          onClick={() => handleNav(item.key)}
        />
      ))}

      {/* Recent chats */}
      <div className="mt-1 px-1 pb-1.5 pt-3 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-[#5F6B7C]">
        שיחות אחרונות
      </div>
      <button className="flex w-full items-center gap-2 rounded-lg px-3.5 py-2 text-right text-[12.5px] text-[#F0C040] transition-colors hover:bg-white/[0.04]">
        <span className="h-[5px] w-[5px] shrink-0 rounded-full bg-[#D4970F]" />
        <span className="flex-1 truncate">{context.periodLabel} — דוח מע״מ</span>
        <span className="ml-auto font-mono text-[10px] text-[#5F6B7C]">עכשיו</span>
      </button>
      <button className="flex w-full items-center gap-2 rounded-lg px-3.5 py-2 text-right text-[12.5px] text-[#9AA4B2] transition-colors hover:bg-white/[0.04] hover:text-[#EBF0F5]">
        <span className="h-[5px] w-[5px] shrink-0 rounded-full bg-[#5F6B7C]" />
        <span className="flex-1 truncate">סריקת Gmail אחרונה</span>
        <span className="ml-auto font-mono text-[10px] text-[#5F6B7C]">אתמול</span>
      </button>
      <button className="flex w-full items-center gap-2 rounded-lg px-3.5 py-2 text-right text-[12.5px] text-[#9AA4B2] transition-colors hover:bg-white/[0.04] hover:text-[#EBF0F5]">
        <span className="h-[5px] w-[5px] shrink-0 rounded-full bg-[#5F6B7C]" />
        <span className="flex-1 truncate">ניתוח הוצאות</span>
        <span className="ml-auto font-mono text-[10px] text-[#5F6B7C]">3 ימים</span>
      </button>

      {/* Spacer */}
      <div className="flex-1" />

      {/* Period navigation */}
      <div className="mb-2 flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-2">
        <button
          onClick={() => onPeriodShift(-1)}
          className="rounded p-0.5 text-[#5F6B7C] transition-colors hover:text-[#EBF0F5]"
          aria-label="תקופה קודמת"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
        <span className="font-mono text-[10.5px] text-[#9AA4B2]">{context.periodLabel}</span>
        <button
          onClick={() => onPeriodShift(1)}
          className="rounded p-0.5 text-[#5F6B7C] transition-colors hover:text-[#EBF0F5]"
          aria-label="תקופה הבאה"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Footer */}
      <div className="border-t border-white/[0.06] pt-4">
        <div className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-white/[0.04] cursor-pointer">
          <div
            className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg text-[13px] font-bold text-[#070C16]"
            style={{ background: 'linear-gradient(135deg, #D4970F, #8A5F09)' }}
          >
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-semibold">{userName ?? 'משתמש'}</div>
            <div className="font-mono text-[11px] text-[#5F6B7C]">
            {context.businessProfile.businessType === 'osek_mursheh' ? 'עוסק מורשה' :
             context.businessProfile.businessType === 'osek_patur'   ? 'עוסק פטור' :
             context.businessProfile.businessType === 'esek_zair'    ? 'עסק זעיר' :
             context.businessProfile.businessType === 'company'      ? 'חברה' : 'עוסק'}
          </div>
          </div>
          <div className="flex gap-1">
            <button
              onClick={() => router.push('/settings')}
              className="rounded p-1 text-[#5F6B7C] transition-colors hover:text-[#EBF0F5]"
              aria-label="הגדרות"
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={onLogout}
              className="rounded p-1 text-[#5F6B7C] transition-colors hover:text-[#EBF0F5]"
              aria-label="יציאה"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
