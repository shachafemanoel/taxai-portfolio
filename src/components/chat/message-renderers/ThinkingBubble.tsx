"use client";

import React from 'react';

export function ThinkingBubble() {
  return (
    <div className="flex gap-3.5">
      {/* Agent avatar */}
      <div
        className="relative mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[rgba(212,151,15,0.28)] text-[14px] font-semibold text-[#F0C040]"
        style={{
          background: 'linear-gradient(135deg, rgba(212,151,15,0.16), rgba(212,151,15,0.04))',
          fontFamily: 'var(--font-display)',
        }}
      >
        מ
      </div>
      <div className="flex flex-col">
        <div className="mb-1.5 flex items-center gap-2 text-[12.5px] font-semibold">
          <span>מאזן</span>
          <span className="font-mono text-[11px] font-normal text-[#5F6B7C]">·</span>
          <span className="font-mono text-[11px] font-normal text-[#9AA4B2]">חושב…</span>
        </div>
        <div className="flex items-center gap-1 rounded-2xl rounded-tl-md border border-white/[0.06] bg-[#0B1220] px-4 py-3">
          <span
            className="h-[6px] w-[6px] rounded-full bg-[#D4970F] opacity-40"
            style={{ animation: 'maazen-typing 1.1s ease-in-out infinite' }}
          />
          <span
            className="h-[6px] w-[6px] rounded-full bg-[#D4970F] opacity-40"
            style={{ animation: 'maazen-typing 1.1s ease-in-out 0.15s infinite' }}
          />
          <span
            className="h-[6px] w-[6px] rounded-full bg-[#D4970F] opacity-40"
            style={{ animation: 'maazen-typing 1.1s ease-in-out 0.3s infinite' }}
          />
        </div>
      </div>
    </div>
  );
}
