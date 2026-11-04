"use client";

import React, { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import type { TextMessage } from '@/lib/chat/message-types';

export function TextBubble({ msg }: { msg: TextMessage }) {
  const [copied, setCopied] = useState(false);
  const isUser = msg.role === 'user';

  const copy = () => {
    navigator.clipboard.writeText(msg.text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div className={`group flex gap-3.5 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
      {/* Avatar */}
      {isUser ? (
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-white/[0.12] bg-[#1F2937] font-bold text-[14px] text-[#EBF0F5]">
          א
        </div>
      ) : (
        <div
          className="relative mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[rgba(212,151,15,0.28)] text-[14px] font-semibold text-[#F0C040]"
          style={{
            background: 'linear-gradient(135deg, rgba(212,151,15,0.16), rgba(212,151,15,0.04))',
            fontFamily: 'var(--font-display)',
          }}
        >
          מ
          {/* glow ring */}
          <span
            className="pointer-events-none absolute inset-[-3px] rounded-[13px]"
            style={{
              border: '1px solid transparent',
              background:
                'linear-gradient(135deg, rgba(212,151,15,0.3), transparent 60%) border-box',
              WebkitMask:
                'linear-gradient(#fff 0 0) padding-box, linear-gradient(#fff 0 0)',
              WebkitMaskComposite: 'xor',
              maskComposite: 'exclude',
            }}
          />
        </div>
      )}

      {/* Bubble */}
      <div className={`relative flex max-w-[80%] flex-col ${isUser ? 'items-end' : 'items-start'}`}>
        {/* Sender label */}
        <div className="mb-1.5 flex items-center gap-2 text-[12.5px] font-semibold">
          {isUser ? (
            <span>אתה</span>
          ) : (
            <>
              <span>מאזן</span>
              <span className="font-mono text-[11px] font-normal text-[#5F6B7C]">·</span>
              <span className="font-mono text-[11px] font-normal text-[#F0C040]">סוכן פיננסי</span>
            </>
          )}
        </div>

        <div
          className={[
            'rounded-2xl px-4 py-2.5 text-[14.5px] leading-[1.65] whitespace-pre-wrap',
            isUser
              ? 'rounded-tr-md border border-white/[0.12] bg-[#1F2937] text-[#EBF0F5]'
              : 'rounded-tl-md border border-white/[0.06] bg-[#0B1220] text-[#EBF0F5]',
          ].join(' ')}
        >
          {msg.text}
          {msg.isStreaming && (
            <span className="mr-1 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-[#D4970F]" />
          )}
        </div>

        {!isUser && (
          <button
            onClick={copy}
            className="absolute -bottom-5 left-0 p-0.5 opacity-0 transition-opacity group-hover:opacity-100"
            aria-label="העתק"
          >
            {copied ? (
              <Check className="h-3 w-3 text-[#22C55E]" />
            ) : (
              <Copy className="h-3 w-3 text-[#5F6B7C] hover:text-[#EBF0F5]" />
            )}
          </button>
        )}
      </div>
    </div>
  );
}
