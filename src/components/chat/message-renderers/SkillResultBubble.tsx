"use client";

import React, { useState } from 'react';
import { Bot, ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { SkillResultMessage, SkillId } from '@/lib/chat/message-types';

interface Props {
  msg: SkillResultMessage;
  onSkillTrigger: (id: SkillId) => void;
}

export function SkillResultBubble({ msg, onSkillTrigger }: Props) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="flex gap-3">
      <div className="shrink-0 w-8 h-8 rounded-xl flex items-center justify-center bg-purple-600/20 border border-purple-500/30 text-purple-400">
        <Bot className="w-4 h-4" />
      </div>
      <div className="flex-1 max-w-sm rounded-2xl rounded-tl-md border border-white/10 bg-white/5 overflow-hidden">
        <div className="px-4 py-3 border-b border-white/10">
          <p className="text-sm font-semibold text-white">{msg.title}</p>
        </div>
        <div className="px-4 py-3 space-y-3">
          <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">{msg.summary}</p>

          {Boolean(msg.data) && (
            <>
              <button
                onClick={() => setExpanded((v) => !v)}
                className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-300 transition-colors"
              >
                {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                {expanded ? 'הסתר פרטים' : 'הצג פרטים'}
              </button>
              {expanded && (
                <pre className="text-xs text-slate-400 bg-black/30 rounded-lg p-3 overflow-x-auto max-h-48">
                  {JSON.stringify(msg.data, null, 2)}
                </pre>
              )}
            </>
          )}

          {msg.actionLabel && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-xs text-blue-400 hover:text-blue-300 px-0"
              onClick={() => onSkillTrigger(msg.skill)}
            >
              {msg.actionLabel}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
