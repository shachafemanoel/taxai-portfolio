"use client";

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { CheckCircle2, FileText, Loader2, AlertCircle, RefreshCw, Server, BrainCircuit, ScanSearch, UploadCloud, Clock, Timer } from 'lucide-react';

interface Props {
  sessionId: string;
}

interface FeedItem {
  id: string;
  fileName: string;
  status: string;
  error?: string | null;
  startedAt: string;
  completedAt?: string | null;
}

const STATUS_STAGES = [
  { id: 'queued', label: 'ממתין בתור', icon: Server },
  { id: 'upload_received', label: 'התקבל בשרת', icon: UploadCloud },
  { id: 'ocr_running', label: 'סורק וקורא מסמך', icon: ScanSearch },
  { id: 'classifying', label: 'מפענח עם AI', icon: BrainCircuit },
  { id: 'saving', label: 'שומר במערכת', icon: Loader2 },
  { id: 'needs_review', label: 'ממתין לבדיקה', icon: AlertCircle },
  { id: 'completed', label: 'הושלם בהצלחה', icon: CheckCircle2 },
  { id: 'failed', label: 'שגיאה', icon: AlertCircle },
];

export function DocumentProcessingFeed({ sessionId }: Props) {
  const router = useRouter();
  const [items, setItems] = useState<FeedItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const pollingRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollCountRef = useRef(0);
  const isRedirectingRef = useRef(false);
  const loggedItemsRef = useRef<Set<string>>(new Set());
  const startTimeRef = useRef<number>(Date.now());

  const fetchFeed = useCallback(async () => {
    try {
      const res = await fetch(`/api/sessions/${sessionId}/agent-runs`);
      if (!res.ok) throw new Error('Failed to fetch');
      const json = await res.json();
      const newItems = json.data?.agentRuns || [];
      setItems(newItems);
      
      const hasActive = newItems.some((item: FeedItem) => 
        !['completed', 'needs_review', 'failed'].includes(item.status)
      );


      if (!hasActive && newItems.length > 0 && !isRedirectingRef.current) {
        // If everything is finished, redirect based on the worst status
        const hasFailed = newItems.some((i: FeedItem) => i.status === 'failed');
        const hasNeedsReview = newItems.some((i: FeedItem) => i.status === 'needs_review');
        
        if (!hasFailed) {
          isRedirectingRef.current = true;
          if (hasNeedsReview) {
            router.push(`/session/${sessionId}/review`);
          } else {
            router.push(`/session/${sessionId}/documents`);
          }
        }
      }

      return hasActive;
    } catch (err) {
      console.error(err);
      setError('שגיאת תקשורת בבדיקת הסטטוס');
      return true; // Keep polling on network error just in case
    }
  }, [sessionId, router]);

  useEffect(() => {
    // Start elapsed timer
    timerRef.current = setInterval(() => {
      setElapsed((prev) => prev + 1);
    }, 1000);

    const startPolling = async () => {
      const hasActive = await fetchFeed();
      if (!hasActive) {
        if (timerRef.current) clearInterval(timerRef.current);
        return;
      }

      pollCountRef.current += 1;
      // 2 seconds for first 20 seconds (10 polls), then 5 seconds
      const intervalMs = pollCountRef.current <= 10 ? 2000 : 5000;
      
      pollingRef.current = setTimeout(startPolling, intervalMs);
    };

    startPolling();

    return () => {
      if (pollingRef.current) clearTimeout(pollingRef.current);
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [sessionId, router, fetchFeed]);

  const activeItem = items[0]; // Currently prioritizing the most recent item for the visual timeline

  if (error && items.length === 0) {
    return (
      <Card className="bg-[#0b1220] border-white/10">
        <CardContent className="p-6 flex flex-col items-center justify-center space-y-4">
          <AlertCircle className="w-12 h-12 text-rose-400" />
          <p className="text-white text-center">{error}</p>
          <Button onClick={() => window.location.reload()} variant="outline">
            נסה שוב
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (items.length === 0) {
    return (
      <Card className="bg-[#0b1220] border-white/10">
        <CardContent className="p-12 flex flex-col items-center justify-center space-y-4 text-center">
          <Loader2 className="w-8 h-8 text-blue-400 animate-spin" />
          <div className="space-y-1">
            <p className="text-white font-medium">מחפש מסמכים בסריקה...</p>
            <p className="text-slate-400 text-xs">זה עשוי לקחת כמה שניות עד שהשרת יתחיל לעבד.</p>
          </div>
          {elapsed > 10 && (
            <Button variant="outline" className="mt-4 border-white/10 text-slate-300" onClick={() => router.push(`/session/${sessionId}`)}>
              חזור לדשבורד
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  const currentStageIndex = STATUS_STAGES.findIndex(s => s.id === activeItem?.status) || 0;
  const isFailed = activeItem?.status === 'failed';

  return (
    <Card className="bg-[#0b1220] border-white/10 overflow-hidden shadow-2xl animate-in fade-in zoom-in-95 duration-500">
      <CardContent className="p-0">
        {/* Header */}
        <div className="bg-[#0f172a] p-6 border-b border-white/5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-blue-500/20 flex items-center justify-center border border-blue-500/30">
              <FileText className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white truncate max-w-[200px] sm:max-w-[300px]">
                {activeItem?.fileName || 'מסמך סרוק'}
              </h2>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="flex items-center gap-1 text-[10px] text-blue-400 bg-blue-500/10 px-1.5 py-0.5 rounded border border-blue-500/20">
                  <Clock className="w-3 h-3" />
                  {elapsed} ש׳
                </span>
                <p className="text-xs text-slate-400">
                  {items.length > 1 ? `${items.length} מסמכים סה״כ` : 'מעבד את המסמך...'}
                </p>
              </div>
            </div>
          </div>
          {isFailed && (
            <Badge {...({ variant: "destructive", className: "bg-rose-500/20 text-rose-400 border-rose-500/30" } as any)}>
              נכשל
            </Badge>
          )}
        </div>

        {/* Timeline */}
        <div className="p-6">
          <div className="relative space-y-6">
            {/* Vertical Line */}
            <div className="absolute top-2 bottom-6 right-[1.125rem] w-px bg-white/10" />

            {STATUS_STAGES.filter(s => s.id !== 'failed').map((stage, index) => {
              const isActive = stage.id === activeItem?.status;
              const isPast = index < currentStageIndex && !isFailed;
              const Icon = stage.icon;

              // Hide states that are past completed or needs_review
              if (currentStageIndex < 5 && index > 4) return null; // Only show up to 'saving' when processing
              if (activeItem?.status === 'completed' && stage.id === 'needs_review') return null;
              if (activeItem?.status === 'needs_review' && stage.id === 'completed') return null;

              return (
                <div key={stage.id} className="relative flex items-center gap-4 animate-in fade-in slide-in-from-right-4 duration-500">
                  <div className={`relative z-10 w-9 h-9 rounded-full flex items-center justify-center border-2 transition-colors duration-500 ${
                    isActive && !isFailed ? 'bg-blue-600 border-blue-400 text-white shadow-[0_0_15px_rgba(59,130,246,0.5)]' :
                    isPast ? 'bg-emerald-500 border-emerald-400 text-white' :
                    'bg-[#0f172a] border-white/20 text-slate-500'
                  }`}>
                    {isPast ? <CheckCircle2 className="w-5 h-5" /> : 
                     isActive && !isFailed && stage.id !== 'completed' && stage.id !== 'needs_review' ? <Loader2 className="w-5 h-5 animate-spin" /> :
                     <Icon className="w-4 h-4" />}
                  </div>
                  
                  <div className={`flex-1 ${isActive && !isFailed ? 'text-white' : isPast ? 'text-slate-300' : 'text-slate-500'}`}>
                    <p className={`font-medium ${isActive && !isFailed ? 'text-lg' : 'text-sm'}`}>
                      {stage.label}
                    </p>
                    {isActive && activeItem?.status === 'needs_review' && (
                      <p className="text-xs text-amber-400 mt-1">מפנה לתור הבדיקה...</p>
                    )}
                    {isActive && activeItem?.status === 'completed' && (
                      <p className="text-xs text-emerald-400 mt-1">מפנה למסמכים...</p>
                    )}
                  </div>
                </div>
              );
            })}

            {isFailed && (
              <div className="relative flex items-center gap-4 mt-6">
                <div className="relative z-10 w-9 h-9 rounded-full bg-rose-500 flex items-center justify-center border-2 border-rose-400 text-white shadow-[0_0_15px_rgba(244,63,94,0.5)]">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <div className="flex-1">
                  <p className="text-lg font-medium text-rose-400">העיבוד נכשל</p>
                  <p className="text-sm text-slate-400 mt-1">{activeItem?.error || 'שגיאה לא ידועה אירעה בתהליך'}</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ETA Message or Timeout Fallback */}
        <div className="px-6 py-4 bg-[#0f172a]/50 border-t border-white/5">
          {elapsed > 60 && !['completed', 'needs_review', 'failed'].includes(activeItem?.status || '') ? (
            <div className="flex items-center justify-between gap-4 animate-in slide-in-from-bottom-2 duration-500">
              <div className="flex items-center gap-3 text-amber-400">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <div className="space-y-0.5">
                  <p className="text-sm font-medium">לוקח קצת יותר זמן מהרגיל...</p>
                  <p className="text-[11px] text-slate-400">יתכן שיש עומס על השרת, אנחנו עדיין מעבדים.</p>
                </div>
              </div>
              <Button size="sm" variant="ghost" className="text-xs text-slate-400 hover:text-white" onClick={() => window.location.reload()}>
                <RefreshCw className="w-3 h-3 ml-1" />
                רענון ידני
              </Button>
            </div>
          ) : !['completed', 'needs_review', 'failed'].includes(activeItem?.status || '') ? (
            <div className="flex items-center gap-3 text-slate-400">
              <Timer className="w-4 h-4 text-blue-400 animate-pulse" />
              <p className="text-xs">
                {elapsed < 10 ? 'מכין את המסמך לעיבוד...' :
                 elapsed < 25 ? 'ה-AI קורא ומפענח את הפרטים...' :
                 'כמעט מסיימים, שומרים במערכת...'}
                <span className="mr-1 text-slate-500">(צפי לסיום: ~15-30 שניות)</span>
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              <p className="text-xs font-medium">העיבוד הסתיים בתוך {elapsed} שניות</p>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        {isFailed && (
          <div className="p-4 bg-white/5 border-t border-white/10 flex justify-end gap-3">
            <Button variant="outline" className="border-white/10 text-slate-300" onClick={() => router.push(`/session/${sessionId}`)}>
              חזור לדשבורד
            </Button>
            <Button className="bg-blue-600 hover:bg-blue-500 text-white" onClick={() => router.push(`/session/${sessionId}/import`)}>
              <RefreshCw className="w-4 h-4 ml-2" />
              העלה מחדש
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
