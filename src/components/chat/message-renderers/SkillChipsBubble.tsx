"use client";

import React from 'react';
import type { SkillChipsMessage, SkillId } from '@/lib/chat/message-types';

interface Props {
  msg: SkillChipsMessage;
  onSkillTrigger: (id: SkillId) => void;
}

export function SkillChipsBubble({ msg, onSkillTrigger }: Props) {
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
      <div className="flex flex-wrap gap-2 py-1">
        {msg.chips.map((chip, i) => (
          <button
            key={chip.id}
            onClick={() => onSkillTrigger(chip.id)}
            title={chip.description}
            className={[
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-all duration-100',
              i === 0
                ? 'border-[rgba(212,151,15,0.28)] bg-[rgba(212,151,15,0.06)] text-[#F0C040] hover:bg-[rgba(212,151,15,0.12)]'
                : 'border-white/[0.12] bg-transparent text-[#9AA4B2] hover:border-[rgba(212,151,15,0.28)] hover:bg-[rgba(212,151,15,0.06)] hover:text-[#F0C040]',
            ].join(' ')}
          >
            {chip.label}
          </button>
        ))}
      </div>
    </div>
  );
}
