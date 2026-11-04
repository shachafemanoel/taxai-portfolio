'use client';

import React from 'react';
import {
  AlertTriangle,
  Calendar,
  Download,
  Mail,
  Receipt,
  ShieldCheck,
  Sparkles,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import type { AssistantDashboardData, VatSnapshotAssistantWidget } from '@/lib/dashboard/assistant-types';
import type { SkillId } from '@/lib/chat/skill-types';
import { OsekPaturTracker } from './OsekPaturTracker';
import { InvoiceAgingTracker } from './InvoiceAgingTracker';

function fmt(value: number): string {
  return `₪${Math.abs(value).toLocaleString('he-IL', { maximumFractionDigits: 0 })}`;
}

/* ─── Artifact header ─── */
function ArtifactHeader({
  title,
  sub,
  onClose,
}: {
  title: string;
  sub: string;
  onClose?: () => void;
}) {
  return (
    <div className="flex h-[54px] shrink-0 items-center gap-2.5 border-b border-white/[0.06] px-5">
      <div className="min-w-0 flex-1">
        <div className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#5F6B7C]">
          {sub}
        </div>
        <div
          className="text-[15px] font-semibold"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {title}
        </div>
      </div>
      <button className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9AA4B2] transition-colors hover:bg-white/[0.04] hover:text-[#EBF0F5]">
        <Download className="h-3.5 w-3.5" />
      </button>
      {onClose && (
        <button
          onClick={onClose}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9AA4B2] transition-colors hover:bg-white/[0.04] hover:text-[#EBF0F5]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

/* ─── VAT hero widget ─── */
function VatHero({ context }: { context: AssistantDashboardData }) {
  const vatNet = context.summary.vatToPay;
  const vatWidget = context.widgets.find((w): w is VatSnapshotAssistantWidget => w.type === 'vat_snapshot');
  const outputVat = vatWidget?.outputVat ?? 0;
  const inputVat = vatWidget?.inputVatClaimed ?? 0;

  return (
    <div
      className="relative overflow-hidden rounded-2xl border border-[rgba(212,151,15,0.28)] p-5"
      style={{
        background: 'linear-gradient(145deg, rgba(212,151,15,0.08) 0%, rgba(11,18,32,0.6) 70%)',
      }}
    >
      {/* Radial glow */}
      <span
        className="pointer-events-none absolute -right-[20%] -top-[40%] h-[240px] w-[240px] rounded-full"
        style={{
          background: 'radial-gradient(circle, rgba(212,151,15,0.2) 0%, transparent 60%)',
        }}
      />

      <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#F0C040]">
        סיכום תקופה · מעודכן עכשיו
      </div>
      <div
        suppressHydrationWarning
        className="mt-1 font-mono text-[42px] font-semibold leading-[1.1] tracking-tight text-[#EBF0F5]"
        style={{ fontFeatureSettings: '"tnum" 1' }}
      >
        {Math.abs(vatNet).toLocaleString('he-IL', { maximumFractionDigits: 0 })}{' '}
        <span className="text-[20px] font-normal text-[#9AA4B2]">₪</span>
      </div>
      <div className="mt-1 text-[13px] text-[#9AA4B2]">
        {vatNet > 0 ? 'סה״כ לתשלום לרשות המיסים' : 'החזר מרשות המיסים'}
      </div>

      <div className="mt-3.5 inline-flex items-center gap-1.5 rounded-full border border-white/[0.06] bg-black/30 px-2.5 py-1 font-mono text-[11.5px] text-[#9AA4B2]">
        <Calendar className="h-3 w-3" />
        <span>תקופה: {context.periodLabel}</span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <div className="rounded-[10px] border border-white/[0.06] bg-black/25 p-3">
          <div className="mb-1.5 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#5F6B7C]">
            מע״מ נגבה
          </div>
          <div suppressHydrationWarning className="font-mono text-[17px] font-medium text-[#22C55E]">
            +{outputVat > 0 ? fmt(outputVat) : fmt(context.summary.totalIncome * 0.18)}
          </div>
        </div>
        <div className="rounded-[10px] border border-white/[0.06] bg-black/25 p-3">
          <div className="mb-1.5 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#5F6B7C]">
            מע״מ ששולם
          </div>
          <div suppressHydrationWarning className="font-mono text-[17px] font-medium text-[#F87171]">
            -{inputVat > 0 ? fmt(inputVat) : fmt(context.summary.totalExpenses * 0.18)}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Section wrapper ─── */
function Section({
  title,
  meta,
  children,
}: {
  title: string;
  meta?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-5">
      <div className="mb-2.5 flex items-baseline gap-2.5">
        <span className="font-mono text-[12px] font-medium uppercase tracking-[0.14em] text-[#9AA4B2]">
          {title}
        </span>
        {meta && (
          <span className="ml-auto font-mono text-[11px] text-[#5F6B7C]">{meta}</span>
        )}
      </div>
      {children}
    </div>
  );
}

/* ─── Timeline row ─── */
function TimelineRow({
  dot,
  title,
  sub,
  amount,
  time,
}: {
  dot: 'g' | 'r' | 'b' | 'y';
  title: string;
  sub: string;
  amount?: string;
  time?: string;
}) {
  const dotColor = { g: '#22C55E', r: '#F87171', b: '#60A5FA', y: '#D4970F' }[dot];
  const amountColor =
    amount?.startsWith('+') ? 'text-[#22C55E]' :
    amount?.startsWith('-') ? 'text-[#F87171]' : 'text-[#EBF0F5]';

  return (
    <div className="flex cursor-pointer items-center gap-3 rounded-[10px] border border-transparent px-3 py-2.5 transition-all hover:border-white/[0.06] hover:bg-white/[0.02]">
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{
          background: dotColor,
          boxShadow: dot === 'g' ? `0 0 8px rgba(34,197,94,0.4)` : undefined,
        }}
      />
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium">{title}</div>
        <div className="mt-0.5 font-mono text-[11px] text-[#5F6B7C]">{sub}</div>
      </div>
      {amount && (
        <span suppressHydrationWarning className={`font-mono text-[13px] font-medium ${amountColor}`}>{amount} ₪</span>
      )}
      {time && (
        <span className="font-mono text-[10.5px] whitespace-nowrap text-[#5F6B7C]">{time}</span>
      )}
    </div>
  );
}

/* ─── Alert row ─── */
function AlertRow({ kind, title, body }: { kind: 'warn' | 'danger'; title: string; body: string }) {
  const isWarn = kind === 'warn';
  return (
    <div
      className={[
        'mb-2 flex items-start gap-2.5 rounded-[10px] border p-3',
        isWarn
          ? 'border-[rgba(245,158,11,0.18)] bg-[rgba(245,158,11,0.06)]'
          : 'border-[rgba(248,113,113,0.15)] bg-[rgba(248,113,113,0.05)]',
      ].join(' ')}
    >
      <div
        className={[
          'flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[6px]',
          isWarn ? 'bg-[rgba(245,158,11,0.15)] text-[#F59E0B]' : 'bg-[rgba(248,113,113,0.15)] text-[#F87171]',
        ].join(' ')}
      >
        <AlertTriangle className="h-3 w-3" />
      </div>
      <div>
        <div className="text-[12.5px] font-semibold">{title}</div>
        <div className="mt-0.5 text-[11.5px] leading-[1.5] text-[#9AA4B2]">{body}</div>
      </div>
    </div>
  );
}

/* ─── Quick action card ─── */
function QuickActionCard({
  icon: Icon,
  title,
  sub,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  sub: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-white/[0.12] bg-[#0B1220] p-3.5 text-right transition-all hover:-translate-y-px hover:border-[rgba(212,151,15,0.28)] hover:bg-[rgba(212,151,15,0.06)]"
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[rgba(212,151,15,0.12)] text-[#F0C040]">
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px] font-semibold">{title}</div>
        <div suppressHydrationWarning className="mt-0.5 font-mono text-[11.5px] text-[#5F6B7C]">{sub}</div>
      </div>
    </button>
  );
}

/* ─── Main component ─── */
export function DashboardContextPanel({
  context,
  onSkillTrigger,
  compact = false,
}: {
  context: AssistantDashboardData;
  onSkillTrigger: (skillId: SkillId) => void;
  compact?: boolean;
}) {
  const hasWarnings = context.summary.warnings.length > 0;
  const hasMissing = context.documentSummary.missingAlerts > 0;
  const hasQueue = context.reviewQueue.total > 0;

  if (compact) {
    return (
      <div className="space-y-4 p-4" dir="rtl">
        <VatHero context={context} />
        <OsekPaturTracker businessProfile={context.businessProfile} />
        <InvoiceAgingTracker aging={context.aging} />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden" dir="rtl">
      <ArtifactHeader sub="מרכז בקרה · חי" title={context.periodLabel} />

      <div
        className="flex-1 overflow-y-auto px-5 pb-8 pt-1 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[rgba(212,151,15,0.14)] [&::-webkit-scrollbar-thumb:hover]:bg-[rgba(212,151,15,0.3)] [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:w-2"
      >
        {/* VAT hero */}
        <div className="mt-5">
          <VatHero context={context} />
        </div>

        {/* Activity timeline */}
        <Section
          title="פעילות אחרונה"
          meta={`${context.documentSummary.totalDocuments} מסמכים`}
        >
          <TimelineRow dot="g" title="הכנסות בתקופה" sub={`${context.periodLabel}`} amount={`+${context.summary.totalIncome.toLocaleString('he-IL', { maximumFractionDigits: 0 })}`} />
          <TimelineRow dot="r" title="הוצאות בתקופה" sub="כולל מע״מ שהוחזר" amount={`-${context.summary.totalExpenses.toLocaleString('he-IL', { maximumFractionDigits: 0 })}`} />
          <TimelineRow dot="b" title="רווח נקי" sub="לאחר מע״מ" amount={context.summary.netProfit > 0 ? `+${context.summary.netProfit.toLocaleString('he-IL', { maximumFractionDigits: 0 })}` : context.summary.netProfit.toLocaleString('he-IL', { maximumFractionDigits: 0 })} />
          {context.automation.gmailConnected && (
            <TimelineRow dot="y" title="ייבוא Gmail" sub={`${context.automation.importedFromGmail} מסמכים יובאו`} time="אוטומטי" />
          )}
        </Section>

        {/* Alerts */}
        {(hasWarnings || hasMissing || hasQueue) && (
          <Section title="התראות" meta={`${(hasMissing ? 1 : 0) + (hasQueue ? 1 : 0)} פעילות`}>
            {hasQueue && (
              <AlertRow
                kind="warn"
                title={`${context.reviewQueue.total} פריטים בתור בדיקה`}
                body="ממתינים לאישור ידני לפני עיבוד"
              />
            )}
            {hasMissing && (
              <AlertRow
                kind="danger"
                title="מסמכים חסרים"
                body={`${context.documentSummary.missingAlerts} חשבוניות ללא מסמך מתאים`}
              />
            )}
            {hasWarnings && context.summary.warnings.map((w, i) => (
              <AlertRow key={i} kind="warn" title="אזהרה" body={w} />
            ))}
          </Section>
        )}

        {/* Trackers */}
        <div className="mt-5 space-y-3">
          <OsekPaturTracker businessProfile={context.businessProfile} />
          <InvoiceAgingTracker aging={context.aging} />
        </div>

        {/* Quick actions */}
        <Section title="פעולות מהירות">
          <div className="grid grid-cols-1 gap-2">
            <QuickActionCard
              icon={Receipt}
              title="דוח מע״מ"
              sub={`${context.periodLabel} · ${fmt(context.summary.vatToPay)} לתשלום`}
              onClick={() => onSkillTrigger('vat_report')}
            />
            <QuickActionCard
              icon={Upload}
              title="העלאת מסמך"
              sub="PDF · PNG · JPG"
              onClick={() => onSkillTrigger('upload_document')}
            />
            <QuickActionCard
              icon={Sparkles}
              title="תובנות פיננסיות"
              sub="ניתוח AI לתקופה"
              onClick={() => onSkillTrigger('financial_insights')}
            />
            {context.automation.gmailConnected && (
              <QuickActionCard
                icon={Mail}
                title="ייבוא Gmail"
                sub={`${context.automation.importedFromGmail} מסמכים יובאו עד כה`}
                onClick={() => onSkillTrigger('gmail_import')}
              />
            )}
          </div>
        </Section>

        {context.summary.insightsSummary ? (
          <div
            className="mt-5 rounded-xl border border-[rgba(212,151,15,0.28)] p-4"
            style={{ background: 'linear-gradient(135deg, rgba(212,151,15,0.08), rgba(212,151,15,0.02))' }}
          >
            <div className="mb-1.5 flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[#D4970F]" />
              <span className="text-[12px] font-semibold text-[#F0C040]">תובנת AI</span>
            </div>
            <p className="text-[13px] leading-[1.6] text-[#EBF0F5]">
              {context.summary.insightsSummary}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
