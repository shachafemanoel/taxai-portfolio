'use client';

import React from 'react';
import { Progress } from '@/components/ui/progress';
import { AlertCircle, TrendingUp } from 'lucide-react';
import { AssistantDashboardData } from '@/lib/dashboard/assistant-types';

interface OsekPaturTrackerProps {
  businessProfile: AssistantDashboardData['businessProfile'];
}

export function OsekPaturTracker({ businessProfile }: OsekPaturTrackerProps) {
  if (businessProfile.businessType !== 'osek_patur' && businessProfile.businessType !== 'esek_zair') {
    return null;
  }

  const { annualIncomeSoFar, osekPaturThreshold } = businessProfile;
  const percentage = Math.min(Math.round((annualIncomeSoFar / osekPaturThreshold) * 100), 100);
  const remaining = osekPaturThreshold - annualIncomeSoFar;
  const isClose = percentage >= 80;
  const isOver = percentage >= 100;

  const fmt = (val: number) => 
    new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS', maximumFractionDigits: 0 }).format(val);

  return (
    <section className="rounded-lg border border-border bg-card/80 p-4" dir="rtl">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-emerald-500" />
          <p className="text-sm font-semibold text-foreground">מעקב תקרה - עוסק פטור</p>
        </div>
        <span className={`text-xs font-medium ${isOver ? 'text-rose-500' : isClose ? 'text-amber-500' : 'text-emerald-500'}`}>
          {percentage}%
        </span>
      </div>

      <div className="space-y-3">
        <Progress value={percentage} className="h-2" />
        
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <div className="flex flex-col gap-0.5">
            <span>הכנסות שנתיות</span>
            <span suppressHydrationWarning className="font-semibold text-foreground">{fmt(annualIncomeSoFar)}</span>
          </div>
          <div className="flex flex-col items-end gap-0.5 text-right">
            <span suppressHydrationWarning>תקרה שנתית ({new Date().getFullYear()})</span>
            <span suppressHydrationWarning className="font-semibold text-foreground">{fmt(osekPaturThreshold)}</span>
          </div>
        </div>

        {isClose && (
          <div className={`mt-2 flex items-start gap-2 rounded-md p-2 text-xs ${isOver ? 'bg-rose-500/10 text-rose-500' : 'bg-amber-500/10 text-amber-500'}`}>
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <p>
              {isOver
                ? 'עברת את תקרת העוסק הפטור! עליך לפנות לרואה חשבון ולעבור לעוסק מורשה.'
                : <span suppressHydrationWarning>{`שים לב: נותרו לך עוד ${fmt(remaining)} עד למעבר לעוסק מורשה.`}</span>}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
