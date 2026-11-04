'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Pencil, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { KNOWN_DEDUCTION_CATEGORIES } from '@/lib/vat/category-types';

type CategoryReviewPanelProps = { period?: string };

interface CategoryReviewItem {
  document_id: string;
  doc_type: 'invoice' | 'expense';
  vendor: string;
  date: string;
  amount: number;
  vat: number;
  category: string | null;
  category_history_count: number;
}

/** Hebrew labels for the canonical deduction categories; unknown keys fall back to the raw key. */
const CATEGORY_LABELS: Record<string, string> = {
  office: 'משרד',
  fuel: 'דלק',
  food: 'מזון',
  software: 'תוכנה',
  transport: 'תחבורה',
  electricity: 'חשמל',
  water: 'מים',
  telecom: 'תקשורת',
  insurance: 'ביטוח',
  rent: 'שכירות',
  accounting: 'הנהלת חשבונות',
  marketing: 'שיווק',
  professional_services: 'שירותים מקצועיים',
  vehicle: 'רכב',
  entertainment: 'אירוח',
  gifts: 'מתנות',
  salary: 'שכר',
  subcontractors: 'קבלני משנה',
  travel: 'נסיעות',
  depreciation: 'פחת',
  other: 'אחר',
};

function categoryLabel(key: string): string {
  return CATEGORY_LABELS[key] ?? key;
}

function formatILS(value: number): string {
  return `₪${Math.abs(Number(value) || 0).toLocaleString('he-IL', { maximumFractionDigits: 0 })}`;
}

type LoadPhase = 'idle' | 'loading' | 'loaded' | 'error';

