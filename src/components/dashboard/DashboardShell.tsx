'use client';

import React, { useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useAuth } from '@/components/providers/FirebaseAuthProvider';
import { ChatThread } from '@/components/chat/ChatThread';
import { ChatInputBar } from '@/components/chat/ChatInputBar';
import { ChatUploadZone, ChatUploadContext } from '@/components/chat/ChatUploadZone';
import { ChatBottomBar } from '@/components/chat/ChatBottomBar';
import { chatSkills } from '@/lib/product/nav';
import { shiftReportingWindow } from '@/lib/reporting/windows';
import { MaazenSidebar } from '@/components/dashboard/MaazenSidebar';
import { DashboardContextPanel } from '@/components/dashboard/DashboardContextPanel';
import type { AssistantDashboardData } from '@/lib/dashboard/assistant-types';
import type { ChatMessage, SkillChipsMessage, TextMessage } from '@/lib/chat/message-types';
import type { SkillId } from '@/lib/chat/skill-types';
import type { SidePanelView } from '@/components/chat/CollapsibleSidePanel';
import { useAssistantContext } from '@/hooks/useAssistantContext';
import { useAssistantConversation } from '@/hooks/useAssistantConversation';
import { History, Search, PanelRight } from 'lucide-react';

type NavKey = 'chat' | 'inbox' | 'docs' | 'vat' | 'insights' | 'reports';

const CollapsibleSidePanel = dynamic(
  () => import('@/components/chat/CollapsibleSidePanel').then((mod) => mod.CollapsibleSidePanel),
  { ssr: false },
);
const BottomSheet = dynamic(
  () => import('@/components/ui/bottom-sheet').then((mod) => mod.BottomSheet),
  { ssr: false },
);

function buildBootstrapMessages(context: AssistantDashboardData, userName?: string | null): ChatMessage[] {
  const greeting = userName ? `שלום ${userName}` : 'שלום';

  return [
    {
      id: `bootstrap-text-${context.period}`,
      type: 'text',
      role: 'assistant',
      timestamp: new Date(),
      text: `${greeting}, הנה תמונת המצב הפיננסית שלך לתקופה ${context.periodLabel}.`,
    } satisfies TextMessage,
    ...context.widgets.map((widget, index) => ({
      id: `bootstrap-widget-${context.period}-${widget.type}-${index}`,
      type: 'assistant_widget',
      role: 'assistant',
      timestamp: new Date(),
      widget,
    } as ChatMessage)),
    {
      id: `bootstrap-skills-${context.period}`,
      type: 'skill_chips',
      role: 'assistant',
      timestamp: new Date(),
      chips: chatSkills,
    } satisfies SkillChipsMessage,
  ];
}

function InlineChatInput({
  value,
  onChange,
  onSend,
  onSkillTrigger,
  loading,
  fileInputRef,
}: {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onSkillTrigger: (skill: SkillId) => void;
  loading: boolean;
  fileInputRef: React.RefObject<HTMLInputElement>;
}) {
  const { processFiles } = React.useContext(ChatUploadContext);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    if (files.length) void processFiles(files);
    event.target.value = '';
  };

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,application/pdf"
        multiple
        className="hidden"
        onChange={handleFileChange}
      />
      <ChatInputBar
        value={value}
        onChange={onChange}
        onSend={onSend}
        onSkillTrigger={onSkillTrigger}
        loading={loading}
      />
    </>
  );
}

