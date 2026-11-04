"use client";

import React, { useEffect, useRef } from 'react';
import type { ChatMessage, SkillId } from '@/lib/chat/message-types';
import { TextBubble } from './message-renderers/TextBubble';
import { ThinkingBubble } from './message-renderers/ThinkingBubble';
import { FinancialSummaryCardBubble } from './message-renderers/FinancialSummaryCardBubble';
import { UploadProgressBubble } from './message-renderers/UploadProgressBubble';
import { SkillChipsBubble } from './message-renderers/SkillChipsBubble';
import { NotificationCardBubble } from './message-renderers/NotificationCardBubble';
import { SkillResultBubble } from './message-renderers/SkillResultBubble';
import { AssistantWidgetBubble } from './message-renderers/AssistantWidgetBubble';

interface Props {
  messages: ChatMessage[];
  onSkillTrigger: (id: SkillId) => void;
}

export function ChatThread({ messages, onSkillTrigger }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  return (
    <div
      className="flex-1 overflow-y-auto px-8 pb-6 pt-8 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[rgba(212,151,15,0.14)] [&::-webkit-scrollbar-thumb:hover]:bg-[rgba(212,151,15,0.3)] [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:w-2"
      dir="rtl"
    >
      <div className="mx-auto flex max-w-[760px] flex-col gap-6">
      {messages.map((msg) => {
        switch (msg.type) {
          case 'text':
            return <TextBubble key={msg.id} msg={msg} />;
          case 'thinking':
            return <ThinkingBubble key={msg.id} />;
          case 'financial_summary_card':
            return <FinancialSummaryCardBubble key={msg.id} msg={msg} />;
          case 'upload_progress':
            return <UploadProgressBubble key={msg.id} msg={msg} />;
          case 'skill_chips':
            return <SkillChipsBubble key={msg.id} msg={msg} onSkillTrigger={onSkillTrigger} />;
          case 'notification_card':
            return <NotificationCardBubble key={msg.id} msg={msg} onSkillTrigger={onSkillTrigger} />;
          case 'skill_result':
            return <SkillResultBubble key={msg.id} msg={msg} onSkillTrigger={onSkillTrigger} />;
          case 'assistant_widget':
            return <AssistantWidgetBubble key={msg.id} widget={msg.widget} onSkillTrigger={onSkillTrigger} />;
          default:
            return null;
        }
      })}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
