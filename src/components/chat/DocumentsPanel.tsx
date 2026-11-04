"use client";

import React, { useEffect, useState } from 'react';
import { FileText, Loader2, AlertTriangle, ArrowUpRight, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface SessionDocumentListItem {
  id: string;
  kind: 'invoice' | 'expense';
  entityId: string;
  title: string;
  subtitle: string | null;
  status: string | null;
  amount: number | null;
  vat: number | null;
  totalAmount: number | null;
  currency: string;
  documentDate: string | null;
  createdAt: string;
  sourceFileUrl: string | null;
  originalFileName: string | null;
  mimeType: string | null;
  taxSessionId: string;
  isDeleted: boolean;
}

interface SessionDocumentsResponse {
  documents: SessionDocumentListItem[];
  count?: number;
}

interface CurrentSessionResponse {
  session?: { id: string } | null;
  id?: string;
}

function formatILS(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('he-IL', {
    style: 'currency',
    currency: 'ILS',
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDate(iso: string | null): string {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function DocumentsPanel() {
  const [loading, setLoading] = useState(true);
  const [docs, setDocs] = useState<SessionDocumentListItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const sessionRes = await fetch('/api/sessions/current', { credentials: 'same-origin' });
      if (!sessionRes.ok) throw new Error(`session HTTP ${sessionRes.status}`);
      const sessionJson = (await sessionRes.json()) as CurrentSessionResponse | { data?: CurrentSessionResponse };
      const inner =
        ('data' in sessionJson && sessionJson.data) ? sessionJson.data : (sessionJson as CurrentSessionResponse);
      const sessionId = inner.session?.id ?? inner.id;
      if (!sessionId) {
        setDocs([]);
        return;
      }

      const docsRes = await fetch(`/api/sessions/${sessionId}/documents?limit=100`, {
        credentials: 'same-origin',
      });
      if (!docsRes.ok) throw new Error(`documents HTTP ${docsRes.status}`);
      const docsJson = (await docsRes.json()) as { data?: SessionDocumentsResponse } | SessionDocumentsResponse;
      const payload = ('data' in docsJson && docsJson.data) ? docsJson.data : (docsJson as SessionDocumentsResponse);
      const live = (payload.documents || []).filter((d) => !d.isDeleted);
      setDocs(live);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 p-8 text-muted-foreground">
        <Loader2 className="w-6 h-6 animate-spin" />
        <p className="text-sm">טוען מסמכים…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 p-8 text-center">
        <AlertTriangle className="w-8 h-8 text-red-400" />
        <p className="text-sm text-muted-foreground">שגיאה בטעינת המסמכים</p>
        <p className="text-xs text-red-400">{error}</p>
        <Button variant="outline" size="sm" onClick={() => void load()} className="gap-2">
          <RefreshCw className="w-3 h-3" /> נסה שוב
        </Button>
      </div>
    );
  }

  if (docs.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 p-8 text-center text-muted-foreground">
        <FileText className="w-10 h-10 opacity-50" />
        <p className="font-medium text-foreground">אין מסמכים בתקופה זו</p>
        <p className="text-sm">העלה חשבונית או ייבא מ-Gmail כדי להתחיל</p>
      </div>
    );
  }

  const income = docs.filter((d) => d.kind === 'invoice');
  const expense = docs.filter((d) => d.kind === 'expense');

  return (
    <div className="flex flex-col h-full overflow-hidden" dir="rtl">
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-foreground">מסמכים בתקופה</h3>
          <p className="text-xs text-muted-foreground">
            {income.length} הכנסות · {expense.length} הוצאות
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => void load()} className="gap-1">
          <RefreshCw className="w-3 h-3" />
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-2">
        {docs.map((doc) => (
          <DocumentRow key={doc.id} doc={doc} />
        ))}
      </div>
    </div>
  );
}

function DocumentRow({ doc }: { doc: SessionDocumentListItem }) {
  const isIncome = doc.kind === 'invoice';
  const tintBorder = isIncome ? 'border-emerald-500/20' : 'border-rose-500/20';
  const tintAmount = isIncome ? 'text-emerald-400' : 'text-rose-400';
  const sign = isIncome ? '+' : '-';

  return (
    <a
      href={doc.sourceFileUrl ?? '#'}
      target={doc.sourceFileUrl ? '_blank' : undefined}
      rel="noopener noreferrer"
      className={`block rounded-lg border ${tintBorder} bg-white/[0.02] hover:bg-white/[0.04] p-3 transition-colors`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-foreground truncate">{doc.title}</p>
          {doc.subtitle && (
            <p className="text-xs text-muted-foreground truncate">{doc.subtitle}</p>
          )}
          <p className="text-[10px] text-muted-foreground/70 mt-1">
            {formatDate(doc.documentDate)}{doc.status ? ` · ${doc.status}` : ''}
          </p>
        </div>
        <div className="text-left shrink-0">
          <p className={`text-sm font-semibold ${tintAmount}`}>
            {sign}{formatILS(doc.totalAmount ?? doc.amount)}
          </p>
          {doc.vat != null && doc.vat > 0 && (
            <p className="text-[10px] text-muted-foreground">מע״מ {formatILS(doc.vat)}</p>
          )}
        </div>
        {doc.sourceFileUrl && (
          <ArrowUpRight className="w-3 h-3 text-muted-foreground shrink-0 mt-1" />
        )}
      </div>
    </a>
  );
}