/** Minimal chat header inside the main column */
function ChatHeader({
  periodLabel,
  gmailConnected,
  showPanelBtn,
  onShowPanel,
}: {
  periodLabel: string;
  gmailConnected: boolean;
  showPanelBtn: boolean;
  onShowPanel: () => void;
}) {
  return (
    <div
      className="flex h-[54px] shrink-0 items-center gap-2.5 border-b border-white/[0.06] bg-[rgba(7,12,22,0.7)] px-6 backdrop-blur-[10px]"
      style={{ zIndex: 5 }}
      dir="rtl"
    >
      {/* Status dot */}
      <span
        className="h-[7px] w-[7px] shrink-0 animate-pulse rounded-full bg-[#22C55E]"
        style={{ boxShadow: '0 0 0 3px rgba(34,197,94,0.18)' }}
      />
      <span className="text-[14px] font-semibold">מאזן · סוכן פיננסי</span>
      <span className="font-mono text-[11px] text-[#5F6B7C]">
        · {gmailConnected ? 'Gmail מחובר' : 'Gmail לא מחובר'} · {periodLabel}
      </span>
      <span className="flex-1" />
      <button className="flex items-center gap-1.5 rounded-lg border border-white/[0.06] bg-transparent px-2.5 py-1.5 font-mono text-[12px] text-[#9AA4B2] transition-colors hover:border-white/[0.12] hover:text-[#EBF0F5]">
        <History className="h-3.5 w-3.5" />
        <span>היסטוריה</span>
      </button>
      <button className="flex items-center gap-1.5 rounded-lg border border-white/[0.06] bg-transparent px-2.5 py-1.5 font-mono text-[12px] text-[#9AA4B2] transition-colors hover:border-white/[0.12] hover:text-[#EBF0F5]">
        <Search className="h-3.5 w-3.5" />
        <span>חיפוש</span>
      </button>
      {showPanelBtn && (
        <button
          onClick={onShowPanel}
          className="flex items-center gap-1.5 rounded-lg border border-[rgba(212,151,15,0.28)] bg-[rgba(212,151,15,0.06)] px-2.5 py-1.5 text-[12px] font-semibold text-[#F0C040] transition-colors hover:bg-[rgba(212,151,15,0.12)]"
        >
          <PanelRight className="h-3.5 w-3.5" />
          הצג לוח
        </button>
      )}
    </div>
  );
}

/** Right artifact panel wrapping DashboardContextPanel */
function ArtifactPanel({
  context,
  onSkillTrigger,
}: {
  context: AssistantDashboardData;
  onSkillTrigger: (id: SkillId) => void;
}) {
  return (
    <div
      className="flex flex-col overflow-hidden border-l border-white/[0.06] bg-[rgba(11,18,32,0.45)] backdrop-blur-[14px]"
      dir="rtl"
    >
      <DashboardContextPanel context={context} onSkillTrigger={onSkillTrigger} />
    </div>
  );
}

