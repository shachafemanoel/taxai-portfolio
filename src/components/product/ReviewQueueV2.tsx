'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  ExternalLink,
  FileText,
  ImageIcon,
  Keyboard,
  Loader2,
  Mail,
  PencilLine,
  RefreshCw,
  Repeat,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type {
  ReviewActionCapabilities,
  ReviewRecordPatch,
  ReviewValidationReport,
} from '@/lib/review-queue/types';
import { cn } from '@/lib/utils';

type ReviewItem = {
  id: string;
  kind: 'invoice' | 'expense' | 'scanJob';
  entityId: string;
  title: string;
  subtitle: string;
  amount: number;
  aiStatus: string;
  issues: string[];
  createdAt: string;
  gmailMessageId?: string | null;
  recordDate?: string | null;
  currentCounterpartyName?: string | null;
  currentAmount?: number;
  currentVat?: number;
  currentTotalAmount?: number;
  currentInvoiceNumber?: string | null;
  currentTaxId?: string | null;
  currentCategory?: string | null;
  currentCurrency?: string | null;
  currentDocumentType?: string | null;
  currentBranch?: string | null;
  currentAddress?: string | null;
  currentPaymentMethod?: string | null;
  currentCardLastFour?: string | null;
  currentInstallments?: number | null;
  availableActions: ReviewActionCapabilities;
  validationSummary: ReviewValidationReport;
  canRescan: boolean;
  linkedScanJobId?: string | null;
  sourceFileUrl?: string | null;
  originalFileName?: string | null;
  mimeType?: string | null;
};

type GmailSuggestion = {
  eligible: boolean;
  reason?: string;
  fillsGaps?: Record<string, string | number | null | undefined>;
  suggested?: Record<string, string | number | null | undefined>;
  meta?: {
    attachmentsScanned: number;
    extractionMethod: string;
    sourceLabels?: string[];
    gmailQueries?: string[];
  };
};

type RecordRescanResponse = {
  mode: 'record_repair';
  suggestedPatch: ReviewRecordPatch;
  currentValidation: ReviewValidationReport;
  validation: ReviewValidationReport;
  meta?: {
    sourceLabels?: string[];
    evidenceSummary?: string | null;
    linkedScanJobId?: string | null;
    [key: string]: unknown;
  };
};

type FilterType = 'all' | 'invoice' | 'expense' | 'scanJob';

type WorkbenchForm = {
  counterpartyName: string;
  date: string;
  amount: string;
  vat: string;
  totalAmount: string;
  invoiceNumber: string;
  taxId: string;
  currency: string;
  documentType: string;
  category: string;
  branch: string;
  address: string;
  paymentMethod: string;
  cardLastFour: string;
  installments: string;
  manualTotalAmount: string;
  manualInvoiceNumber: string;
  invoiceNumberSkipped: boolean;
  forceSave: boolean;
};

type ToolState = {
  label: string;
  message?: string;
  sourceLabels?: string[];
  validation?: ReviewValidationReport | null;
  confidence?: number | null;
  evidenceSummary?: string | null;
};

const KIND_LABELS: Record<ReviewItem['kind'], string> = {
  invoice: 'חשבונית הכנסה',
  expense: 'הוצאה',
  scanJob: 'מסמך סרוק',
};

const KIND_COLORS: Record<ReviewItem['kind'], string> = {
  invoice: 'border-blue-500/25 bg-blue-500/10 text-blue-200',
  expense: 'border-rose-500/25 bg-rose-500/10 text-rose-200',
  scanJob: 'border-amber-500/25 bg-amber-500/10 text-amber-200',
};

const VERDICT_COLORS: Record<ReviewValidationReport['verdict'], string> = {
  approved: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200',
  needs_review: 'border-amber-500/25 bg-amber-500/10 text-amber-200',
  blocked: 'border-rose-500/25 bg-rose-500/10 text-rose-200',
};

function fmtDate(value: string | null | undefined) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('he-IL', { day: 'numeric', month: 'short', year: 'numeric' });
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  ILS: '₪',
  NIS: '₪',
  USD: '$',
  EUR: '€',
  GBP: '£',
  CAD: 'CA$',
  AUD: 'A$',
  CHF: 'Fr',
  JPY: '¥',
};

function fmtAmount(value: number | undefined, currency?: string | null) {
  if (value == null || !Number.isFinite(value)) return '—';
  const sym = CURRENCY_SYMBOLS[currency?.toUpperCase() ?? 'ILS'] ?? (currency ?? '₪');
  return `${sym}${Math.abs(value).toLocaleString('he-IL')}`;
}

