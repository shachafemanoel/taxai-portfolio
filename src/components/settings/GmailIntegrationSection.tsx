"use client";

import React, { useEffect, useState } from 'react';
import { CheckCircle, Loader2, Mail, RefreshCw, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';

interface ConnectionResponse {
  connection?: { is_connected?: boolean; email?: string | null } | null;
  isConnected?: boolean;
  is_connected?: boolean;
  connected?: boolean;
  authError?: boolean;
  auth_error?: boolean;
  email?: string | null;
}

interface ScanSummary {
  processed?: number;
  scanned?: number;
  with_attachments?: number;
  withAttachments?: number;
  already_imported?: number;
  alreadyImported?: number;
}

interface ScanResponse {
  ok?: boolean;
  summary?: ScanSummary;
  already_imported?: number;
  alreadyImported?: number;
  warnings?: string[];
}

function formatDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * One-shot Gmail import for the web app — mirrors the VEGA iOS "Sync All Invoices"
 * flow. Server uses the stored Google refresh token (no client OAuth needed).
 */
export function GmailIntegrationSection() {
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [authError, setAuthError] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [resultMessage, setResultMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const today = new Date();
  const ninetyDaysAgo = new Date(today);
  ninetyDaysAgo.setDate(today.getDate() - 90);

  const [startDate, setStartDate] = useState(formatDate(ninetyDaysAgo));
  const [endDate, setEndDate] = useState(formatDate(today));

  async function checkConnection() {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/gmail/connection', { credentials: 'same-origin' });
      const data: ConnectionResponse = await res.json();
      const isConnected =
        data.connection?.is_connected ?? data.isConnected ?? data.is_connected ?? data.connected ?? false;
      setConnected(Boolean(isConnected));
      setAuthError(Boolean(data.authError ?? data.auth_error));
      setEmail(data.connection?.email ?? data.email ?? null);
    } catch (e) {
      setErrorMessage((e as Error).message);
      setConnected(false);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void checkConnection();
  }, []);

  async function importAll() {
    setImporting(true);
    setErrorMessage(null);
    setResultMessage(null);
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
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
      }
      const data: ScanResponse = await res.json();
      const imported =
        data.summary?.processed ??
        data.summary?.scanned ??
        data.summary?.with_attachments ??
        data.summary?.withAttachments ??
        0;
      const already = data.summary?.already_imported ?? data.summary?.alreadyImported ?? 0;
      setResultMessage(
        `${imported} חשבוניות יובאו${already ? ` · ${already} כבר היו במערכת` : ''}`,
      );
    } catch (e) {
      setErrorMessage((e as Error).message);
    } finally {
      setImporting(false);
    }
  }

  return (
    <section className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-4">
      <h2 className="text-sm font-semibold text-white flex items-center gap-2">
        <Mail className="w-4 h-4 text-amber-400" />
        אינטגרציה — Gmail
      </h2>

      {loading ? (
        <div className="flex items-center gap-2 text-slate-400 py-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span className="text-xs">בודק חיבור…</span>
        </div>
      ) : connected ? (
        <>
          <div className="flex items-center gap-2 text-emerald-400 text-xs">
            <CheckCircle className="w-4 h-4" />
            <span>מחובר{email ? ` · ${email}` : ''}</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-slate-300 text-xs">מתאריך</Label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-white/5 border-white/10 text-white text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-slate-300 text-xs">עד תאריך</Label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="bg-white/5 border-white/10 text-white text-xs"
              />
            </div>
          </div>

          <Button
            className="w-full bg-amber-500 hover:bg-amber-400 text-black gap-2"
            onClick={() => void importAll()}
            disabled={importing}
          >
            {importing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                מייבא…
              </>
            ) : (
              <>
                <RefreshCw className="w-4 h-4" />
                סנכרן את כל החשבוניות מ-Gmail
              </>
            )}
          </Button>

          {resultMessage && (
            <p className="text-xs text-emerald-300 flex items-center gap-1">
              <CheckCircle className="w-3 h-3" />
              {resultMessage}
            </p>
          )}
        </>
      ) : (
        <>
          <p className="text-xs text-slate-400">
            {authError
              ? 'ההרשאה ל-Gmail פגה. יש להתחבר מחדש עם חשבון Google.'
              : 'יש לחבר את חשבון ה-Gmail כדי לייבא חשבוניות אוטומטית.'}
          </p>
          <Button
            asChild
            className="w-full bg-amber-500 hover:bg-amber-400 text-black gap-2"
          >
            <a href="/api/auth/google?callbackUrl=/settings">
              <Mail className="w-4 h-4" />
              חבר את Gmail
            </a>
          </Button>
        </>
      )}

      {errorMessage && (
        <p className="text-xs text-red-400 flex items-start gap-1">
          <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />
          {errorMessage}
        </p>
      )}
    </section>
  );
}
