"use client";

import React from 'react';
import dynamic from 'next/dynamic';
import { X } from 'lucide-react';
import { IconButton } from '@/components/ui/icon-button';
import type { ReportingPeriod } from '@/lib/vat/types';

export type SidePanelView = 'review' | 'vat' | 'import' | 'tax-docs' | 'tracking';

function PanelSkeleton() {
  return (
    <div className="p-4 space-y-3">
      <div className="h-6 rounded-lg bg-accent/40 animate-pulse" />
      <div className="h-24 rounded-xl bg-accent/30 animate-pulse" />
      <div className="h-24 rounded-xl bg-accent/30 animate-pulse" />
    </div>
  );
}

const ReviewQueueV2 = dynamic(
  () => import('@/components/product/ReviewQueueV2').then((m) => ({ default: m.ReviewQueueV2 })),
  { ssr: false, loading: PanelSkeleton },
);
const VATPanel = dynamic(
  () => import('@/components/vat/VATPanel').then((m) => ({ default: m.VATPanel })),
  { ssr: false, loading: PanelSkeleton },
);
const DocumentsPanel = dynamic(
  () => import('@/components/chat/DocumentsPanel').then((m) => ({ default: m.DocumentsPanel })),
  { ssr: false, loading: PanelSkeleton },
);
const DocumentCoworkerWorkspace = dynamic(
  () => import('@/components/documents/DocumentCoworkerWorkspace').then((m) => ({ default: m.DocumentCoworkerWorkspace })),
  { ssr: false, loading: PanelSkeleton },
);

const PANEL_TITLES: Record<SidePanelView, string> = {
  review:    'תור בדיקה',
  vat:       'מרכז מע״מ',
  import:    'ייבוא מסמכים',
  'tax-docs': 'מסמכי מס',
  tracking:  'מעקב מסמכים',
};

interface Props {
  view: SidePanelView | null;
  onClose: () => void;
  period: string;
  reportingPeriod: ReportingPeriod;
  onRefresh: () => void;
}

export function CollapsibleSidePanel({ view, onClose, period, reportingPeriod: _reportingPeriod, onRefresh }: Props) {
  const isOpen = view !== null;

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={onClose}
        />
      )}

      <div
        dir="rtl"
        className={`
          fixed top-0 bottom-0 right-0 z-50 w-full max-w-lg bg-card border-r border-border
          flex flex-col transition-transform duration-300
          ${isOpen ? 'translate-x-0' : 'translate-x-full'}
        `}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-border shrink-0">
          <h2 className="text-base font-semibold text-foreground font-display">{view ? PANEL_TITLES[view] : ''}</h2>
          <IconButton aria-label="סגור" onClick={onClose}>
            <X />
          </IconButton>
        </div>

        <div className="flex-1 overflow-y-auto">
          {view === 'review'    && <ReviewQueueV2 onRefresh={onRefresh} />}
          {view === 'vat'       && <VATPanel period={period} />}
          {view === 'tracking'  && <DocumentsPanel />}
          {view === 'tax-docs'  && <DocumentsPanel />}
          {view === 'import'    && <DocumentCoworkerWorkspace compact onRefresh={onRefresh} />}
        </div>
      </div>
    </>
  );
}
