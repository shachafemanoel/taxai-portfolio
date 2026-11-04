"use client";

import React, { useRef, useCallback, useContext } from 'react';
import { Paperclip, Mic, Loader2, Send } from 'lucide-react';
import type { SkillId } from '@/lib/chat/message-types';
import { chatSkills } from '@/lib/product/nav';
import { ChatUploadContext } from './ChatUploadZone';

interface Props {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  onSkillTrigger: (skill: SkillId) => void;
  loading: boolean;
  disabled?: boolean;
}

const QUICK_SKILLS: SkillId[] = ['upload_document', 'vat_report', 'review_queue', 'financial_insights'];

export function ChatInputBar({ value, onChange, onSend, onSkillTrigger, loading, disabled }: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { processFiles } = useContext(ChatUploadContext);
  const [dragging, setDragging] = React.useState(false);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        onSend();
      }
    },
    [onSend],
  );

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files || []);
      if (files.length) void processFiles(files);
      e.target.value = '';
    },
    [processFiles],
  );

  const quickSkills = chatSkills.filter((s) => QUICK_SKILLS.includes(s.id));
  const canSend = !loading && !disabled && value.trim().length > 0;

  return (
    <div
      className="shrink-0 px-8 pb-6 pt-4"
      style={{ background: 'linear-gradient(to top, #070C16 60%, transparent)' }}
      dir="rtl"
    >
      {/* Suggestion chips */}
      <div className="mx-auto mb-2.5 flex max-w-[760px] flex-wrap gap-1.5">
        {quickSkills.map((skill) => (
          <button
            key={skill.id}
            onClick={() => onSkillTrigger(skill.id)}
            disabled={loading || disabled}
            className="rounded-full border border-white/[0.06] bg-[#0B1220] px-3 py-1.5 text-[12.5px] text-[#9AA4B2] transition-all duration-100 hover:border-[rgba(212,151,15,0.28)] hover:text-[#F0C040] disabled:opacity-50"
          >
            {skill.label}
          </button>
        ))}
      </div>

      {/* Composer box */}
      <div
        className={[
          'mx-auto flex max-w-[760px] flex-col gap-2 rounded-[18px] border px-3.5 pb-2.5 pt-2.5 transition-all duration-150',
          dragging
            ? 'border-[#D4970F] bg-[rgba(212,151,15,0.06)] shadow-[0_0_0_4px_rgba(212,151,15,0.12)]'
            : 'border-white/[0.12] bg-[#0B1220] focus-within:border-[rgba(212,151,15,0.28)] focus-within:shadow-[0_0_0_4px_rgba(212,151,15,0.06)]',
        ].join(' ')}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const files = Array.from(e.dataTransfer.files);
          if (files.length) void processFiles(files);
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,application/pdf"
          multiple
          className="hidden"
          onChange={handleFileChange}
        />

        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            e.target.style.height = 'auto';
            e.target.style.height = `${Math.min(e.target.scrollHeight, 180)}px`;
          }}
          onKeyDown={handleKeyDown}
          disabled={loading || disabled}
          placeholder="שאל את מאזן, או גרור קובץ לכאן…"
          rows={1}
          dir="rtl"
          className="w-full resize-none bg-transparent px-1.5 pt-2 pb-1 text-[14.5px] leading-[1.5] text-[#EBF0F5] placeholder:text-[#5F6B7C] focus:outline-none disabled:opacity-50"
          style={{ minHeight: '24px', maxHeight: '180px' }}
        />

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            title="צרף קובץ"
            onClick={() => fileInputRef.current?.click()}
            disabled={loading || disabled}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9AA4B2] transition-colors hover:bg-white/5 hover:text-[#EBF0F5] disabled:opacity-40"
          >
            <Paperclip className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="הקלטה קולית"
            disabled={loading || disabled}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9AA4B2] transition-colors hover:bg-white/5 hover:text-[#EBF0F5] disabled:opacity-40"
          >
            <Mic className="h-4 w-4" />
          </button>
          <span className="mr-1 font-mono text-[11px] text-[#5F6B7C]">
            דיבור קולי ·{' '}
            <kbd className="rounded border border-white/10 bg-white/5 px-1 font-mono text-[10.5px] text-[#9AA4B2]">
              ⌘K
            </kbd>
          </span>
          <span className="flex-1" />
          <button
            type="button"
            onClick={onSend}
            disabled={!canSend}
            aria-label="שלח"
            className="flex h-[34px] items-center gap-1.5 rounded-[10px] px-3.5 text-[13px] font-semibold text-[#070C16] transition-all disabled:cursor-not-allowed disabled:opacity-40"
            style={{
              background: canSend
                ? 'linear-gradient(135deg, #D4970F, #B87F0A)'
                : 'linear-gradient(135deg, #D4970F, #B87F0A)',
            }}
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <span>שלח</span>
                <Send className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
