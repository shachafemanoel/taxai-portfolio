"use client";

import React from 'react';
import { Bot, AlertTriangle, Info, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { NotificationCard, SkillId } from '@/lib/chat/message-types';

interface Props {
  msg: NotificationCard;
  onSkillTrigger: (id: SkillId) => void;
}

const SEVERITY_STYLES = {
  info:    { border: 'border-blue-500/30',   bg: 'bg-blue-500/5',   icon: Info,          iconClass: 'text-blue-400',   titleClass: 'text-blue-200'  },
  warning: { border: 'border-amber-500/30',  bg: 'bg-amber-500/5',  icon: AlertTriangle, iconClass: 'text-amber-400',  titleClass: 'text-amber-200' },
  urgent:  { border: 'border-rose-500/30',   bg: 'bg-rose-500/5',   icon: AlertCircle,   iconClass: 'text-rose-400',   titleClass: 'text-rose-200'  },
};

export function NotificationCardBubble({ msg, onSkillTrigger }: Props) {
  const style = SEVERITY_STYLES[msg.severity];
  const Icon = style.icon;

  return (
    <div className="flex gap-3">
      <div className="shrink-0 w-8 h-8 rounded-xl flex items-center justify-center bg-purple-600/20 border border-purple-500/30 text-purple-400">
        <Bot className="w-4 h-4" />
      </div>
      <div className={`flex-1 max-w-sm rounded-2xl rounded-tl-md border p-3 space-y-2 ${style.border} ${style.bg}`}>
        <div className="flex items-start gap-2">
          <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${style.iconClass}`} />
          <div className="space-y-1">
            <p className={`text-sm font-semibold ${style.titleClass}`}>{msg.title}</p>
            <p className="text-xs text-slate-300 leading-relaxed">{msg.body}</p>
          </div>
        </div>
        {msg.actionLabel && msg.actionSkill && (
          <Button
            size="sm"
            variant="ghost"
            className={`h-7 text-xs px-3 ${style.iconClass} hover:bg-white/10`}
            onClick={() => onSkillTrigger(msg.actionSkill!)}
          >
            {msg.actionLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
