'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';
import { VATDashboard } from './VATDashboard';
import { CategoryReviewPanel } from './CategoryReviewPanel';

type VATPanelProps = { period?: string };
type SubView = 'readiness' | 'categories';

const SUB_TABS: { id: SubView; label: string }[] = [
  { id: 'readiness', label: 'מוכנות להגשה' },
  { id: 'categories', label: 'בחינת קטגוריות' },
];

/**
 * Hosts the two VAT working surfaces behind a segmented toggle:
 *  - מוכנות להגשה — the readiness dashboard (VATDashboard)
 *  - בחינת קטגוריות — per-document category review/modify (CategoryReviewPanel)
 */
export function VATPanel({ period }: VATPanelProps) {
  const [subView, setSubView] = useState<SubView>('readiness');

  return (
    <div className="flex flex-col h-full" dir="rtl">
      <div className="px-3 pt-3 shrink-0">
        <div className="inline-flex w-full gap-1 rounded-xl border border-white/10 bg-[#0b1220] p-1">
          {SUB_TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSubView(tab.id)}
              className={cn(
                'flex-1 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                subView === tab.id
                  ? 'bg-amber-500/15 text-amber-300'
                  : 'text-slate-400 hover:text-slate-200',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {subView === 'readiness' && (
          <div className="p-3">
            <VATDashboard period={period} />
          </div>
        )}
        {subView === 'categories' && <CategoryReviewPanel period={period} />}
      </div>
    </div>
  );
}