export function CategoryReviewPanel({ period }: CategoryReviewPanelProps) {
  const [phase, setPhase] = useState<LoadPhase>('idle');
  const [items, setItems] = useState<CategoryReviewItem[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingChanges, setPendingChanges] = useState<Record<string, string>>({});
  const [isCommitting, setIsCommitting] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!period) {
      setItems([]);
      setPhase('loaded');
      return;
    }
    setPhase('loading');
    setPendingChanges({});
    setCommitError(null);
    try {
      const response = await fetch(
        `/api/documents/category-review?period=${encodeURIComponent(period)}`,
        { credentials: 'same-origin' },
      );
      const envelope = await response.json();
      if (!response.ok || envelope.success === false) {
        throw new Error(envelope.error?.message ?? envelope.error ?? 'שגיאה בטעינת המסמכים');
      }
      const data = envelope.data ?? {};
      setItems(Array.isArray(data.items) ? (data.items as CategoryReviewItem[]) : []);
      setPhase('loaded');
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'שגיאה בטעינת המסמכים');
      setPhase('error');
    }
  }, [period]);

  useEffect(() => {
    void load();
  }, [load]);

  const setCategory = useCallback((item: CategoryReviewItem, nextCategory: string) => {
    setPendingChanges((prev) => {
      const next = { ...prev };
      if ((item.category ?? 'other') === nextCategory) {
        delete next[item.document_id];
      } else {
        next[item.document_id] = nextCategory;
      }
      return next;
    });
  }, []);

  const pendingCount = Object.keys(pendingChanges).length;

  const commit = useCallback(async () => {
    if (pendingCount === 0) return;
    setIsCommitting(true);
    setCommitError(null);
    try {
      const changes = Object.entries(pendingChanges).map(([document_id, to_category]) => ({
        document_id,
        to_category,
      }));
      const response = await fetch('/api/documents/category-review/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ changes }),
      });
      const envelope = await response.json();
      if (!response.ok || envelope.success === false) {
        throw new Error(envelope.error?.message ?? envelope.error ?? 'שמירת השינויים נכשלה');
      }
      const failed = Number(envelope.data?.failed ?? 0);
      if (failed > 0) {
        setCommitError(`${failed} שינויים נכשלו — נסה שוב`);
      }
      await load();
    } catch (error) {
      setCommitError(error instanceof Error ? error.message : 'שמירת השינויים נכשלה');
    } finally {
      setIsCommitting(false);
    }
  }, [pendingChanges, pendingCount, load]);

  if (phase === 'idle' || phase === 'loading') {
    return (
      <div className="flex flex-col items-center justify-center p-20 space-y-4">
        <div className="w-12 h-12 border-4 border-amber-500/20 border-t-amber-500 rounded-full animate-spin" />
        <p className="text-slate-400 font-medium">טוען מסמכים לבחינה...</p>
      </div>
    );
  }

  if (phase === 'error') {
    return (
      <div className="flex flex-col items-center justify-center p-16 text-center space-y-4">
        <AlertCircle className="w-10 h-10 text-orange-400" />
        <p className="text-slate-300 max-w-sm">{errorMsg}</p>
        <button
          onClick={() => void load()}
          className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-sm text-slate-200 hover:bg-white/5"
        >
          <RefreshCw className="w-4 h-4" /> נסה שוב
        </button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-16 text-center space-y-3">
        <CheckCircle2 className="w-10 h-10 text-emerald-400" />
        <p className="text-white text-lg font-semibold">אין מסמכים לבחינה</p>
        <p className="text-slate-400 text-sm max-w-sm">
          כל המסמכים בתקופה זו מסווגים. העלו מסמכים נוספים או בחרו תקופה אחרת.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full" dir="rtl">
      <div className="px-4 py-3 border-b border-white/10">
        <h3 className="text-white font-bold font-outfit text-lg">בחינת קטגוריות מע״מ</h3>
        <p className="text-slate-400 text-xs mt-0.5">
          סקרו ועדכנו את קטגוריית הניכוי לכל מסמך לפני אישור הדוח · {items.length} מסמכים
        </p>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {items.map((item) => {
          const pending = pendingChanges[item.document_id];
          const effectiveCategory = pending ?? item.category ?? 'other';
          const isEdited = pending != null;
          return (
            <div
              key={item.document_id}
              className={cn(
                'rounded-xl border p-3 transition-colors',
                isEdited
                  ? 'border-amber-500/40 bg-amber-500/[0.06]'
                  : 'border-white/10 bg-[#0b1220]',
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {isEdited && <Pencil className="w-3 h-3 text-amber-400 shrink-0" />}
                    <p className="text-sm font-semibold text-white truncate">
                      {item.vendor || 'ספק לא ידוע'}
                    </p>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {item.date ? item.date.slice(0, 10) : '—'} ·{' '}
                    {item.doc_type === 'invoice' ? 'חשבונית' : 'הוצאה'} · מע״מ {formatILS(item.vat)}
                  </p>
                </div>
                <span className="text-base font-bold text-white tabular-nums shrink-0">
                  {formatILS(item.amount)}
                </span>
              </div>

              <div className="mt-2.5 flex items-center gap-2">
                <label className="text-[11px] text-slate-500 shrink-0">קטגוריה</label>
                <select
                  value={effectiveCategory}
                  onChange={(e) => setCategory(item, e.target.value)}
                  className={cn(
                    'flex-1 rounded-lg border bg-[#0f172a] px-2.5 py-1.5 text-sm text-slate-100',
                    'focus:outline-none focus:ring-1 focus:ring-amber-500/40',
                    isEdited ? 'border-amber-500/40' : 'border-white/10',
                  )}
                >
                  {KNOWN_DEDUCTION_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {categoryLabel(cat)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          );
        })}
      </div>

      {pendingCount > 0 && (
        <div className="border-t border-white/10 bg-[#0b1220] p-3 space-y-2">
          {commitError && (
            <p className="text-xs text-rose-400 text-center">{commitError}</p>
          )}
          <button
            onClick={() => void commit()}
            disabled={isCommitting}
            className={cn(
              'w-full inline-flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold',
              'bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-60',
            )}
          >
            {isCommitting ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            החל {pendingCount} שינויים
          </button>
        </div>
      )}
    </div>
  );
}
