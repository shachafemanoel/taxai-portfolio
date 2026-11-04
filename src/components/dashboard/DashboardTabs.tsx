"use client";

import React from 'react';
import { cn } from '@/lib/utils';
import { LucideIcon } from 'lucide-react';

export type DashboardTab = 'overview' | 'review' | 'tracking' | 'import' | 'vat' | 'assistant' | 'agency' | 'tax-docs' | 'trash';

interface TabItem {
  id: DashboardTab;
  label: string;
  icon: LucideIcon;
}

interface Props {
  tabs: TabItem[];
  activeTab: DashboardTab;
  onTabChange: (tab: DashboardTab) => void;
}

export function DashboardTabs({ tabs, activeTab, onTabChange }: Props) {
  return (
    <div
      className="hidden md:flex items-center gap-0.5 scrollbar-none overflow-x-auto"
      style={{
        background: 'rgba(11, 18, 32, 0.7)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        border: '1px solid rgba(212, 151, 15, 0.12)',
        borderRadius: '14px',
        padding: '4px',
      }}
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = activeTab === tab.id;

        return (
          <button
            key={tab.id}
            onClick={() => onTabChange(tab.id)}
            className={cn(
              "relative flex items-center gap-2 px-4 py-2.5 rounded-[10px] text-sm font-medium transition-all duration-250 group whitespace-nowrap",
              isActive
                ? "text-amber-300"
                : "text-slate-500 hover:text-slate-200"
            )}
            style={isActive ? {
              background: 'rgba(212, 151, 15, 0.1)',
            } : {}}
          >
            {/* Active background glow */}
            {isActive && (
              <span
                className="absolute inset-0 rounded-[10px] pointer-events-none"
                style={{
                  boxShadow: 'inset 0 0 0 1px rgba(212, 151, 15, 0.25)',
                }}
              />
            )}

            <Icon
              className={cn(
                "w-4 h-4 shrink-0 transition-all duration-250",
                isActive ? "text-amber-400" : "text-slate-600 group-hover:text-slate-400"
              )}
            />
            <span>{tab.label}</span>

            {/* Gold underline indicator */}
            {isActive && (
              <span
                className="absolute bottom-0 right-1/2 translate-x-1/2 rounded-full"
                style={{
                  width: '50%',
                  height: '2px',
                  background: 'linear-gradient(90deg, transparent, #D4970F, transparent)',
                }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