function buildForm(item: ReviewItem): WorkbenchForm {
  return {
    counterpartyName: item.currentCounterpartyName || '',
    date: item.recordDate ? item.recordDate.slice(0, 10) : '',
    amount: item.currentAmount != null ? String(item.currentAmount) : '',
    vat: item.currentVat != null ? String(item.currentVat) : '',
    totalAmount: item.currentTotalAmount != null ? String(item.currentTotalAmount) : '',
    invoiceNumber: item.currentInvoiceNumber || '',
    taxId: item.currentTaxId || '',
    currency: item.currentCurrency || 'ILS',
    documentType: item.currentDocumentType || '',
    category: item.currentCategory || '',
    branch: item.currentBranch || '',
    address: item.currentAddress || '',
    paymentMethod: item.currentPaymentMethod || '',
    cardLastFour: item.currentCardLastFour || '',
    installments: item.currentInstallments != null ? String(item.currentInstallments) : '',
    manualTotalAmount: item.currentTotalAmount != null ? String(item.currentTotalAmount) : '',
    manualInvoiceNumber: item.currentInvoiceNumber || '',
    invoiceNumberSkipped: false,
    forceSave: false,
  };
}

function parseNumberOrUndefined(value: string) {
  const raw = value.trim();
  if (!raw) return undefined;
  const parsed = Number(raw.replace(/,/g, '.'));
  return Number.isFinite(parsed) ? parsed : undefined;
}

function normalizeString(value: string | null | undefined) {
  return (value || '').trim();
}

function getRecordPayload(item: ReviewItem, form: WorkbenchForm) {
  const payload: Record<string, unknown> = {};
  const compare = [
    ['counterpartyName', normalizeString(item.currentCounterpartyName), normalizeString(form.counterpartyName)],
    ['invoiceNumber', normalizeString(item.currentInvoiceNumber), normalizeString(form.invoiceNumber)],
    ['taxId', normalizeString(item.currentTaxId), normalizeString(form.taxId)],
    ['date', normalizeString(item.recordDate?.slice(0, 10)), normalizeString(form.date)],
    ['currency', normalizeString(item.currentCurrency), normalizeString(form.currency)],
    ['documentType', normalizeString(item.currentDocumentType), normalizeString(form.documentType)],
    ['category', normalizeString(item.currentCategory), normalizeString(form.category)],
    ['branch', normalizeString(item.currentBranch), normalizeString(form.branch)],
    ['address', normalizeString(item.currentAddress), normalizeString(form.address)],
    ['paymentMethod', normalizeString(item.currentPaymentMethod), normalizeString(form.paymentMethod)],
    ['cardLastFour', normalizeString(item.currentCardLastFour), normalizeString(form.cardLastFour)],
  ] as const;

  for (const [key, current, next] of compare) {
    if (current !== next) payload[key] = next || null;
  }

  const numericCompare: Array<[string, number | null | undefined, string]> = [
    ['amount', item.currentAmount, form.amount],
    ['vat', item.currentVat, form.vat],
    ['totalAmount', item.currentTotalAmount, form.totalAmount],
    ['installments', item.currentInstallments, form.installments],
  ];
  for (const [key, current, raw] of numericCompare) {
    const next = parseNumberOrUndefined(raw);
    const currentNumber = current == null ? undefined : Number(current);
    if ((currentNumber ?? undefined) !== next) {
      payload[key] = next ?? null;
    }
  }

  return payload;
}

function getDiffEntries(item: ReviewItem, form: WorkbenchForm) {
  const payload = getRecordPayload(item, form);
  const labels: Record<string, string> = {
    counterpartyName: 'צד נגדי',
    date: 'תאריך',
    amount: 'לפני מע"מ',
    vat: 'מע"מ',
    totalAmount: 'סה"כ',
    invoiceNumber: 'מספר חשבונית',
    taxId: 'מספר עוסק',
    currency: 'מטבע',
    documentType: 'סוג מסמך',
    category: 'קטגוריה',
    branch: 'סניף',
    address: 'כתובת',
    paymentMethod: 'אמצעי תשלום',
    cardLastFour: '4 ספרות אחרונות',
    installments: 'תשלומים',
  };

  return Object.entries(payload).map(([key, value]) => ({
    key,
    label: labels[key] || key,
    from:
      key === 'amount'
        ? fmtAmount(item.currentAmount, item.currentCurrency)
        : key === 'vat'
          ? fmtAmount(item.currentVat, item.currentCurrency)
          : key === 'totalAmount'
            ? fmtAmount(item.currentTotalAmount, item.currentCurrency)
            : key === 'date'
              ? fmtDate(item.recordDate)
              : String((item as Record<string, unknown>)[`current${key[0].toUpperCase()}${key.slice(1)}`] ?? '—'),
    to:
      key === 'amount' || key === 'vat' || key === 'totalAmount'
        ? fmtAmount(typeof value === 'number' ? value : Number(value || 0), form.currency || item.currentCurrency)
        : value == null || value === ''
          ? '—'
          : String(value),
  }));
}

