"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileText,
  ImageIcon,
  Loader2,
  Mail,
  PencilLine,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';

type Stage =
  | 'processing'
  | 'needs_review'
  | 'ready_to_approve'
  | 'approved'
  | 'failed'
  | 'duplicate';

type WorkspaceDocument = {
  id: string;
  kind: 'invoice' | 'expense' | 'scanJob';
  entityId: string;
  stage: Stage;
  title: string;
  subtitle: string | null;
  status: string | null;
  amount: number | null;
  vat: number | null;
  totalAmount: number | null;
  currency: string;
  documentDate: string | null;
  createdAt: string;
  source: {
    label: string;
    sourceFileUrl: string | null;
    originalFileName: string | null;
    mimeType: string | null;
  };
  vatImpact: {
    direction: 'output' | 'input' | 'unknown';
    vatAmount: number;
    includedInReport: boolean;
    summary: string;
  };
  review: {
    issueCount: number;
    issues: string[];
    currentCounterpartyName: string | null;
    currentInvoiceNumber: string | null;
    currentTaxId: string | null;
    linkedScanJobId: string | null;
  } | null;
  actions: {
    canApprove: boolean;
    canEdit: boolean;
    canRescan: boolean;
    canRetry: boolean;
    canManuallyComplete: boolean;
    canDelete: boolean;
    blockingReasons: string[];
    recoveryActions: string[];
  };
};

type WorkspaceResponse = {
  counts: {
    invoices: number;
    expenses: number;
    scanJobs: number;
    reviewQueue: number;
  };
  importStatus: {
    active: number;
    needsReview: number;
    failed: number;
    total: number;
  };
  activeJobs: Array<{
    id: string;
    status: string;
    originalFileName: string | null;
    errorMessage: string | null;
    createdAt: string;
  }>;
  documents: WorkspaceDocument[];
};

type ConnectionResponse = {
  connection?: { is_connected?: boolean; email?: string | null } | null;
  isConnected?: boolean;
  is_connected?: boolean;
  connected?: boolean;
  authError?: boolean;
  auth_error?: boolean;
  email?: string | null;
};

type FormState = {
  counterpartyName: string;
  invoiceNumber: string;
  taxId: string;
  amount: string;
  vat: string;
  totalAmount: string;
  category: string;
  currency: string;
};

type GeminiRepairState = {
  status: 'idle' | 'running' | 'done' | 'error';
  message: string | null;
  sourceLabels: string[];
  evidenceSummary: string | null;
  confidence: number | null;
  suggestedPatch: Record<string, unknown> | null;
};

type Mode = 'all' | Stage;

const MODE_LABELS: Record<Mode, string> = {
  all: 'הכל',
  processing: 'בתהליך',
  needs_review: 'דורש בדיקה',
  ready_to_approve: 'מוכן לאישור',
  approved: 'מאושר',
  failed: 'נכשל',
  duplicate: 'כפילות',
};

const STAGE_STYLE: Record<Stage, string> = {
  processing: 'border-blue-500/25 bg-blue-500/10 text-blue-200',
  needs_review: 'border-amber-500/25 bg-amber-500/10 text-amber-200',
  ready_to_approve: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200',
  approved: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200',
  failed: 'border-rose-500/25 bg-rose-500/10 text-rose-200',
  duplicate: 'border-orange-500/25 bg-orange-500/10 text-orange-200',
};

function todayInput() {
  return new Date().toISOString().slice(0, 10);
}

function daysAgoInput(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString().slice(0, 10);
}

function unwrapData<T>(payload: unknown): T {
  const record = payload as Record<string, unknown>;
  return (record?.data ?? record) as T;
}

