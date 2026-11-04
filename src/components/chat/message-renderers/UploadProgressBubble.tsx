"use client";

import React, { useContext, useState } from 'react';
import { Bot, Loader2, CheckCircle, AlertCircle, Upload, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { UploadProgressMessage } from '@/lib/chat/message-types';
import { ChatUploadContext } from '../ChatUploadZone';

const STATUS_LABELS: Record<UploadProgressMessage['status'], string> = {
  queued: 'ממתין להעלאה',
  uploading: 'מעלה...',
  processing: 'מעבד עם AI...',
  needs_input: 'דרושים פרטים נוספים',
  duplicate: 'ייתכן כפילות',
  success: 'עובד בהצלחה',
  error: 'שגיאה בעיבוד',
};

export function UploadProgressBubble({ msg }: { msg: UploadProgressMessage }) {
  const { handleResolveNeedsInput, handleForceSave } = useContext(ChatUploadContext);
  const [manualTotal, setManualTotal] = useState('');
  const [manualInvoice, setManualInvoice] = useState(msg.interruptPayload?.hintInvoiceNumber || '');
  const [skipNoInvoice, setSkipNoInvoice] = useState(false);
  const [localError, setLocalError] = useState('');

  const statusIcon = () => {
    switch (msg.status) {
      case 'uploading':
      case 'processing':
        return <Loader2 className="w-4 h-4 animate-spin text-blue-400" />;
      case 'success':
        return <CheckCircle className="w-4 h-4 text-emerald-400" />;
      case 'error':
        return <AlertCircle className="w-4 h-4 text-rose-400" />;
      case 'needs_input':
        return <Upload className="w-4 h-4 text-amber-400" />;
      case 'duplicate':
        return <AlertTriangle className="w-4 h-4 text-amber-400" />;
      default:
        return <Loader2 className="w-4 h-4 animate-spin text-slate-400" />;
    }
  };

  const colorClass = () => {
    if (msg.status === 'success') return 'border-emerald-500/30 bg-emerald-500/5';
    if (msg.status === 'error') return 'border-rose-500/30 bg-rose-500/5';
    if (msg.status === 'needs_input' || msg.status === 'duplicate') return 'border-amber-500/30 bg-amber-500/5';
    return 'border-white/10 bg-white/5';
  };

  const submitNeedsInput = async () => {
    if (!msg.scanJobId || !msg.interruptPayload) return;
    setLocalError('');
    const { missing } = msg.interruptPayload;
    if (missing.totalAmount) {
      const t = manualTotal.trim().replace(/,/g, '.');
      if (!t || Number.isNaN(parseFloat(t)) || parseFloat(t) <= 0) {
        setLocalError('נא להזין סכום חיובי');
        return;
      }
    }
    if (missing.invoiceNumber && !manualInvoice.trim() && !skipNoInvoice) {
      setLocalError('נא להזין מספר חשבונית או לסמן שאין');
      return;
    }
    const extra: Record<string, string> = {};
    if (manualTotal.trim()) extra.manualTotalAmount = manualTotal.trim();
    if (manualInvoice.trim()) extra.manualInvoiceNumber = manualInvoice.trim();
    if (skipNoInvoice) extra.invoiceNumberSkipped = 'true';
    await handleResolveNeedsInput(msg.id, msg.scanJobId, msg.fileName, msg.fileSize, extra);
  };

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
      <div className={`flex-1 max-w-sm rounded-2xl rounded-tl-md border p-3 space-y-2 ${colorClass()}`}>
        <div className="flex items-center gap-2">
          {statusIcon()}
          <div className="flex-1 min-w-0">
            <p className="text-sm text-white font-medium truncate">{msg.fileName}</p>
            <p className="text-xs text-slate-400">{STATUS_LABELS[msg.status]}</p>
          </div>
          {msg.progressTotal && msg.progressTotal > 1 && (
            <span className="shrink-0 text-xs text-slate-500">{msg.progressIndex}/{msg.progressTotal}</span>
          )}
        </div>

        {msg.status === 'success' && msg.aiData && (
          <div className="text-xs text-slate-300 space-y-0.5 border-t border-white/10 pt-2">
            {msg.aiData.senderName && <p>ספק/לקוח: <span className="text-white">{msg.aiData.senderName}</span></p>}
            {msg.aiData.totalAmount != null && (
              <p>סכום: <span className="text-emerald-400 font-medium">₪{msg.aiData.totalAmount.toLocaleString('he-IL')}</span></p>
            )}
            {msg.aiData.category && <p>קטגוריה: {msg.aiData.category}</p>}
            {msg.aiData.isIncome != null && (
              <p>סוג: <span className={msg.aiData.isIncome ? 'text-emerald-400' : 'text-rose-400'}>{msg.aiData.isIncome ? 'הכנסה' : 'הוצאה'}</span></p>
            )}
          </div>
        )}

        {msg.status === 'error' && msg.errorMsg && (
          <p className="text-xs text-rose-300">{msg.errorMsg}</p>
        )}

        {msg.status === 'needs_input' && msg.interruptPayload && msg.scanJobId && (
          <div className="space-y-2 border-t border-white/10 pt-2">
            {msg.interruptPayload.missing.totalAmount && (
              <div className="space-y-1">
                <Label className="text-slate-300 text-xs">סכום כולל מע״מ (₪)</Label>
                <Input
                  className="bg-white/5 border-white/10 text-white h-8 text-xs"
                  value={manualTotal}
                  onChange={(e) => setManualTotal(e.target.value)}
                  placeholder="184.50"
                  inputMode="decimal"
                />
              </div>
            )}
            {msg.interruptPayload.missing.invoiceNumber && (
              <div className="space-y-1">
                <Label className="text-slate-300 text-xs">מספר חשבונית</Label>
                <Input
                  className="bg-white/5 border-white/10 text-white h-8 text-xs"
                  value={manualInvoice}
                  onChange={(e) => setManualInvoice(e.target.value)}
                  placeholder={msg.interruptPayload.hintInvoiceNumber || '12345'}
                  disabled={skipNoInvoice}
                />
                <label className="flex items-center gap-1.5 text-xs text-slate-400 cursor-pointer">
                  <input type="checkbox" checked={skipNoInvoice} onChange={(e) => setSkipNoInvoice(e.target.checked)} className="rounded border-white/20" />
                  אין מספר על המסמך
                </label>
              </div>
            )}
            {localError && <p className="text-xs text-rose-400">{localError}</p>}
            <Button
              size="sm"
              className="w-full h-7 text-xs bg-blue-600 hover:bg-blue-500"
              onClick={() => void submitNeedsInput()}
            >
              שמור והמשך
            </Button>
          </div>
        )}

        {msg.status === 'duplicate' && msg.scanJobId && (
          <div className="space-y-2 border-t border-white/10 pt-2">
            <p className="text-xs text-amber-200">מסמך דומה כבר קיים במערכת.</p>
            <div className="flex gap-2">
              <Button
                size="sm"
                className="flex-1 h-7 text-xs bg-amber-600 hover:bg-amber-500"
                onClick={() => void handleForceSave(msg.id, msg.scanJobId!, msg.fileName, msg.fileSize)}
              >
                שמור בכל זאת
              </Button>
              <Button size="sm" variant="ghost" className="flex-1 h-7 text-xs text-slate-400">
                בטל
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