function stagePatch(form: WorkbenchForm, patch: ReviewRecordPatch): WorkbenchForm {
  return {
    ...form,
    counterpartyName:
      patch.counterpartyName !== undefined ? patch.counterpartyName || '' : form.counterpartyName,
    date: patch.date !== undefined ? patch.date || '' : form.date,
    amount: patch.amount !== undefined && patch.amount != null ? String(patch.amount) : form.amount,
    vat: patch.vat !== undefined && patch.vat != null ? String(patch.vat) : form.vat,
    totalAmount:
      patch.totalAmount !== undefined && patch.totalAmount != null ? String(patch.totalAmount) : form.totalAmount,
    invoiceNumber:
      patch.invoiceNumber !== undefined ? patch.invoiceNumber || '' : form.invoiceNumber,
    taxId: patch.taxId !== undefined ? patch.taxId || '' : form.taxId,
    currency: patch.currency !== undefined ? patch.currency || '' : form.currency,
    documentType:
      patch.documentType !== undefined ? patch.documentType || '' : form.documentType,
    category: patch.category !== undefined ? patch.category || '' : form.category,
    branch: patch.branch !== undefined ? patch.branch || '' : form.branch,
    address: patch.address !== undefined ? patch.address || '' : form.address,
    paymentMethod:
      patch.paymentMethod !== undefined ? patch.paymentMethod || '' : form.paymentMethod,
    cardLastFour:
      patch.cardLastFour !== undefined ? patch.cardLastFour || '' : form.cardLastFour,
    installments:
      patch.installments !== undefined && patch.installments != null
        ? String(patch.installments)
        : form.installments,
  };
}

function verdictLabel(verdict: ReviewValidationReport['verdict']) {
  if (verdict === 'approved') return 'תקין';
  if (verdict === 'blocked') return 'חסום';
  return 'לבדיקה';
}

function fieldLabel(code: string) {
  const map: Record<string, string> = {
    invoiceNumber: 'מספר חשבונית',
    totalAmount: 'סה"כ',
    amount: 'לפני מע"מ',
    vat: 'מע"מ',
    date: 'תאריך',
    taxId: 'מספר עוסק',
    currency: 'מטבע',
    documentType: 'סוג מסמך',
    counterpartyName: 'צד נגדי',
  };
  return map[code] || code;
}

function ReviewDocumentPreview({ item }: { item: ReviewItem }) {
  const url = item.sourceFileUrl;
  const mimeType = item.mimeType || '';
  const fileName = item.originalFileName || item.title;
  const isPdf = mimeType.includes('pdf') || /\.pdf($|\?)/i.test(url || fileName);
  const isImage = mimeType.startsWith('image/') || /\.(png|jpe?g|webp|gif|heic)($|\?)/i.test(url || fileName);

  return (
    <div className="rounded-lg border border-white/10 bg-white/5 p-3">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-medium text-white">
            {isImage ? <ImageIcon className="h-3.5 w-3.5 text-blue-300" /> : <FileText className="h-3.5 w-3.5 text-blue-300" />}
            תצוגת מקור
          </div>
          <p className="mt-1 truncate text-[11px] text-slate-400">{fileName}</p>
        </div>
        {url && (
          <Button asChild variant="outline" size="sm" className="h-8 shrink-0 border-white/10 text-xs text-slate-300">
            <a href={url} target="_blank" rel="noopener noreferrer" aria-label="פתח מקור">
              <ExternalLink className="h-3 w-3" />
            </a>
          </Button>
        )}
      </div>

      {!url ? (
        <div className="flex min-h-[260px] flex-col items-center justify-center gap-2 rounded-md border border-dashed border-white/10 bg-black/20 text-center text-xs text-slate-400">
          <FileText className="h-7 w-7 opacity-60" />
          אין קובץ מקור זמין.
        </div>
      ) : isPdf ? (
        <iframe title={`review-preview-${item.id}`} src={url} className="h-[420px] w-full rounded-md border border-white/10 bg-white" />
      ) : isImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={fileName} className="max-h-[520px] min-h-[260px] w-full rounded-md border border-white/10 bg-white object-contain" />
      ) : (
        <div className="flex min-h-[260px] flex-col items-center justify-center gap-2 rounded-md border border-white/10 bg-black/20 text-center text-xs text-slate-400">
          <FileText className="h-7 w-7 opacity-60" />
          תצוגה מקדימה אינה זמינה לסוג הקובץ.
        </div>
      )}
    </div>
  );
}