export function DashboardShell({
  initialContext,
  initialUserName,
}: {
  initialContext: AssistantDashboardData;
  initialUserName?: string | null;
}) {
  const { user, logout } = useAuth();
  const [period, setPeriod] = useState(initialContext.period);
  const [inputValue, setInputValue] = useState('');
  const [sidePanel, setSidePanel] = useState<SidePanelView | null>(null);
  const [mobileContextOpen, setMobileContextOpen] = useState(false);
  const [artifactOpen, setArtifactOpen] = useState(true);
  const [activeNav, setActiveNav] = useState<NavKey>('chat');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: context, isLoading: contextLoading, refresh } = useAssistantContext(period, initialContext);
  const {
    messages,
    chatLoading,
    sendMessage,
    runSkill,
    handleProgressMessage,
  } = useAssistantConversation({
    currentPeriod: context.period,
    currentContext: context,
    openPanel: setSidePanel,
    openFileDialog: () => fileInputRef.current?.click(),
  });

  const userName = user?.displayName ?? initialUserName ?? null;

  const bootstrapMessages = useMemo(
    () => buildBootstrapMessages(context, userName),
    [context, userName],
  );

  const threadMessages = useMemo(
    () => [...bootstrapMessages, ...messages],
    [bootstrapMessages, messages],
  );

  const handleSend = async () => {
    const text = inputValue.trim();
    if (!text) return;
    setInputValue('');
    await sendMessage(text);
  };

  const handleUploadComplete = async () => {
    await refresh();
  };

  const shiftPeriodBy = (delta: -1 | 1) => {
    setPeriod((prev) => shiftReportingWindow(prev, context.reportingPeriod, delta));
  };

  return (
    <>
      {/* ─── Desktop: 3-column layout ─── */}
      <div
        className="hidden h-dvh overflow-hidden lg:grid"
        style={{
          gridTemplateColumns: artifactOpen
            ? '248px minmax(520px, 1fr) minmax(380px, 520px)'
            : '248px 1fr 0px',
          direction: 'rtl',
        }}
        dir="rtl"
      >
        {/* Column 1: Sidebar (rightmost in RTL) */}
        <MaazenSidebar
          active={activeNav}
          context={context}
          userName={userName}
          period={period}
          onNav={setActiveNav}
          onNewChat={() => {
            setActiveNav('chat');
          }}
          onOpenPanel={(view) => {
            setSidePanel(view);
          }}
          onSkillTrigger={runSkill}
          onLogout={() => void logout()}
          onPeriodShift={shiftPeriodBy}
        />

        {/* Column 2: Chat */}
        <main className="flex min-h-0 flex-col overflow-hidden">
          <ChatHeader
            periodLabel={contextLoading ? 'מרענן...' : context.periodLabel}
            gmailConnected={context.automation.gmailConnected}
            showPanelBtn={!artifactOpen}
            onShowPanel={() => setArtifactOpen(true)}
          />
          <ChatUploadZone onProgressMessage={handleProgressMessage} onComplete={handleUploadComplete}>
            <ChatThread messages={threadMessages} onSkillTrigger={runSkill} />
            <InlineChatInput
              value={inputValue}
              onChange={setInputValue}
              onSend={() => void handleSend()}
              onSkillTrigger={runSkill}
              loading={chatLoading}
              fileInputRef={fileInputRef}
            />
          </ChatUploadZone>
        </main>

        {/* Column 3: Artifact panel (leftmost in RTL) */}
        {artifactOpen && (
          <ArtifactPanel
            context={context}
            onSkillTrigger={runSkill}
          />
        )}
      </div>

      {/* ─── Mobile: stacked layout ─── */}
      <div className="flex min-h-dvh flex-col bg-background text-foreground lg:hidden" dir="rtl">
        {/* Mobile header */}
        <header className="flex items-center justify-between border-b border-border bg-background/95 px-4 py-3 backdrop-blur">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-bold text-[#070C16]"
              style={{
                background: 'linear-gradient(135deg, #D4970F, #8A5F09)',
                fontFamily: 'var(--font-display)',
              }}
            >
              מ
            </div>
            <div>
              <p className="text-sm font-semibold" style={{ fontFamily: 'var(--font-display)' }}>מאזן</p>
              <p className="font-mono text-[10px] text-muted-foreground">
                {contextLoading ? 'מרענן...' : context.periodLabel}
              </p>
            </div>
          </div>
          <button
            onClick={() => setMobileContextOpen(true)}
            className="rounded-lg border border-border bg-accent/40 p-2 text-muted-foreground hover:text-foreground"
            aria-label="פתח הקשר"
          >
            <PanelRight className="h-4 w-4" />
          </button>
        </header>

        {/* Mobile tiles */}
        <div className="border-b border-border bg-card/90 px-4 py-3">
          <div className="grid grid-cols-4 gap-2">
            {[
              { label: 'הכנסות', value: `₪${context.summary.totalIncome.toLocaleString('he-IL', { maximumFractionDigits: 0 })}` },
              { label: 'הוצאות', value: `₪${context.summary.totalExpenses.toLocaleString('he-IL', { maximumFractionDigits: 0 })}` },
              { label: 'מע״מ',   value: `₪${context.summary.vatToPay.toLocaleString('he-IL', { maximumFractionDigits: 0 })}` },
              { label: 'בדיקה', value: String(context.reviewQueue.total) },
            ].map((tile) => (
              <div key={tile.label} className="rounded-lg border border-border bg-accent/40 px-2 py-2">
                <p className="text-[11px] text-muted-foreground">{tile.label}</p>
                <p suppressHydrationWarning className="mt-1 text-sm font-semibold text-foreground">{tile.value}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-1 flex-col overflow-hidden">
          <ChatUploadZone onProgressMessage={handleProgressMessage} onComplete={handleUploadComplete}>
            <ChatThread messages={threadMessages} onSkillTrigger={runSkill} />
            <InlineChatInput
              value={inputValue}
              onChange={setInputValue}
              onSend={() => void handleSend()}
              onSkillTrigger={runSkill}
              loading={chatLoading}
              fileInputRef={fileInputRef}
            />
          </ChatUploadZone>
        </div>
      </div>

      {/* ─── Shared overlays ─── */}
      {sidePanel && (
        <CollapsibleSidePanel
          view={sidePanel}
          onClose={() => setSidePanel(null)}
          period={context.period}
          reportingPeriod={context.reportingPeriod}
          onRefresh={() => void refresh()}
        />
      )}

      {mobileContextOpen && (
        <BottomSheet
          open={mobileContextOpen}
          onClose={() => setMobileContextOpen(false)}
          title="הקשר פיננסי"
          offsetBottom={64}
        >
          <DashboardContextPanel context={context} onSkillTrigger={runSkill} compact />
        </BottomSheet>
      )}

      {/* Mobile bottom navigation */}
      <div className="lg:hidden">
        <ChatBottomBar onOpenPanel={setSidePanel} onSkillTrigger={runSkill} />
      </div>
    </>
  );
}