function normalizeWorkspace(payload: any): WorkspaceResponse {
  const counts = payload.counts ?? {};
  const importStatus = payload.importStatus ?? payload.import_status ?? {};
  const activeJobs = payload.activeJobs ?? payload.active_jobs ?? [];
  const documents = payload.documents ?? [];

  return {
    counts: {
      invoices: Number(counts.invoices ?? 0),
      expenses: Number(counts.expenses ?? 0),
      scanJobs: Number(counts.scanJobs ?? counts.scan_jobs ?? 0),
      reviewQueue: Number(counts.reviewQueue ?? counts.review_queue ?? 0),
    },
    importStatus: {
      active: Number(importStatus.active ?? 0),
      needsReview: Number(importStatus.needsReview ?? importStatus.needs_review ?? 0),
      failed: Number(importStatus.failed ?? 0),
      total: Number(importStatus.total ?? 0),
    },
    activeJobs: activeJobs.map((job: any) => ({
      id: String(job.id ?? ''),
      status: String(job.status ?? ''),
      originalFileName: job.originalFileName ?? job.original_file_name ?? null,
      errorMessage: job.errorMessage ?? job.error_message ?? null,
      createdAt: job.createdAt ?? job.created_at ?? new Date().toISOString(),
    })),
    documents: documents.map((doc: any) => ({
      id: String(doc.id ?? ''),
      kind: doc.kind,
      entityId: String(doc.entityId ?? doc.entity_id ?? ''),
      stage: doc.stage,
      title: String(doc.title ?? ''),
      subtitle: doc.subtitle ?? null,
      status: doc.status ?? null,
      amount: doc.amount ?? null,
      vat: doc.vat ?? null,
      totalAmount: doc.totalAmount ?? doc.total_amount ?? null,
      currency: String(doc.currency ?? 'ILS'),
      documentDate: doc.documentDate ?? doc.document_date ?? null,
      createdAt: doc.createdAt ?? doc.created_at ?? new Date().toISOString(),
      source: {
        label: doc.source?.label ?? '',
        sourceFileUrl: doc.source?.sourceFileUrl ?? doc.source?.source_file_url ?? null,
        originalFileName: doc.source?.originalFileName ?? doc.source?.original_file_name ?? null,
        mimeType: doc.source?.mimeType ?? doc.source?.mime_type ?? null,
      },
      vatImpact: {
        direction: doc.vatImpact?.direction ?? doc.vat_impact?.direction ?? 'unknown',
        vatAmount: Number(doc.vatImpact?.vatAmount ?? doc.vat_impact?.vat_amount ?? 0),
        includedInReport: Boolean(doc.vatImpact?.includedInReport ?? doc.vat_impact?.included_in_report ?? false),
        summary: String(doc.vatImpact?.summary ?? doc.vat_impact?.summary ?? ''),
      },
      review: doc.review
        ? {
            issueCount: Number(doc.review.issueCount ?? doc.review.issue_count ?? 0),
            issues: Array.isArray(doc.review.issues) ? doc.review.issues : [],
            currentCounterpartyName: doc.review.currentCounterpartyName ?? doc.review.current_counterparty_name ?? null,
            currentInvoiceNumber: doc.review.currentInvoiceNumber ?? doc.review.current_invoice_number ?? null,
            currentTaxId: doc.review.currentTaxId ?? doc.review.current_tax_id ?? null,
            linkedScanJobId: doc.review.linkedScanJobId ?? doc.review.linked_scan_job_id ?? null,
          }
        : null,
      actions: {
        canApprove: Boolean(doc.actions?.canApprove ?? doc.actions?.can_approve ?? false),
        canEdit: Boolean(doc.actions?.canEdit ?? doc.actions?.can_edit ?? false),
        canRescan: Boolean(doc.actions?.canRescan ?? doc.actions?.can_rescan ?? false),
        canRetry: Boolean(doc.actions?.canRetry ?? doc.actions?.can_retry ?? false),
        canManuallyComplete: Boolean(doc.actions?.canManuallyComplete ?? doc.actions?.can_manually_complete ?? false),
        canDelete: Boolean(doc.actions?.canDelete ?? doc.actions?.can_delete ?? false),
        blockingReasons: Array.isArray(doc.actions?.blockingReasons ?? doc.actions?.blocking_reasons) ? (doc.actions?.blockingReasons ?? doc.actions?.blocking_reasons) : [],
        recoveryActions: Array.isArray(doc.actions?.recoveryActions ?? doc.actions?.recovery_actions) ? (doc.actions?.recoveryActions ?? doc.actions?.recovery_actions) : [],
      },
    })),
  };
}

