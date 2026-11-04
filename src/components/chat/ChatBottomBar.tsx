"use client";

import React, { useState } from 'react';
import { MessageSquare, FileText, Receipt, MoreHorizontal } from 'lucide-react';
import type { SkillId } from '@/lib/chat/message-types';
import { chatSkills } from '@/lib/product/nav';
import type { SidePanelView } from './CollapsibleSidePanel';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { cn } from '@/lib/utils';

interface Props {
  onOpenPanel: (view: SidePanelView) => void;
  onSkillTrigger: (skill: SkillId) => void;
}

export function ChatBottomBar({ onOpenPanel, onSkillTrigger }: Props) {
  const [moreOpen, setMoreOpen] = useState(false);

  return (
    <>
      <BottomSheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="פעולות נוספות"
        offsetBottom={64}
      >
        <div className="p-3 grid grid-cols-2 gap-2">
          {chatSkills.map((skill) => (
            <button
              key={skill.id}
              onClick={() => {
                setMoreOpen(false);
                if (skill.id === 'review_queue') { onOpenPanel('review'); return; }
                if (skill.id === 'tax_documents') { onOpenPanel('tax-docs'); return; }
                onSkillTrigger(skill.id);
              }}
              className="flex items-center gap-3 rounded-xl border border-border bg-accent/40 px-3 py-2.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground hover:border-primary/30 transition-colors text-right"
            >
              <span className="flex-1">{skill.label}</span>
            </button>
          ))}
        </div>
      </BottomSheet>

      {/* Bottom bar */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 flex items-center border-t border-border bg-card"
        dir="rtl"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <NavBtn icon={<MessageSquare className="w-5 h-5" />} label="צ'אט" active onClick={() => {}} />
        <NavBtn icon={<FileText className="w-5 h-5" />} label="מסמכים" onClick={() => onOpenPanel('tracking')} />
        <NavBtn icon={<Receipt className="w-5 h-5" />} label="מע״מ" onClick={() => onOpenPanel('vat')} />
        <NavBtn
          icon={<MoreHorizontal className="w-5 h-5" />}
          label="עוד"
          active={moreOpen}
          onClick={() => setMoreOpen((v) => !v)}
        />
      </nav>
    </>
  );
}

function NavBtn({
  icon, label, active, onClick,
}: { icon: React.ReactNode; label: string; active?: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'relative flex-1 flex flex-col items-center gap-0.5 py-2.5 text-xs transition-colors',
        active ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
      )}
    >
      {icon}
      <span>{label}</span>
      {active && (
        <span className="nav-underline absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5" />
      )}
    </button>
  );
}
