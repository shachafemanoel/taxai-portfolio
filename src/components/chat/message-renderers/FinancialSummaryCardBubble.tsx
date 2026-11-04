"use client";

import React from 'react';
import { Bot, TrendingUp, TrendingDown, Receipt, Scale, Loader2 } from 'lucide-react';
import type { FinancialSummaryCard } from '@/lib/chat/message-types';

function fmt(n: number) {
  return `₪${n.toLocaleString('he-IL', { maximumFractionDigits: 0 })}`;
}

export function FinancialSummaryCardBubble({ msg }: { msg: FinancialSummaryCard }) {
  return (
    <div className="flex gap-3">
      <div className="shrink-0 w-8 h-8 rounded-xl flex items-center justify-center bg-purple-600/20 border border-purple-500/30 text-purple-400">
        <Bot className="w-4 h-4" />
      </div>
      <div className="flex-1 max-w-lg">
        <div className="rounded-2xl rounded-tl-md border border-white/10 bg-white/5 overflow-hidden">
          <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
            <span className="text-sm font-semibold text-white">סיכום תקופה</span>
            <span className="text-xs text-slate-400">{msg.periodLabel}</span>
          </div>

          {msg.isLoading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span className="text-sm">טוען נתונים...</span>
            </div>
          ) : (
            <div className="p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-3">
                  <div className="flex items-center gap-1.5 mb-1">
                    <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-xs text-emerald-300">הכנסות</span>
                  </div>
                  <p className="text-base font-bold text-emerald-400">{fmt(msg.totalIncome)}</p>
                </div>
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 p-3">
                  <div className="flex items-center gap-1.5 mb-1">
                    <TrendingDown className="w-3.5 h-3.5 text-rose-400" />
                    <span className="text-xs text-rose-300">הוצאות</span>
                  </div>
                  <p className="text-base font-bold text-rose-400">{fmt(msg.totalExpenses)}</p>
                </div>
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-3">
                  <div className="flex items-center gap-1.5 mb-1">
                    <Receipt className="w-3.5 h-3.5 text-amber-400" />
                    <span className="text-xs text-amber-300">מע״מ לתשלום</span>
                  </div>
                  <p className="text-base font-bold text-amber-400">{fmt(msg.vatToPay)}</p>
                </div>
                <div className="rounded-xl bg-blue-500/10 border border-blue-500/20 p-3">
                  <div className="flex items-center gap-1.5 mb-1">
                    <Scale className="w-3.5 h-3.5 text-blue-400" />
                    <span className="text-xs text-blue-300">רווח נקי</span>
                  </div>
                  <p className={`text-base font-bold ${msg.netProfit >= 0 ? 'text-blue-400' : 'text-rose-400'}`}>
                    {fmt(msg.netProfit)}
                  </p>
                </div>
              </div>

              {(msg.reviewQueueCount > 0 || msg.missingDocumentsCount > 0) && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {msg.reviewQueueCount > 0 && (
                    <span className="rounded-full bg-amber-500/15 border border-amber-500/25 px-2.5 py-0.5 text-xs text-amber-300">
                      {msg.reviewQueueCount} פריטים לבדיקה
                    </span>
                  )}
                  {msg.missingDocumentsCount > 0 && (
                    <span className="rounded-full bg-rose-500/15 border border-rose-500/25 px-2.5 py-0.5 text-xs text-rose-300">
                      {msg.missingDocumentsCount} מסמכים חסרים
                    </span>
                  )}
                </div>
              )}

              {msg.insights && (
                <p className="text-xs text-slate-400 leading-relaxed border-t border-white/5 pt-3">
                  {msg.insights}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