function formatMoney(value: number | null | undefined, currency = 'ILS') {
  if (value == null || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('he-IL', {
    style: 'currency',
    currency: currency || 'ILS',
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDate(value: string | null | undefined) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('he-IL', { day: '2-digit', month: '2-digit', year: '2-digit' }).format(date);
}

function formFromDocument(document: WorkspaceDocument): FormState {
  return {
    counterpartyName: document.review?.currentCounterpartyName || document.title || '',
    invoiceNumber: document.review?.currentInvoiceNumber || document.subtitle || '',
    taxId: document.review?.currentTaxId || '',
    amount: document.amount != null ? String(document.amount) : '',
    vat: document.vat != null ? String(document.vat) : '',
    totalAmount: document.totalAmount != null ? String(document.totalAmount) : '',
    category: '',
    currency: document.currency || 'ILS',
  };
}

function stageGeminiPatch(form: FormState, patch: Record<string, unknown>): FormState {
  const next = { ...form };
  const stringField = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
  const numberField = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? String(value) : '');

  const counterpartyName = stringField(patch.counterpartyName ?? patch.merchantName);
  if (counterpartyName) next.counterpartyName = counterpartyName;

  const invoiceNumber = stringField(patch.invoiceNumber);
  if (invoiceNumber) next.invoiceNumber = invoiceNumber;

  const taxId = stringField(patch.taxId);
  if (taxId) next.taxId = taxId;

  const amount = numberField(patch.amount);
  if (amount) next.amount = amount;

  const vat = numberField(patch.vat);
  if (vat) next.vat = vat;

  const totalAmount = numberField(patch.totalAmount);
  if (totalAmount) next.totalAmount = totalAmount;

  const category = stringField(patch.category);
  if (category) next.category = category;

  const currency = stringField(patch.currency);
  if (currency) next.currency = currency;

  return next;
}

function stageProgress(stage: Stage) {
  if (stage === 'processing') return 42;
  if (stage === 'needs_review' || stage === 'duplicate') return 72;
  if (stage === 'failed') return 100;
  return 100;
}

export function DocumentCoworkerWorkspace({
  sessionId,
  compact = false,
  onRefresh,
}: {
  sessionId?: string;
  compact?: boolean;
  onRefresh?: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [resolvedSessionId, setResolvedSessionId] = useState(sessionId ?? '');
  const [workspace, setWorkspace] = useState<WorkspaceResponse | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [gmailConnected, setGmailConnected] = useState(false);
  const [gmailEmail, setGmailEmail] = useState<string | null>(null);
  const [gmailAuthError, setGmailAuthError] = useState(false);
  const [gmailImporting, setGmailImporting] = useState(false);
  const [startDate, setStartDate] = useState(daysAgoInput(90));
  const [endDate, setEndDate] = useState(todayInput());
  const [lastImportSummary, setLastImportSummary] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [geminiRepair, setGeminiRepair] = useState<GeminiRepairState>({
    status: 'idle',
    message: null,
    sourceLabels: [],
    evidenceSummary: null,
    confidence: null,
    suggestedPatch: null,
  });

  const loadCurrentSession = useCallback(async () => {
    if (sessionId) return sessionId;
    const res = await fetch('/api/sessions/current', { credentials: 'same-origin' });
    if (!res.ok) throw new Error(`sessions/current HTTP ${res.status}`);
    const json = unwrapData<{ session?: { id: string } | null; id?: string }>(await res.json());
    const id = json.session?.id ?? json.id;
    if (!id) throw new Error('לא נמצאה תקופת מס פתוחה');
    return id;
  }, [sessionId]);

  const loadWorkspace = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const id = resolvedSessionId || await loadCurrentSession();
      setResolvedSessionId(id);
      const res = await fetch(`/api/sessions/${id}/document-workspace`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(`workspace HTTP ${res.status}`);
      const data = normalizeWorkspace(unwrapData(await res.json()));
      setWorkspace(data);
      setSelectedId((current) => {
        if (current && data.documents.some((doc) => doc.id === current)) return current;
        return data.documents[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בטעינת סביבת העבודה');
    } finally {
      setLoading(false);
    }
  }, [loadCurrentSession, resolvedSessionId]);

  const checkGmail = useCallback(async () => {
    try {
      const res = await fetch('/api/gmail/connection', { credentials: 'same-origin' });
      if (!res.ok) return;
      const data = (await res.json()) as ConnectionResponse;
      const connected = data.connection?.is_connected ?? data.isConnected ?? data.is_connected ?? data.connected ?? false;
      setGmailConnected(Boolean(connected));
      setGmailEmail(data.connection?.email ?? data.email ?? null);
      setGmailAuthError(Boolean(data.authError ?? data.auth_error));
    } catch {
      setGmailConnected(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
    void checkGmail();
  }, [loadWorkspace, checkGmail]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('google') === 'connected') {
      void checkGmail();
      // Remove 'google' parameter from the URL to clean it
      params.delete('google');
      const newSearch = params.toString();
      const newPath = window.location.pathname + (newSearch ? `?${newSearch}` : '');
      window.history.replaceState(null, '', newPath);
    }
  }, [checkGmail]);

  useEffect(() => {
    if (!workspace?.activeJobs.length) return;
    const id = window.setInterval(() => void loadWorkspace(), 4000);
    return () => window.clearInterval(id);
  }, [workspace?.activeJobs.length, loadWorkspace]);

  const filteredDocs = useMemo(() => {
    const docs = workspace?.documents ?? [];
    if (mode === 'all') return docs;
    return docs.filter((doc) => doc.stage === mode);
  }, [workspace, mode]);

  const selected = useMemo(
    () => workspace?.documents.find((doc) => doc.id === selectedId) ?? filteredDocs[0] ?? null,
    [workspace, selectedId, filteredDocs],
  );

  useEffect(() => {
    setForm(selected ? formFromDocument(selected) : null);
    setGeminiRepair({
      status: 'idle',
      message: null,
      sourceLabels: [],
      evidenceSummary: null,
      confidence: null,
      suggestedPatch: null,
    });
  }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function runGmailImport() {
    if (!resolvedSessionId && !sessionId) {
      await loadWorkspace();
    }
    setGmailImporting(true);
    setActionError(null);
    setLastImportSummary(null);
    try {
      const res = await fetch('/api/gmail/scan', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          start_date: startDate,
          end_date: endDate,
          import_now: true,
        }),
      });
      const data = (await res.json()) as Record<string, any>;
      if (!res.ok) throw new Error(String(data.error || `HTTP ${res.status}`));
      const summary = data.data?.summary ?? data.summary ?? {};
      const queued = (data.data?.scanJobIds ?? data.scanJobIds ?? []).length;
      const processed = Number(summary.processed ?? summary.scanned ?? queued ?? 0);
      const already = Number(summary.alreadyImported ?? summary.already_imported ?? 0);
      setLastImportSummary(`${queued || processed} מסמכים נכנסו לעיבוד${already ? ` · ${already} כבר היו במערכת` : ''}`);
      await loadWorkspace();
      onRefresh?.();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'ייבוא Gmail נכשל');
    } finally {
      setGmailImporting(false);
    }
  }

  async function uploadFiles(files: FileList | File[]) {
    const list = Array.from(files).filter((file) => file.type.startsWith('image/') || file.type === 'application/pdf');
    if (!list.length) return;
    const id = resolvedSessionId || await loadCurrentSession();
    setResolvedSessionId(id);
    setUploading(true);
    setActionError(null);
    try {
      for (const file of list) {
        const body = new FormData();
        body.set('file', file);
        body.set('type', 'auto');
        body.set('taxSessionId', id);
        const res = await fetch('/api/upload', { method: 'POST', body, credentials: 'same-origin' });
        if (!res.ok) {
          const envelope = await res.json().catch(() => ({}));
          throw new Error(envelope.error?.message || `${file.name}: HTTP ${res.status}`);
        }
      }
      await loadWorkspace();
      onRefresh?.();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'העלאת מסמכים נכשלה');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function runReviewAction(document: WorkspaceDocument, action: string, extra?: Record<string, unknown>) {
    setActing(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/review-queue/${encodeURIComponent(document.id)}/action`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...extra }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(String(data.error || `HTTP ${res.status}`));
      }
      await loadWorkspace();
      onRefresh?.();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'הפעולה נכשלה');
    } finally {
      setActing(false);
    }
  }

  function saveSelected() {
    if (!selected || !form) return;
    const payload = {
      counterpartyName: form.counterpartyName.trim() || null,
      invoiceNumber: form.invoiceNumber.trim() || null,
      taxId: form.taxId.trim() || null,
      amount: form.amount.trim() ? Number(form.amount.replace(/,/g, '.')) : null,
      vat: form.vat.trim() ? Number(form.vat.replace(/,/g, '.')) : null,
      totalAmount: form.totalAmount.trim() ? Number(form.totalAmount.replace(/,/g, '.')) : null,
      currency: form.currency.trim() || 'ILS',
      category: form.category.trim() || null,
    };
    void runReviewAction(selected, 'update_fields', payload);
  }

  async function runGeminiRepair() {
    if (!selected || !form) return;
    setActing(true);
    setActionError(null);
    setGeminiRepair({
      status: 'running',
      message: selected.kind === 'scanJob' ? 'מריץ סריקת Gemini מלאה מהקובץ המקורי...' : 'Gemini מנתח OCR, Gmail וקובץ מקור...',
      sourceLabels: [],
      evidenceSummary: null,
      confidence: null,
      suggestedPatch: null,
    });

    try {
      if (selected.kind === 'scanJob') {
        const res = await fetch(`/api/review-queue/${encodeURIComponent(selected.id)}/rescan?mode=agent`, {
          method: 'POST',
          credentials: 'same-origin',
        });
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!res.ok) throw new Error(String(data.error || `HTTP ${res.status}`));
        setGeminiRepair({
          status: 'done',
          message: 'סריקת Gemini הופעלה. הרשימה תתעדכן כשהעיבוד יסתיים.',
          sourceLabels: ['Original file'],
          evidenceSummary: null,
          confidence: null,
          suggestedPatch: null,
        });
        await loadWorkspace();
        return;
      }

      const res = await fetch(`/api/review-queue/${encodeURIComponent(selected.id)}/ai-fix`, {
        method: 'POST',
        credentials: 'same-origin',
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, any>;
      if (!res.ok || !data.success) throw new Error(String(data.error || `HTTP ${res.status}`));

      const patch = (data.result || {}) as Record<string, unknown>;
      setForm(stageGeminiPatch(form, patch));
      setGeminiRepair({
        status: 'done',
        message: Object.keys(patch).length ? 'Gemini הציע תיקונים והכניס אותם לטופס לאישור.' : 'Gemini לא מצא תיקון בטוח לשדות החסרים.',
        sourceLabels: Array.isArray(data.meta?.sourceLabels) ? data.meta.sourceLabels : [],
        evidenceSummary: typeof patch.evidenceSummary === 'string' ? patch.evidenceSummary : null,
        confidence: typeof patch.confidence === 'number' ? patch.confidence : null,
        suggestedPatch: patch,
      });
    } catch (err) {
      setGeminiRepair({
        status: 'error',
        message: err instanceof Error ? err.message : 'תיקון Gemini נכשל',
        sourceLabels: [],
        evidenceSummary: null,
        confidence: null,
        suggestedPatch: null,
      });
    } finally {
      setActing(false);
    }
  }

  async function runLegacyRescan() {
    if (!selected) return;
    setActing(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/review-queue/${encodeURIComponent(selected.id)}/rescan`, {
        method: 'POST',
        credentials: 'same-origin',
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, any>;
      if (!res.ok) throw new Error(String(data.error || `HTTP ${res.status}`));
      if (data.mode === 'record_repair' && form) {
        setForm(stageGeminiPatch(form, data.suggestedPatch || {}));
        setGeminiRepair({
          status: 'done',
          message: data.validation?.summary || 'סריקה מחדש החזירה תיקונים לטופס.',
          sourceLabels: Array.isArray(data.meta?.sourceLabels) ? data.meta.sourceLabels : [],
          evidenceSummary: data.meta?.evidenceSummary ?? null,
          confidence: null,
          suggestedPatch: data.suggestedPatch || {},
        });
      }
      await loadWorkspace();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'סריקה מחדש נכשלה');
    } finally {
      setActing(false);
    }
  }

  const modeCounts = useMemo(() => {
    const docs = workspace?.documents ?? [];
    return {
      all: docs.length,
      processing: docs.filter((doc) => doc.stage === 'processing').length,
      needs_review: docs.filter((doc) => doc.stage === 'needs_review').length,
      ready_to_approve: docs.filter((doc) => doc.stage === 'ready_to_approve').length,
      approved: docs.filter((doc) => doc.stage === 'approved').length,
      failed: docs.filter((doc) => doc.stage === 'failed').length,
      duplicate: docs.filter((doc) => doc.stage === 'duplicate').length,
    } satisfies Record<Mode, number>;
  }, [workspace]);

  if (loading && !workspace) {
    return (
      <div dir="rtl" className="flex min-h-[360px] items-center justify-center text-slate-400">
        <Loader2 className="ml-2 h-5 w-5 animate-spin" />
        טוען סביבת עבודה...
      </div>
    );
  }

  if (error && !workspace) {
    return (
      <div dir="rtl" className="p-4">
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>שגיאה</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div dir="rtl" className={cn('min-h-0 text-foreground', compact ? 'p-3' : 'container mx-auto p-4 md:p-6')}>
      <div className={cn('grid gap-4', compact ? 'grid-cols-1' : 'xl:grid-cols-[360px_minmax(0,1fr)]')}>
        <section className="space-y-4">
          <div className="rounded-lg border border-white/10 bg-[#0b1220] p-4">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  VAT AI coworker
                </div>
                <h1 className="mt-1 text-xl font-bold text-white">קליטת מסמכים</h1>
                <p className="mt-1 text-xs leading-5 text-slate-400">
                  ייבוא, העלאה, בדיקת AI ואישור למע״מ במקום אחד.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void loadWorkspace()}
                className="border-white/10 text-slate-300"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </div>

            <div className="grid grid-cols-4 gap-2 text-center">
              <Metric label="מסמכים" value={workspace?.documents.length ?? 0} />
              <Metric label="בתהליך" value={workspace?.activeJobs.length ?? 0} />
              <Metric label="בדיקה" value={workspace?.counts.reviewQueue ?? 0} />
              <Metric label="נכשל" value={workspace?.importStatus.failed ?? 0} />
            </div>
          </div>

          <div className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
            <div className="mb-3 flex items-center gap-2">
              <Mail className="h-4 w-4 text-amber-300" />
              <h2 className="text-sm font-semibold text-white">ייבוא Gmail</h2>
            </div>

            {gmailConnected ? (
              <div className="space-y-3">
                <p className="text-xs text-emerald-300">
                  מחובר{gmailEmail ? ` · ${gmailEmail}` : ''}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <DateInput label="מתאריך" value={startDate} onChange={setStartDate} />
                  <DateInput label="עד תאריך" value={endDate} onChange={setEndDate} />
                </div>
                <Button
                  onClick={() => void runGmailImport()}
                  disabled={gmailImporting}
                  className="w-full gap-2 bg-amber-500 text-black hover:bg-amber-400"
                >
                  {gmailImporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                  סנכרן חשבוניות מ-Gmail
                </Button>
                {lastImportSummary && <p className="text-xs text-emerald-300">{lastImportSummary}</p>}
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs leading-5 text-slate-400">
                  {gmailAuthError ? 'הרשאת Gmail פגה. התחבר מחדש כדי לייבא מסמכים.' : 'חבר Gmail כדי לייבא חשבוניות וקבלות אוטומטית.'}
                </p>
                <Button asChild className="w-full gap-2 bg-amber-500 text-black hover:bg-amber-400">
                  <a href={`/api/auth/google?callbackUrl=${encodeURIComponent(resolvedSessionId ? `/session/${resolvedSessionId}/import` : '/dashboard')}`}>
                    <Mail className="h-4 w-4" />
                    חבר Gmail
                  </a>
                </Button>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
            <div className="mb-3 flex items-center gap-2">
              <UploadCloud className="h-4 w-4 text-blue-300" />
              <h2 className="text-sm font-semibold text-white">העלאת קבצים</h2>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,application/pdf"
              className="hidden"
              onChange={(event) => event.target.files && void uploadFiles(event.target.files)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="flex w-full flex-col items-center justify-center rounded-lg border border-dashed border-white/15 bg-white/[0.03] p-6 text-center transition-colors hover:border-blue-400/50 hover:bg-blue-500/5 disabled:opacity-60"
            >
              {uploading ? (
                <Loader2 className="mb-2 h-6 w-6 animate-spin text-blue-300" />
              ) : (
                <UploadCloud className="mb-2 h-6 w-6 text-blue-300" />
              )}
              <span className="text-sm font-semibold text-white">{uploading ? 'מעלה ומכניס לעיבוד...' : 'בחר PDF או תמונה'}</span>
              <span className="mt-1 text-xs text-slate-400">המסמך ייכנס לעיבוד AI ויופיע ברשימה.</span>
            </button>
          </div>

          {actionError && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{actionError}</AlertDescription>
            </Alert>
          )}
        </section>

        <section className="grid min-h-[640px] gap-4 lg:grid-cols-[minmax(280px,420px)_minmax(0,1fr)]">
          <div className="flex min-h-0 flex-col rounded-lg border border-white/10 bg-[#0b1220]">
            <div className="border-b border-white/10 p-3">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">מסמכים בתהליך העבודה</h2>
                <Badge className="border border-white/10 bg-white/5 text-slate-300">{filteredDocs.length}</Badge>
              </div>
              <div className="flex gap-1 overflow-x-auto pb-1">
                {(Object.keys(MODE_LABELS) as Mode[]).map((key) => (
                  <button
                    key={key}
                    onClick={() => setMode(key)}
                    className={cn(
                      'shrink-0 rounded-md px-2.5 py-1.5 text-xs transition-colors',
                      mode === key ? 'bg-blue-600 text-white' : 'bg-white/5 text-slate-300 hover:text-white',
                    )}
                  >
                    {MODE_LABELS[key]} {modeCounts[key] ? `(${modeCounts[key]})` : ''}
                  </button>
                ))}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {filteredDocs.length === 0 ? (
                <div className="flex h-48 flex-col items-center justify-center gap-2 text-center text-slate-400">
                  <FileText className="h-8 w-8 opacity-60" />
                  <p className="text-sm">אין מסמכים במצב הזה</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredDocs.map((doc) => (
                    <button
                      key={doc.id}
                      onClick={() => setSelectedId(doc.id)}
                      className={cn(
                        'w-full rounded-lg border p-3 text-right transition-colors',
                        selected?.id === doc.id ? 'border-blue-500/45 bg-blue-500/10' : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]',
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="mb-1 flex flex-wrap items-center gap-1.5">
                            <Badge className={cn('border text-[10px]', STAGE_STYLE[doc.stage])}>{MODE_LABELS[doc.stage]}</Badge>
                            <Badge className="border border-white/10 bg-white/5 text-[10px] text-slate-300">
                              {doc.kind === 'invoice' ? 'הכנסה' : doc.kind === 'expense' ? 'הוצאה' : 'סריקה'}
                            </Badge>
                          </div>
                          <p className="truncate text-sm font-semibold text-white">{doc.title}</p>
                          <p className="truncate text-xs text-slate-400">{doc.subtitle || doc.source.originalFileName || doc.source.label}</p>
                        </div>
                        <div className="shrink-0 text-left">
                          <p className="text-sm font-semibold text-white">{formatMoney(doc.totalAmount ?? doc.amount, doc.currency)}</p>
                          <p className="text-[10px] text-slate-500">{formatDate(doc.documentDate ?? doc.createdAt)}</p>
                        </div>
                      </div>
                      <Progress className="mt-3 h-1.5 bg-white/10" value={stageProgress(doc.stage)} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="min-h-0 rounded-lg border border-white/10 bg-[#0b1220]">
            {selected && form ? (
              <div className="flex h-full min-h-0 flex-col">
                <div className="border-b border-white/10 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <Badge className={cn('border', STAGE_STYLE[selected.stage])}>{MODE_LABELS[selected.stage]}</Badge>
                        <span className="text-xs text-slate-400">{selected.source.label}</span>
                      </div>
                      <h2 className="text-xl font-bold text-white">{selected.title}</h2>
                      <p className="mt-1 text-sm text-slate-400">{selected.subtitle || 'מסמך ללא מספר חשבונית'}</p>
                    </div>
                    <div className="text-left">
                      <p className="text-2xl font-bold text-white">{formatMoney(selected.totalAmount ?? selected.amount, selected.currency)}</p>
                      <p className="text-xs text-slate-400">{formatDate(selected.documentDate ?? selected.createdAt)}</p>
                    </div>
                  </div>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto p-4">
                  <div className="grid gap-4 xl:grid-cols-[minmax(340px,0.95fr)_minmax(360px,1fr)_300px]">
                    <DocumentPreview document={selected} />

                    <div className="space-y-4">
                      <div className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
                        <div className="mb-3 flex items-center gap-2">
                          <PencilLine className="h-4 w-4 text-blue-300" />
                          <h3 className="text-sm font-semibold text-white">עריכה ותיקון</h3>
                        </div>
                        <div className="grid gap-3 md:grid-cols-2">
                          <Field label="צד נגדי" value={form.counterpartyName} onChange={(value) => setForm({ ...form, counterpartyName: value })} />
                          <Field label="מספר חשבונית" value={form.invoiceNumber} onChange={(value) => setForm({ ...form, invoiceNumber: value })} />
                          <Field label="מספר עוסק" value={form.taxId} onChange={(value) => setForm({ ...form, taxId: value })} />
                          <Field label="לפני מע״מ" value={form.amount} onChange={(value) => setForm({ ...form, amount: value })} inputMode="decimal" />
                          <Field label="מע״מ" value={form.vat} onChange={(value) => setForm({ ...form, vat: value })} inputMode="decimal" />
                          <Field label="סה״כ" value={form.totalAmount} onChange={(value) => setForm({ ...form, totalAmount: value })} inputMode="decimal" />
                          <Field label="קטגוריה" value={form.category} onChange={(value) => setForm({ ...form, category: value })} />
                          <Field label="מטבע" value={form.currency} onChange={(value) => setForm({ ...form, currency: value })} />
                        </div>
                      </div>

                      <div className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
                        <div className="mb-3 flex items-center gap-2">
                          <Sparkles className="h-4 w-4 text-amber-300" />
                          <h3 className="text-sm font-semibold text-white">Gemini Repair</h3>
                        </div>
                        <GeminiRepairPanel state={geminiRepair} document={selected} />
                        {selected.review?.issues.length ? (
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {selected.review.issues.map((issue) => (
                              <span key={issue} className="rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-200">
                                {issue}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="mt-3 text-xs text-emerald-300">לא זוהו חריגות קריטיות במסמך הזה.</p>
                        )}
                      </div>
                    </div>

                    <aside className="space-y-3">
                      <div className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
                        <h3 className="mb-3 text-sm font-semibold text-white">הפעולה הבאה</h3>
                        <div className="space-y-2">
                          {selected.stage === 'processing' ? (
                            <div className="flex items-center gap-2 text-sm text-blue-200">
                              <Loader2 className="h-4 w-4 animate-spin" />
                              מעבד במסלול AI...
                            </div>
                          ) : selected.stage === 'failed' ? (
                            <div className="rounded-md border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200 leading-5">
                              <p className="font-semibold mb-1">הסריקה נכשלה, אך ניתן לשחזר מסמך זה.</p>
                              <p>ניתן לנסות שוב או להשלים את הפרטים ידנית. אישור סופי יתאפשר רק לאחר שכל השדות הנדרשים תקינים.</p>
                            </div>
                          ) : (
                            <>
                              {selected.actions.canApprove ? (
                                <>
                                  <Button
                                    className="w-full gap-2 bg-emerald-600 hover:bg-emerald-500"
                                    disabled={acting}
                                    onClick={saveSelected}
                                  >
                                    {acting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                                    שמור ואשר
                                  </Button>
                                  <Button
                                    variant="outline"
                                    className="w-full gap-2 border-white/10 text-slate-300"
                                    disabled={acting}
                                    onClick={() => void runReviewAction(selected, 'approve')}
                                  >
                                    <CheckCircle2 className="h-4 w-4" />
                                    אשר ללא שינוי
                                  </Button>
                                </>
                              ) : selected.stage !== 'approved' && selected.actions.blockingReasons.length > 0 ? (
                                <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 space-y-1">
                                  <p className="font-semibold">האישור מחכה לתיקון:</p>
                                  {selected.actions.blockingReasons.map((r) => (
                                    <p key={r} className="opacity-90">• {r}</p>
                                  ))}
                                </div>
                              ) : null}
                            </>
                          )}
                          <Button
                            className="w-full gap-2 bg-amber-500 text-black hover:bg-amber-400"
                            disabled={acting || (selected.kind === 'scanJob' && !selected.actions.canRescan)}
                            onClick={() => void runGeminiRepair()}
                          >
                            {acting && geminiRepair.status === 'running' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                            תקן עם Gemini
                          </Button>
                          <Button
                            variant="outline"
                            className="w-full gap-2 border-white/10 text-slate-300"
                            disabled={acting || !selected.actions.canRescan}
                            onClick={() => void runLegacyRescan()}
                          >
                            <RotateCcw className="h-4 w-4" />
                            סריקה מחדש
                          </Button>
                          <Button
                            variant="outline"
                            className="w-full gap-2 border-rose-500/20 text-rose-300"
                            disabled={acting}
                            onClick={() => void runReviewAction(selected, 'delete')}
                          >
                            <Trash2 className="h-4 w-4" />
                            העבר לאשפה
                          </Button>
                        </div>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
                        <h3 className="mb-3 text-sm font-semibold text-white">מע״מ ומקור</h3>
                        <div className="space-y-2">
                          <Insight label="השפעת מע״מ" value={selected.vatImpact.summary} />
                          <Insight label="מקור" value={selected.source.originalFileName || selected.source.label} />
                          <Insight label="מצב" value={MODE_LABELS[selected.stage]} />
                        </div>
                      </div>
                    </aside>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex h-full min-h-[420px] flex-col items-center justify-center gap-3 p-8 text-center text-slate-400">
                <FileText className="h-10 w-10 opacity-60" />
                <p className="text-sm">ייבא או העלה מסמך כדי להתחיל לעבוד.</p>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function DocumentPreview({ document }: { document: WorkspaceDocument }) {
  const url = document.source.sourceFileUrl;
  const mimeType = document.source.mimeType || '';
  const fileName = document.source.originalFileName || document.title;
  const isPdf = mimeType.includes('pdf') || /\.pdf($|\?)/i.test(url || fileName);
  const isImage = mimeType.startsWith('image/') || /\.(png|jpe?g|webp|gif|heic)($|\?)/i.test(url || fileName);

  return (
    <div className="flex min-h-[520px] flex-col rounded-lg border border-white/10 bg-black/25">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 p-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            {isImage ? <ImageIcon className="h-4 w-4 text-blue-300" /> : <FileText className="h-4 w-4 text-blue-300" />}
            תצוגת מסמך
          </div>
          <p className="mt-1 truncate text-xs text-slate-400">{fileName}</p>
        </div>
        {url && (
          <Button asChild variant="outline" size="sm" className="shrink-0 border-white/10 text-slate-300">
            <a href={url} target="_blank" rel="noopener noreferrer" aria-label="פתח קובץ מקור">
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </Button>
        )}
      </div>

      <div className="min-h-0 flex-1 p-3">
        {!url ? (
          <div className="flex h-full min-h-[440px] flex-col items-center justify-center gap-2 rounded-md border border-dashed border-white/10 bg-white/[0.02] text-center text-slate-400">
            <FileText className="h-8 w-8 opacity-60" />
            <p className="text-sm">אין קובץ מקור זמין לתצוגה.</p>
          </div>
        ) : isPdf ? (
          <iframe
            title={`preview-${document.id}`}
            src={url}
            className="h-full min-h-[480px] w-full rounded-md border border-white/10 bg-white"
          />
        ) : isImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt={fileName}
            className="max-h-[680px] min-h-[440px] w-full rounded-md border border-white/10 bg-white object-contain"
          />
        ) : (
          <div className="flex h-full min-h-[440px] flex-col items-center justify-center gap-3 rounded-md border border-white/10 bg-white/[0.02] text-center text-slate-400">
            <FileText className="h-8 w-8 opacity-60" />
            <p className="text-sm">סוג הקובץ אינו נתמך בתצוגה מקדימה.</p>
            <Button asChild variant="outline" className="border-white/10 text-slate-300">
              <a href={url} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="h-4 w-4" />
                פתח קובץ
              </a>
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function GeminiRepairPanel({
  state,
  document,
}: {
  state: GeminiRepairState;
  document: WorkspaceDocument;
}) {
  const patchEntries = Object.entries(state.suggestedPatch || {}).filter(
    ([key, value]) =>
      !['confidence', 'evidenceSummary', 'sourceLabels'].includes(key) &&
      value != null &&
      String(value).trim() !== '',
  );

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Insight label="מצב תיקון" value={state.status === 'idle' ? 'מוכן לניתוח Gemini' : state.message || '—'} />
        <Insight label="בטחון" value={state.confidence != null ? `${Math.round(state.confidence * 100)}%` : '—'} />
        <Insight label="מסמך" value={document.kind === 'scanJob' ? 'סריקה מלאה' : 'תיקון רשומה'} />
      </div>

      {state.evidenceSummary && (
        <p className="rounded-md border border-blue-500/20 bg-blue-500/10 p-3 text-xs leading-5 text-blue-100">
          {state.evidenceSummary}
        </p>
      )}

      {state.sourceLabels.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {state.sourceLabels.map((label) => (
            <span key={label} className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-slate-300">
              {label}
            </span>
          ))}
        </div>
      )}

      {patchEntries.length > 0 && (
        <div className="rounded-md border border-emerald-500/20 bg-emerald-500/10 p-3">
          <p className="mb-2 text-xs font-semibold text-emerald-200">שדות ש-Gemini הכניס לטופס</p>
          <div className="grid gap-1.5 text-xs text-emerald-50 sm:grid-cols-2">
            {patchEntries.map(([key, value]) => (
              <div key={key} className="flex items-center justify-between gap-2 rounded bg-black/20 px-2 py-1">
                <span className="text-emerald-200">{key}</span>
                <span className="truncate text-left">{String(value)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {state.status === 'error' && state.message && (
        <p className="rounded-md border border-rose-500/25 bg-rose-500/10 p-3 text-xs text-rose-200">
          {state.message}
        </p>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-white/10 bg-white/[0.03] p-2">
      <p className="text-lg font-bold text-white">{value}</p>
      <p className="text-[10px] text-slate-400">{label}</p>
    </div>
  );
}

function DateInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs text-slate-300">{label}</Label>
      <Input
        type="date"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 border-white/10 bg-white/5 text-xs text-white"
      />
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  inputMode?: 'decimal';
}) {
  return (
    <div className="space-y-1">
      <Label className="text-xs text-slate-400">{label}</Label>
      <Input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        inputMode={inputMode}
        className="h-9 border-white/10 bg-white/5 text-sm text-white"
      />
    </div>
  );
}

function Insight({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-white/10 bg-black/20 p-3">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className="mt-1 text-sm text-white">{value || '—'}</p>
    </div>
  );
}
