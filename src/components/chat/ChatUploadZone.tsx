"use client";

import React, { useRef, useState, useCallback, useId } from 'react';
import type { UploadProgressMessage } from '@/lib/chat/message-types';

type UploadProgressUpdate = Omit<UploadProgressMessage, 'timestamp' | 'role' | 'type'>;

interface Props {
  onProgressMessage: (update: UploadProgressUpdate) => void;
  onComplete: () => void;
  children: React.ReactNode;
}

function isAllowedFile(f: File): boolean {
  return f.type.startsWith('image/') || f.type === 'application/pdf';
}

async function postUpload(
  input: { file?: File; scanJobId?: string },
  extra: Record<string, string>,
): Promise<Record<string, unknown>> {
  const fd = new FormData();
  if (input.file) fd.append('file', input.file);
  if (input.scanJobId) fd.append('scanJobId', input.scanJobId);
  fd.append('type', 'auto');
  Object.entries(extra).forEach(([k, v]) => {
    if (v !== '') fd.append(k, v);
  });
  const res = await fetch('/api/upload', { method: 'POST', body: fd, credentials: 'same-origin' });
  // Route returns the unified envelope { success, data, error: { code, message } }.
  const envelope = (await res.json()) as {
    data?: Record<string, unknown>;
    error?: { message?: string } | null;
  };
  if (!res.ok) return { status: 'failed', error: envelope.error?.message || 'העלאה נכשלה' };
  return envelope.data ?? {};
}

async function pollScanJob(scanJobId: string): Promise<Record<string, unknown>> {
  for (let i = 0; i < 180; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const res = await fetch(`/api/upload/${scanJobId}`, { credentials: 'same-origin' });
    const envelope = (await res.json()) as {
      data?: Record<string, unknown>;
      error?: { message?: string } | null;
    };
    if (!res.ok) return { scanJobId, status: 'failed', error: envelope.error?.message || 'שגיאה' };
    const data = envelope.data ?? {};
    if (data.status !== 'processing') return data;
  }
  return { scanJobId, status: 'failed', error: 'פג זמן ההמתנה לעיבוד' };
}