export function ReviewQueueV2({ onRefresh }: { onRefresh?: () => void }) {
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState<string | null>(null);
  const [openItemId, setOpenItemId] = useState<string | null>(null);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [filterType, setFilterType] = useState<FilterType>('all');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkActing, setBulkActing] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [form, setForm] = useState<WorkbenchForm | null>(null);
  const [toolState, setToolState] = useState<Record<string, ToolState>>({});
  const [validationOverrides, setValidationOverrides] = useState<Record<string, ReviewValidationReport>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setSelected(new Set());
    try {
      const res = await fetch('/api/review-queue');
      const data = await res.json();
      setItems(Array.isArray(data.items) ? data.items : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = filterType === 'all' ? items : items.filter((item) => item.kind === filterType);
  const counts: Record<FilterType, number> = {
    all: items.length,
    invoice: items.filter((item) => item.kind === 'invoice').length,
    expense: items.filter((item) => item.kind === 'expense').length,
    scanJob: items.filter((item) => item.kind === 'scanJob').length,
  };

  const openWorkbench = (item: ReviewItem) => {
    setOpenItemId(item.id);
    setForm(buildForm(item));
    setToolState((current) => ({
      ...current,
      [item.id]: current[item.id] || { label: 'בדיקה ידנית' },
    }));
  };

  const closeWorkbench = () => {
    setOpenItemId(null);
    setForm(null);
  };

  const runAction = async (itemId: string, action: string, extra?: Record<string, unknown>) => {
    setActingId(itemId);
    try {
      await fetch(`/api/review-queue/${encodeURIComponent(itemId)}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...extra }),
      });
      closeWorkbench();
      await load();
      onRefresh?.();
    } finally {
      setActingId(null);
    }
  };

  const handleApprove = (id: string) => runAction(id, 'approve');
  const handleDelete = (id: string) => runAction(id, 'delete');

  const handleSaveRecord = async (item: ReviewItem) => {
    if (!form) return;
    const payload = getRecordPayload(item, form);
    if (Object.keys(payload).length === 0) {
      await handleApprove(item.id);
      return;
    }
    await runAction(item.id, 'update_fields', payload);
  };

  const handleResumeScanJob = async (item: ReviewItem) => {
    if (!form) return;
    setActingId(item.id);
    try {
      const payload = new FormData();
      payload.set('scanJobId', item.entityId);
      payload.set('type', 'auto');
      if (form.manualTotalAmount.trim()) payload.set('manualTotalAmount', form.manualTotalAmount.trim());
      if (form.manualInvoiceNumber.trim()) payload.set('manualInvoiceNumber', form.manualInvoiceNumber.trim());
      if (form.invoiceNumberSkipped) payload.set('invoiceNumberSkipped', 'true');
      if (form.forceSave) payload.set('forceSave', 'true');

      await fetch('/api/upload', {
        method: 'POST',
        body: payload,
      });

      closeWorkbench();
      await load();
      onRefresh?.();
    } finally {
      setActingId(null);
    }
  };

  const handleBulkApprove = async () => {
    if (selected.size === 0) return;
    setBulkActing(true);
    try {
      await fetch('/api/review-queue/bulk-action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'approve', itemIds: Array.from(selected) }),
      });
      closeWorkbench();
      await load();
      onRefresh?.();
    } finally {
      setBulkActing(false);
    }
  };

  const fetchGmailSuggestions = async (item: ReviewItem) => {
    setActingId(item.id);
    try {
      openWorkbench(item);
      const res = await fetch(`/api/review-queue/gmail-suggestions?itemId=${encodeURIComponent(item.id)}`);
      const data = (await res.json()) as GmailSuggestion;
      if (data.eligible) {
        setForm((current) => (current ? stagePatch(current, (data.fillsGaps || data.suggested || {}) as ReviewRecordPatch) : current));
      }
      setToolState((current) => ({
        ...current,
        [item.id]: {
          label: 'Gmail / קבצים',
          message: data.eligible
            ? `נמצאו השלמות מתוך ${data.meta?.attachmentsScanned ?? 0} קבצים`
            : data.reason || 'לא נמצאה התאמה מספקת',
          sourceLabels: data.meta?.sourceLabels,
        },
      }));
    } finally {
      setActingId(null);
    }
  };

  const fetchAIFix = async (item: ReviewItem) => {
    setActingId(item.id);
    try {
      openWorkbench(item);
      const res = await fetch(`/api/review-queue/${encodeURIComponent(item.id)}/ai-fix`, {
        method: 'POST',
      });
      const data = await res.json();
      if (data.success) {
        setForm((current) => (current ? stagePatch(current, (data.result || {}) as ReviewRecordPatch) : current));
      }
      setToolState((current) => ({
        ...current,
        [item.id]: {
          label: 'Gemini Repair',
          message: data.success ? 'התקבלה הצעת תיקון ממוקדת' : data.error || 'לא התקבלה הצעת תיקון',
          sourceLabels: data.meta?.sourceLabels,
          confidence: typeof data.result?.confidence === 'number' ? data.result.confidence : null,
          evidenceSummary: typeof data.result?.evidenceSummary === 'string' ? data.result.evidenceSummary : null,
        },
      }));
    } finally {
      setActingId(null);
    }
  };

  const fetchRescan = async (item: ReviewItem) => {
    setActingId(item.id);
    try {
      const res = await fetch(`/api/review-queue/${encodeURIComponent(item.id)}/rescan`, {
        method: 'POST',
      });
      const data = await res.json();

      if (item.kind === 'scanJob') {
        setToolState((current) => ({
          ...current,
          [item.id]: {
            label: 'Rescan',
            message:
              data.status === 'processing'
                ? 'הסריקה החוזרת הופעלה מחדש'
                : data.error || 'המסמך נסרק מחדש',
          },
        }));
        closeWorkbench();
        await load();
        onRefresh?.();
        return;
      }

      const recordData = data as RecordRescanResponse;
      openWorkbench(item);
      setForm((current) => (current ? stagePatch(current, recordData.suggestedPatch || {}) : current));
      setValidationOverrides((current) => ({
        ...current,
        [item.id]: recordData.validation,
      }));
      setToolState((current) => ({
        ...current,
        [item.id]: {
          label: 'Rescan',
          message: recordData.validation.summary,
          sourceLabels: recordData.meta?.sourceLabels,
          validation: recordData.validation,
        },
      }));
    } finally {
      setActingId(null);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const item = filtered[focusedIndex];
      if (!item) return;

      if (event.key === 'Enter') {
        event.preventDefault();
        void handleApprove(item.id);
      }
      if (event.key.toLowerCase() === 'e') {
        event.preventDefault();
        openWorkbench(item);
      }
      if (event.key.toLowerCase() === 'r' && item.canRescan) {
        event.preventDefault();
        void fetchRescan(item);
      }
      if (event.key.toLowerCase() === 'd') {
        event.preventDefault();
        void runAction(item.id, 'mark_duplicate');
      }
      if (event.key === 'Escape') {
        closeWorkbench();
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setFocusedIndex((value) => Math.min(value + 1, filtered.length - 1));
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setFocusedIndex((value) => Math.max(value - 1, 0));
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, focusedIndex]);

  if (loading) {
    return (
      <div dir="rtl" className="flex flex-col items-center justify-center gap-3 py-20">
        <Loader2 className="h-8 w-8 animate-spin text-blue-400" />
        <p className="text-sm text-slate-400">טוען תור בדיקה...</p>
      </div>
    );
  }

  return (
    <div dir="rtl" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white font-outfit">תור בדיקה</h2>
          <p className="mt-0.5 text-sm text-slate-400">
            {items.length === 0 ? 'הכל נקי' : `${items.length} פריטים ממתינים לטיפול`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selected.size > 0 && (
            <Button
              size="sm"
              onClick={handleBulkApprove}
              disabled={bulkActing}
              className="h-8 gap-1.5 bg-emerald-600 text-xs hover:bg-emerald-500"
            >
              {bulkActing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
              אשר {selected.size}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowShortcuts((value) => !value)}
            className="h-8 gap-1.5 border-white/10 text-xs text-slate-300"
          >
            <Keyboard className="h-3 w-3" />
            קיצורים
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={load}
            className="h-8 border-white/10 text-slate-300"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {showShortcuts && (
        <div className="grid gap-2 rounded-lg border border-white/10 bg-white/5 p-4 text-xs md:grid-cols-4">
          {[
            ['Enter', 'אישור'],
            ['E', 'פתיחת Workbench'],
            ['R', 'סריקה מחדש'],
            ['D', 'סימון כפילות'],
          ].map(([key, label]) => (
            <div key={key} className="flex items-center gap-2">
              <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">{key}</kbd>
              <span className="text-slate-400">{label}</span>
            </div>
          ))}
        </div>
      )}

      <div className="flex w-fit gap-1 rounded-lg bg-white/5 p-1">
        {(['all', 'invoice', 'expense', 'scanJob'] as FilterType[]).map((type) => (
          <button
            key={type}
            onClick={() => {
              setFilterType(type);
              setFocusedIndex(0);
            }}
            className={cn(
              'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs transition-colors',
              filterType === type ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white',
            )}
          >
            {type === 'all' ? 'הכל' : KIND_LABELS[type]}
            {counts[type] > 0 && (
              <span className={cn(
                'flex h-4 w-4 items-center justify-center rounded-full text-[9px]',
                filterType === type ? 'bg-white/20 text-white' : 'bg-white/10 text-slate-300',
              )}>
                {counts[type]}
              </span>
            )}
          </button>
        ))}
      </div>

      {filtered.length > 1 && (
        <button
          onClick={() =>
            setSelected(selected.size === filtered.length ? new Set() : new Set(filtered.map((item) => item.id)))
          }
          className="flex items-center gap-2 px-1 text-xs text-slate-400 transition-colors hover:text-white"
        >
          {selected.size === filtered.length ? (
            <CheckSquare className="h-3.5 w-3.5 text-blue-400" />
          ) : (
            <Square className="h-3.5 w-3.5" />
          )}
          {selected.size === filtered.length ? 'בטל בחירה' : 'בחר הכל'}
        </button>
      )}

      {filtered.length === 0 && (
        <div className="space-y-3 py-16 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-lg bg-emerald-500/10">
            <Check className="h-8 w-8 text-emerald-400" />
          </div>
          <p className="font-semibold text-white">אין פריטים לבדיקה</p>
          <p className="text-sm text-slate-400">כל המסמכים תקינים</p>
        </div>
      )}

      <div className="space-y-3">
        {filtered.map((item, index) => {
          const isFocused = index === focusedIndex;
          const isOpen = openItemId === item.id;
          const isSelected = selected.has(item.id);
          const isActing = actingId === item.id;
          const validation = validationOverrides[item.id] || item.validationSummary;
          const stagedDiff = isOpen && form && item.kind !== 'scanJob' ? getDiffEntries(item, form) : [];
          const currentToolState = toolState[item.id];

          return (
            <div
              key={item.id}
              className={cn(
                'overflow-hidden rounded-lg border transition-colors',
                isFocused ? 'border-blue-500/40 bg-blue-500/5' : 'border-white/10 bg-white/5',
                isSelected && 'border-emerald-500/35',
                isActing && 'opacity-70',
              )}
              onClick={() => setFocusedIndex(index)}
            >
              <div className="p-4">
                <div className="flex flex-wrap items-start gap-3">
                  <button
                    onClick={(event) => {
                      event.stopPropagation();
                      setSelected((current) => {
                        const next = new Set(current);
                        if (next.has(item.id)) next.delete(item.id);
                        else next.add(item.id);
                        return next;
                      });
                    }}
                    className="mt-0.5 text-slate-400 transition-colors hover:text-white"
                  >
                    {isSelected ? (
                      <CheckSquare className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <Square className="h-4 w-4" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="mb-1 flex flex-wrap items-center gap-2">
                          <Badge className={cn('border text-[10px]', KIND_COLORS[item.kind])}>
                            {KIND_LABELS[item.kind]}
                          </Badge>
                          <Badge className={cn('border text-[10px]', VERDICT_COLORS[validation.verdict])}>
                            {verdictLabel(validation.verdict)}
                          </Badge>
                          {item.linkedScanJobId && item.kind !== 'scanJob' && (
                            <Badge className="border border-white/10 bg-white/5 text-[10px] text-slate-300">
                              מקור סריקה מקושר
                            </Badge>
                          )}
                        </div>
                        <p className="truncate text-sm font-semibold text-white">{item.title}</p>
                        <p className="truncate text-xs text-slate-400">{item.subtitle}</p>
                        <p className="mt-1 text-[11px] text-slate-500">{validation.summary}</p>
                      </div>

                      <div className="shrink-0 text-left">
                        <p className="text-lg font-bold text-white">{fmtAmount(item.currentTotalAmount ?? item.amount, item.currentCurrency)}</p>
                        {item.currentCurrency && item.currentCurrency !== 'ILS' && (
                          <p className="text-[10px] text-amber-400">{item.currentCurrency}</p>
                        )}
                        <p className="text-[10px] text-slate-500">{fmtDate(item.recordDate ?? item.createdAt)}</p>
                      </div>
                    </div>

                    {item.issues.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {item.issues.map((issue) => (
                          <span
                            key={issue}
                            className="inline-flex items-center gap-1 rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-300"
                          >
                            <AlertTriangle className="h-2.5 w-2.5" />
                            {issue}
                          </span>
                        ))}
                      </div>
                    )}

                    {!isOpen && (
                      <div className="flex flex-wrap gap-2">
                        {item.availableActions.approve && (
                          <Button
                            size="sm"
                            onClick={(event) => {
                              event.stopPropagation();
                              void handleApprove(item.id);
                            }}
                            className="h-8 gap-1.5 bg-emerald-600 text-xs hover:bg-emerald-500"
                          >
                            <Check className="h-3 w-3" />
                            אשר
                          </Button>
                        )}
                        {item.availableActions.rescan && item.canRescan && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={(event) => {
                              event.stopPropagation();
                              void fetchRescan(item);
                            }}
                            className="h-8 gap-1.5 border-white/10 text-xs text-slate-300"
                          >
                            <RotateCcw className="h-3 w-3" />
                            סריקה מחדש
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={(event) => {
                            event.stopPropagation();
                            isOpen ? closeWorkbench() : openWorkbench(item);
                          }}
                          className="h-8 gap-1.5 border-white/10 text-xs text-slate-300"
                        >
                          <PencilLine className="h-3 w-3" />
                          פתח Workbench
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {isOpen && form && (
                <div className="border-t border-white/10 bg-black/20 p-4">
                  <div className="grid gap-4 xl:grid-cols-[minmax(280px,0.8fr)_1.3fr_1fr]">
                    <ReviewDocumentPreview item={item} />
                    <div className="space-y-4">
                      <div className="rounded-lg border border-white/10 bg-white/5 p-3">
                        <div className="mb-3 flex flex-wrap items-center gap-2">
                          <Badge className={cn('border text-[10px]', VERDICT_COLORS[validation.verdict])}>
                            {verdictLabel(validation.verdict)}
                          </Badge>
                          <span className="text-xs text-slate-300">{validation.summary}</span>
                        </div>

                        {validation.provenance.length > 0 && (
                          <div className="mb-3 flex flex-wrap gap-1">
                            {validation.provenance.map((entry) => (
                              <span
                                key={entry}
                                className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-300"
                              >
                                {entry}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="space-y-2">
                          {validation.findings.length === 0 ? (
                            <p className="text-xs text-emerald-300">לא נמצאו חריגות.</p>
                          ) : (
                            validation.findings.map((finding) => (
                              <div
                                key={`${finding.code}-${finding.field || 'general'}-${finding.message}`}
                                className="rounded-md border border-white/10 bg-black/20 p-2"
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs text-white">{finding.message}</span>
                                  <Badge className="border border-white/10 bg-white/5 text-[10px] text-slate-300">
                                    {finding.fixability === 'auto_fixable'
                                      ? 'ניתן לתיקון'
                                      : finding.fixability === 'blocking'
                                        ? 'חוסם'
                                        : 'ידני'}
                                  </Badge>
                                  {finding.field && (
                                    <span className="text-[10px] text-slate-400">
                                      {fieldLabel(finding.field)}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      </div>

                      {item.kind === 'scanJob' ? (
                        <div className="space-y-3 rounded-lg border border-white/10 bg-white/5 p-3">
                          <p className="text-xs font-medium text-white">השלמה ידנית לפני המשך עיבוד</p>
                          <div className="grid gap-3 md:grid-cols-2">
                            <div>
                              <p className="mb-1 text-[11px] text-slate-400">סה&quot;כ ידני</p>
                              <Input
                                value={form.manualTotalAmount}
                                onChange={(event) =>
                                  setForm((current) => current ? { ...current, manualTotalAmount: event.target.value } : current)
                                }
                                className="h-9 border-white/10 bg-white/5 text-sm text-white"
                              />
                            </div>
                            <div>
                              <p className="mb-1 text-[11px] text-slate-400">מספר חשבונית ידני</p>
                              <Input
                                value={form.manualInvoiceNumber}
                                onChange={(event) =>
                                  setForm((current) => current ? { ...current, manualInvoiceNumber: event.target.value } : current)
                                }
                                className="h-9 border-white/10 bg-white/5 text-sm text-white"
                              />
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-4 text-xs text-slate-300">
                            <label className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={form.invoiceNumberSkipped}
                                onChange={(event) =>
                                  setForm((current) =>
                                    current ? { ...current, invoiceNumberSkipped: event.target.checked } : current,
                                  )
                                }
                              />
                              אין מספר חשבונית במסמך
                            </label>
                            <label className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={form.forceSave}
                                onChange={(event) =>
                                  setForm((current) =>
                                    current ? { ...current, forceSave: event.target.checked } : current,
                                  )
                                }
                              />
                              המשך למרות אזהרת כפילות
                            </label>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3 rounded-lg border border-white/10 bg-white/5 p-3">
                          <p className="text-xs font-medium text-white">Patch ממתין לאישור</p>
                          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                            {[
                              ['counterpartyName', 'צד נגדי'],
                              ['date', 'תאריך'],
                              ['invoiceNumber', 'מספר חשבונית'],
                              ['taxId', 'מספר עוסק'],
                              ['amount', 'לפני מע"מ'],
                              ['vat', 'מע"מ'],
                              ['totalAmount', 'סה"כ'],
                              ['currency', 'מטבע'],
                              ['documentType', 'סוג מסמך'],
                              ['category', 'קטגוריה'],
                              ['branch', 'סניף'],
                              ['address', 'כתובת'],
                              ['paymentMethod', 'אמצעי תשלום'],
                              ['cardLastFour', '4 ספרות אחרונות'],
                              ['installments', 'תשלומים'],
                            ].map(([key, label]) => (
                              <div key={key}>
                                <p className="mb-1 text-[11px] text-slate-400">{label}</p>
                                <Input
                                  value={form[key as keyof WorkbenchForm] as string}
                                  onChange={(event) =>
                                    setForm((current) =>
                                      current ? { ...current, [key]: event.target.value } : current,
                                    )
                                  }
                                  className="h-9 border-white/10 bg-white/5 text-sm text-white"
                                />
                              </div>
                            ))}
                          </div>

                          {stagedDiff.length > 0 && (
                            <div className="rounded-md border border-blue-500/20 bg-blue-500/5 p-3">
                              <p className="mb-2 text-xs font-medium text-blue-200">שינויים ממתינים לשמירה</p>
                              <div className="space-y-1.5 text-xs text-slate-300">
                                {stagedDiff.map((entry) => (
                                  <div key={entry.key} className="flex flex-wrap items-center gap-2">
                                    <span className="min-w-24 text-slate-400">{entry.label}</span>
                                    <span className="rounded bg-white/5 px-1.5 py-0.5 text-slate-400">{entry.from}</span>
                                    <span>←</span>
                                    <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-emerald-200">{entry.to}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="space-y-4">
                      <div className="rounded-lg border border-white/10 bg-white/5 p-3">
                        <p className="mb-3 text-xs font-medium text-white">פעולות ראשיות</p>
                        <div className="flex flex-wrap gap-2">
                          {item.availableActions.approve && item.kind !== 'scanJob' && (
                            <Button
                              onClick={() => void handleSaveRecord(item)}
                              disabled={isActing}
                              className="h-9 gap-1.5 bg-emerald-600 text-xs hover:bg-emerald-500"
                            >
                              {isActing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                              שמור ואשר
                            </Button>
                          )}
                          {item.kind === 'scanJob' && (
                            <Button
                              onClick={() => void handleResumeScanJob(item)}
                              disabled={isActing}
                              className="h-9 gap-1.5 bg-emerald-600 text-xs hover:bg-emerald-500"
                            >
                              {isActing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                              שמור והמשך
                            </Button>
                          )}
                          {item.availableActions.rescan && item.canRescan && (
                            <Button
                              variant="outline"
                              onClick={() => void fetchRescan(item)}
                              disabled={isActing}
                              className="h-9 gap-1.5 border-white/10 text-xs text-slate-300"
                            >
                              <RotateCcw className="h-3 w-3" />
                              סריקה מחדש
                            </Button>
                          )}
                          {item.availableActions.approve && item.kind === 'scanJob' && (
                            <Button
                              variant="outline"
                              onClick={() => void handleApprove(item.id)}
                              disabled={isActing}
                              className="h-9 gap-1.5 border-white/10 text-xs text-slate-300"
                            >
                              <Check className="h-3 w-3" />
                              אשר ללא שינוי
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="rounded-lg border border-white/10 bg-white/5 p-3">
                        <p className="mb-3 text-xs font-medium text-white">כלי תיקון</p>
                        <div className="flex flex-wrap gap-2">
                          {item.availableActions.manualEdit && (
                            <Button variant="outline" className="h-9 gap-1.5 border-white/10 text-xs text-slate-300">
                              <PencilLine className="h-3 w-3" />
                              עריכה ידנית
                            </Button>
                          )}
                          {item.availableActions.gmailSearch && (
                            <Button
                              variant="outline"
                              onClick={() => void fetchGmailSuggestions(item)}
                              disabled={isActing}
                              className="h-9 gap-1.5 border-white/10 text-xs text-slate-300"
                            >
                              <Mail className="h-3 w-3" />
                              Gmail / קבצים
                            </Button>
                          )}
                          {item.availableActions.aiRepair && (
                            <Button
                              variant="outline"
                              onClick={() => void fetchAIFix(item)}
                              disabled={isActing}
                              className="h-9 gap-1.5 border-amber-500/25 text-xs text-amber-200"
                            >
                              <Sparkles className="h-3 w-3" />
                              תקן עם Gemini
                            </Button>
                          )}
                          {item.availableActions.reclassify && (
                            <Button
                              variant="outline"
                              onClick={() => void runAction(item.id, 'reclassify')}
                              disabled={isActing}
                              className="h-9 gap-1.5 border-white/10 text-xs text-slate-300"
                            >
                              <Repeat className="h-3 w-3" />
                              סיווג מחדש
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="rounded-lg border border-rose-500/20 bg-rose-500/5 p-3">
                        <p className="mb-3 text-xs font-medium text-rose-200">פעולות מסמנות</p>
                        <div className="flex flex-wrap gap-2">
                          {item.availableActions.markDuplicate && (
                            <Button
                              variant="outline"
                              onClick={() => void runAction(item.id, 'mark_duplicate')}
                              disabled={isActing}
                              className="h-9 gap-1.5 border-rose-500/20 text-xs text-rose-200"
                            >
                              <Repeat className="h-3 w-3" />
                              סמן כפילות
                            </Button>
                          )}
                          {item.availableActions.delete && (
                            <Button
                              variant="outline"
                              onClick={() => void handleDelete(item.id)}
                              disabled={isActing}
                              className="h-9 gap-1.5 border-rose-500/20 text-xs text-rose-300"
                            >
                              <Trash2 className="h-3 w-3" />
                              מחק (לאשפה)
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            onClick={closeWorkbench}
                            className="h-9 border-white/10 text-xs text-slate-300"
                          >
                            סגור
                          </Button>
                        </div>
                      </div>

                      {currentToolState && (
                        <div className="rounded-lg border border-white/10 bg-white/5 p-3">
                          <p className="mb-2 text-xs font-medium text-white">{currentToolState.label}</p>
                          {currentToolState.message && (
                            <p className="text-xs text-slate-300">{currentToolState.message}</p>
                          )}
                          {currentToolState.evidenceSummary && (
                            <p className="mt-2 rounded-md border border-blue-500/20 bg-blue-500/10 p-2 text-xs leading-5 text-blue-100">
                              {currentToolState.evidenceSummary}
                            </p>
                          )}
                          {currentToolState.confidence != null && (
                            <p className="mt-2 text-[11px] text-amber-200">
                              בטחון Gemini: {Math.round(currentToolState.confidence * 100)}%
                            </p>
                          )}
                          {currentToolState.sourceLabels && currentToolState.sourceLabels.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1">
                              {currentToolState.sourceLabels.map((label) => (
                                <span
                                  key={label}
                                  className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-300"
                                >
                                  {label}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
