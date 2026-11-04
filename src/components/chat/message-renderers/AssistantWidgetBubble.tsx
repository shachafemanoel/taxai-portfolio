'use client';

import React from 'react';
import {
  AlertCircle,
  Bot,
  ChevronLeft,
  CreditCard,
  FolderClock,
  Landmark,
  Mail,
  Receipt,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { AssistantWidget } from '@/lib/dashboard/assistant-types';
import type { SkillId } from '@/lib/chat/skill-types';

function fmtCurrency(value: number) {
  return `₪${value.toLocaleString('he-IL', { maximumFractionDigits: 0 })}`;
}

function Metric({
  label,
  value,
  tone,
  icon: Icon,
}: {
  label: string;
  value: string;
  tone: 'emerald' | 'rose' | 'amber' | 'blue' | 'slate';
  icon: React.ComponentType<{ className?: string }>;
}) {
  const toneClass = {
    emerald: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-100',
    rose: 'border-rose-500/25 bg-rose-500/10 text-rose-100',
    amber: 'border-amber-500/25 bg-amber-500/10 text-amber-100',
    blue: 'border-sky-500/25 bg-sky-500/10 text-sky-100',
    slate: 'border-border bg-accent/40 text-foreground',
  }[tone];

  return (
    <div className={`rounded-lg border p-3 ${toneClass}`}>
      <div className="mb-2 flex items-center gap-2 text-xs opacity-80">
        <Icon className="h-3.5 w-3.5" />
        <span>{label}</span>
      </div>
      <div className="text-base font-semibold">{value}</div>
    </div>
  );
}

function WidgetFrame({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <div
        className="relative mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[rgba(212,151,15,0.28)] text-[14px] font-semibold text-[#F0C040]"
        style={{
          background: 'linear-gradient(135deg, rgba(212,151,15,0.16), rgba(212,151,15,0.04))',
          fontFamily: 'var(--font-display)',
        }}
      >
        מ
      </div>
      <div className="w-full max-w-2xl rounded-lg border border-border bg-card/90 p-4 shadow-sm">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-foreground">{title}</h3>
            {subtitle ? <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p> : null}
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

function NotificationWidget({
  widget,
  onSkillTrigger,
}: {
  widget: Extract<AssistantWidget, { type: 'notification' }>;
  onSkillTrigger: (skillId: SkillId) => void;
}) {
  const tone = {
    info: 'border-sky-500/30 bg-sky-500/10 text-sky-100',
    warning: 'border-amber-500/30 bg-amber-500/10 text-amber-100',
    urgent: 'border-rose-500/30 bg-rose-500/10 text-rose-100',
  }[widget.severity];

  return (
    <WidgetFrame title={widget.title}>
      <div className={`rounded-lg border p-3 ${tone}`}>
        <div className="flex items-start gap-2">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-2">
            <p className="text-sm leading-relaxed">{widget.body}</p>
            {widget.actionLabel && widget.actionSkill ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8 rounded-md px-2 text-xs text-current hover:bg-black/10"
                onClick={() => onSkillTrigger(widget.actionSkill!)}
              >
                {widget.actionLabel}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </WidgetFrame>
  );
}

export function AssistantWidgetBubble({
  widget,
  onSkillTrigger,
}: {
  widget: AssistantWidget;
  onSkillTrigger: (skillId: SkillId) => void;
}) {
  if (widget.type === 'notification') {
    return <NotificationWidget widget={widget} onSkillTrigger={onSkillTrigger} />;
  }

  if (widget.type === 'overview') {
    return (
      <WidgetFrame title="תמונת מצב פיננסית" subtitle={widget.periodLabel}>
        <div className="grid grid-cols-2 gap-3">
          <Metric label="הכנסות" value={fmtCurrency(widget.totalIncome)} tone="emerald" icon={TrendingUp} />
          <Metric label="הוצאות" value={fmtCurrency(widget.totalExpenses)} tone="rose" icon={TrendingDown} />
          <Metric label="מע״מ לתשלום" value={fmtCurrency(widget.vatToPay)} tone="amber" icon={Receipt} />
          <Metric label="רווח נקי" value={fmtCurrency(widget.netProfit)} tone="blue" icon={Wallet} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <span className="rounded-md border border-border bg-accent/40 px-2 py-1 text-xs text-muted-foreground">
            {widget.reviewQueueCount} פריטים לבדיקה
          </span>
          <span className="rounded-md border border-border bg-accent/40 px-2 py-1 text-xs text-muted-foreground">
            {widget.missingDocumentsCount} מסמכים חסרים
          </span>
          <span className="rounded-md border border-border bg-accent/40 px-2 py-1 text-xs text-muted-foreground">
            {widget.gmailConnected ? 'Gmail מחובר' : 'Gmail לא מחובר'}
          </span>
        </div>
        {widget.insightsSummary ? (
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{widget.insightsSummary}</p>
        ) : null}
      </WidgetFrame>
    );
  }

  if (widget.type === 'vat_snapshot') {
    return (
      <WidgetFrame title="סטטוס מע״מ" subtitle={widget.periodLabel}>
        <div className="grid grid-cols-2 gap-3">
          <Metric label="לתשלום" value={fmtCurrency(widget.amountDue)} tone="amber" icon={Landmark} />
          <Metric label="מע״מ עסקאות" value={fmtCurrency(widget.outputVat)} tone="blue" icon={Receipt} />
          <Metric label="מע״מ תשומות" value={fmtCurrency(widget.inputVatClaimed)} tone="emerald" icon={CreditCard} />
          <Metric label="מע״מ חסום" value={fmtCurrency(widget.blockedInputVat)} tone="rose" icon={AlertCircle} />
        </div>
        <div className="mt-3 flex items-center justify-between rounded-lg border border-border bg-accent/40 px-3 py-2">
          <span className="text-xs text-muted-foreground">סטטוס הגשה</span>
          <span className="text-sm font-medium text-foreground">{widget.filingStatus}</span>
        </div>
        {widget.complianceIssues.length > 0 ? (
          <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
            {widget.complianceIssues.slice(0, 3).map((issue) => (
              <li key={issue} className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                <span>{issue}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </WidgetFrame>
    );
  }

  if (widget.type === 'review_queue') {
    return (
      <WidgetFrame title="תור בדיקה" subtitle="פריטים שממתינים לאישור או השלמה">
        <div className="grid grid-cols-2 gap-3">
          <Metric label="סה״כ פתוחים" value={String(widget.total)} tone="slate" icon={FolderClock} />
          <Metric label="מסמכים חסרים" value={String(widget.missingDocumentsCount)} tone="rose" icon={AlertCircle} />
          <Metric label="חשבוניות" value={String(widget.invoices)} tone="blue" icon={Receipt} />
          <Metric label="הוצאות" value={String(widget.expenses + widget.scanJobs)} tone="emerald" icon={Wallet} />
        </div>
        <Button
          type="button"
          variant="ghost"
          className="mt-3 h-8 rounded-md px-2 text-xs text-sky-600 hover:text-sky-700"
          onClick={() => onSkillTrigger('review_queue')}
        >
          פתח תור בדיקה
          <ChevronLeft className="mr-1 h-3.5 w-3.5" />
        </Button>
      </WidgetFrame>
    );
  }

  return (
    <WidgetFrame title={`הערכת מס ${widget.taxYear}`}>
      <div className="grid grid-cols-2 gap-3">
        <Metric label="נטל מס משוער" value={fmtCurrency(widget.totalEstimatedTaxBurden)} tone="amber" icon={Landmark} />
        <Metric label="מקדמה חודשית" value={fmtCurrency(widget.suggestedMonthlyAdvance)} tone="blue" icon={Wallet} />
        <Metric label="מס הכנסה" value={fmtCurrency(widget.estimatedIncomeTax)} tone="emerald" icon={TrendingUp} />
        <Metric label="ביטוח לאומי" value={fmtCurrency(widget.estimatedNationalInsurance)} tone="slate" icon={Mail} />
      </div>
      <div className="mt-3 rounded-lg border border-border bg-accent/40 px-3 py-2">
        <span className="text-xs text-muted-foreground">הכנסה חייבת משוערת</span>
        <div className="mt-1 text-sm font-medium text-foreground">{fmtCurrency(widget.projectedTaxableIncome)}</div>
      </div>
      {widget.guidance ? (
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{widget.guidance}</p>
      ) : null}
    </WidgetFrame>
  );
}