export function ChatUploadZone({ onProgressMessage, onComplete, children }: Props) {
  const [dragging, setDragging] = useState(false);
  const dragCounter = useRef(0);
  const baseId = useId();
  const msgIdRef = useRef(0);

  const nextMsgId = useCallback(() => {
    msgIdRef.current += 1;
    return `${baseId}-upload-${msgIdRef.current}`;
  }, [baseId]);

  const processFiles = useCallback(
    async (files: File[]) => {
      const allowed = files.filter(isAllowedFile);
      if (allowed.length === 0) return;

      for (let i = 0; i < allowed.length; i++) {
        const file = allowed[i];
        const msgId = nextMsgId();

        onProgressMessage({
          id: msgId,
          fileName: file.name,
          fileSize: file.size,
          status: 'uploading',
          progressIndex: i + 1,
          progressTotal: allowed.length,
        });

        let data: Record<string, unknown>;
        try {
          data = await postUpload({ file }, {});
        } catch {
          onProgressMessage({ id: msgId, fileName: file.name, fileSize: file.size, status: 'error', errorMsg: 'שגיאת רשת' });
          continue;
        }

        if (data.status === 'processing') {
          onProgressMessage({ id: msgId, fileName: file.name, fileSize: file.size, status: 'processing', scanJobId: String(data.scanJobId || '') });
          try {
            data = await pollScanJob(String(data.scanJobId || ''));
          } catch {
            onProgressMessage({ id: msgId, fileName: file.name, fileSize: file.size, status: 'error', errorMsg: 'שגיאת רשת' });
            continue;
          }
        }

        if (data.status === 'needs_input') {
          onProgressMessage({
            id: msgId,
            fileName: file.name,
            fileSize: file.size,
            status: 'needs_input',
            scanJobId: String(data.scanJobId || ''),
            interruptPayload: {
              missing: (data.missing as { totalAmount: boolean; invoiceNumber: boolean }) || { totalAmount: false, invoiceNumber: false },
              hintInvoiceNumber: (data.hintInvoiceNumber as string | null) ?? undefined,
              classificationHint: data.classificationHint as string | undefined,
            },
          });
          continue;
        }

        if (data.status === 'duplicate') {
          onProgressMessage({
            id: msgId,
            fileName: file.name,
            fileSize: file.size,
            status: 'duplicate',
            scanJobId: String(data.scanJobId || ''),
            aiData: (data.aiData as UploadProgressMessage['aiData']) || {},
          });
          continue;
        }

        if (data.status === 'failed' || data.status === 'rejected') {
          onProgressMessage({ id: msgId, fileName: file.name, fileSize: file.size, status: 'error', errorMsg: String(data.error || 'עיבוד נכשל') });
          continue;
        }

        onProgressMessage({
          id: msgId,
          fileName: file.name,
          fileSize: file.size,
          status: 'success',
          aiData: (data.aiData as UploadProgressMessage['aiData']) || {},
        });
      }

      onComplete();
    },
    [nextMsgId, onProgressMessage, onComplete],
  );

  const handleResolveNeedsInput = useCallback(
    async (
      msgId: string,
      scanJobId: string,
      fileName: string,
      fileSize: number,
      extra: Record<string, string>,
    ) => {
      onProgressMessage({ id: msgId, fileName, fileSize, status: 'processing', scanJobId });
      let data: Record<string, unknown>;
      try {
        data = await postUpload({ scanJobId }, extra);
      } catch {
        onProgressMessage({ id: msgId, fileName, fileSize, status: 'error', errorMsg: 'שגיאת רשת' });
        return;
      }
      if (data.status === 'processing') {
        try { data = await pollScanJob(scanJobId); } catch {
          onProgressMessage({ id: msgId, fileName, fileSize, status: 'error', errorMsg: 'שגיאת רשת' });
          return;
        }
      }
      if (data.status === 'failed' || data.status === 'rejected') {
        onProgressMessage({ id: msgId, fileName, fileSize, status: 'error', errorMsg: String(data.error || 'נכשל') });
        return;
      }
      onProgressMessage({ id: msgId, fileName, fileSize, status: 'success', aiData: (data.aiData as UploadProgressMessage['aiData']) || {} });
      onComplete();
    },
    [onProgressMessage, onComplete],
  );

  const handleForceSave = useCallback(
    async (msgId: string, scanJobId: string, fileName: string, fileSize: number) => {
      await handleResolveNeedsInput(msgId, scanJobId, fileName, fileSize, { forceSave: 'true' });
    },
    [handleResolveNeedsInput],
  );

  const onDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    dragCounter.current += 1;
    setDragging(true);
  }, []);

  const onDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    dragCounter.current -= 1;
    if (dragCounter.current === 0) setDragging(false);
  }, []);

  const onDragOver = useCallback((e: React.DragEvent) => { e.preventDefault(); }, []);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      dragCounter.current = 0;
      setDragging(false);
      const files = Array.from(e.dataTransfer.files);
      void processFiles(files);
    },
    [processFiles],
  );

  return (
    <div
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className="relative flex-1 flex flex-col min-h-0"
    >
      {dragging && (
        <div className="absolute inset-0 z-50 flex items-center justify-center rounded-2xl border-2 border-dashed border-blue-500 bg-blue-500/10 backdrop-blur-sm pointer-events-none">
          <div className="text-center text-blue-300">
            <p className="text-xl font-bold mb-1">שחרר להעלאה</p>
            <p className="text-sm text-blue-400">תמונות ו-PDF מתקבלים</p>
          </div>
        </div>
      )}
      {/* Expose handlers via context so ChatInputBar can trigger upload too */}
      <ChatUploadContext.Provider value={{ processFiles, handleResolveNeedsInput, handleForceSave }}>
        {children}
      </ChatUploadContext.Provider>
    </div>
  );
}

interface ChatUploadContextValue {
  processFiles: (files: File[]) => Promise<void>;
  handleResolveNeedsInput: (msgId: string, scanJobId: string, fileName: string, fileSize: number, extra: Record<string, string>) => Promise<void>;
  handleForceSave: (msgId: string, scanJobId: string, fileName: string, fileSize: number) => Promise<void>;
}

export const ChatUploadContext = React.createContext<ChatUploadContextValue>({
  processFiles: async () => {},
  handleResolveNeedsInput: async () => {},
  handleForceSave: async () => {},
});
