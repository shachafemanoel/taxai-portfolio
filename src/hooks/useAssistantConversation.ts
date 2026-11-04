'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { AssistantDashboardData, AssistantWidget } from '@/lib/dashboard/assistant-types';
import type {
  AssistantWidgetMessage,
  ChatMessage,
  TextMessage,
  ThinkingMessage,
  UploadProgressMessage,
} from '@/lib/chat/message-types';
import type { SkillId } from '@/lib/chat/skill-types';
import {
  buildTaxEstimateWidget,
  buildVatSnapshotWidget,
} from '@/lib/dashboard/assistant-widgets';
import type { SidePanelView } from '@/components/chat/CollapsibleSidePanel';

interface UseAssistantConversationArgs {
  currentPeriod: string;
  currentContext: AssistantDashboardData;
  openPanel: (view: SidePanelView) => void;
  openFileDialog: () => void;
}

function getTaskLabel(skillId: SkillId) {
  switch (skillId) {
    case 'vat_report':
      return 'דוח מע״מ';
    case 'financial_insights':
      return 'תובנות פיננסיות';
    case 'tax_estimate':
      return 'הערכת מס';
    default:
      return skillId;
  }
}

export function useAssistantConversation({
  currentPeriod,
  currentContext,
  openPanel,
  openFileDialog,
}: UseAssistantConversationArgs) {
  const baseId = useId();
  const counterRef = useRef(0);
  const activePeriodRef = useRef(currentPeriod);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatSessionId, setChatSessionId] = useState<string | undefined>();
  const [chatLoading, setChatLoading] = useState(false);

  const nextId = useCallback(() => {
    counterRef.current += 1;
    return `${baseId}-msg-${counterRef.current}`;
  }, [baseId]);

  useEffect(() => {
    if (activePeriodRef.current === currentPeriod) {
      return;
    }

    activePeriodRef.current = currentPeriod;
    setMessages([]);
    setChatSessionId(undefined);
    setChatLoading(false);
  }, [currentPeriod]);

  const replaceThinkingMessage = useCallback(
    (thinkingId: string, text: string, widgets: AssistantWidget[] = []) => {
      const replacement: ChatMessage[] = [
        {
          id: nextId(),
          type: 'text',
          role: 'assistant',
          timestamp: new Date(),
          text,
        } satisfies TextMessage,
        ...widgets.map((widget) => ({
          id: nextId(),
          type: 'assistant_widget',
          role: 'assistant',
          timestamp: new Date(),
          widget,
        } satisfies AssistantWidgetMessage)),
      ];

      setMessages((prev) => {
        const idx = prev.findIndex((msg) => msg.id === thinkingId);
        if (idx === -1) {
          return [...prev, ...replacement];
        }
        return [...prev.slice(0, idx), ...replacement, ...prev.slice(idx + 1)];
      });
    },
    [nextId],
  );

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || chatLoading) {
        return;
      }

      const thinkingId = nextId();
      setMessages((prev) => [
        ...prev,
        {
          id: nextId(),
          type: 'text',
          role: 'user',
          timestamp: new Date(),
          text: trimmed,
        } satisfies TextMessage,
        {
          id: thinkingId,
          type: 'thinking',
          role: 'assistant',
          timestamp: new Date(),
        } satisfies ThinkingMessage,
      ]);

      setChatLoading(true);

      try {
        const res = await fetch('/api/ai/orchestrator', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            task: 'chat',
            chatPrompt: trimmed,
            sessionId: chatSessionId,
          }),
        });

        const payload = (await res.json()) as Record<string, unknown>;
        if (!res.ok) {
          throw new Error(String(payload.error || 'Chat request failed'));
        }

        const chatResult = (payload.chatResult || payload) as Record<string, unknown>;
        const responseText = String(chatResult.text || 'מצטער, לא הצלחתי לענות כרגע.');
        const widgets = Array.isArray(chatResult.widgets)
          ? (chatResult.widgets as AssistantWidget[])
          : [];
        const returnedSession = String(chatResult.sessionId || chatSessionId || '');
        if (returnedSession) {
          setChatSessionId(returnedSession);
        }

        replaceThinkingMessage(thinkingId, responseText, widgets);
      } catch {
        replaceThinkingMessage(thinkingId, 'מצטער, אירעה שגיאת רשת. נסה שוב.');
      } finally {
        setChatLoading(false);
      }
    },
    [chatLoading, chatSessionId, nextId, replaceThinkingMessage],
  );

  const handleProgressMessage = useCallback(
    (update: Omit<UploadProgressMessage, 'timestamp' | 'role' | 'type'>) => {
      setMessages((prev) => {
        const existing = prev.find((msg) => msg.id === update.id);
        if (existing) {
          return prev.map((msg) =>
            msg.id === update.id
              ? ({
                  ...msg,
                  ...update,
                  type: 'upload_progress',
                  role: 'assistant',
                } as UploadProgressMessage)
              : msg,
          );
        }

        return [
          ...prev,
          {
            ...update,
            type: 'upload_progress',
            role: 'assistant',
            timestamp: new Date(),
          } satisfies UploadProgressMessage,
        ];
      });
    },
    [],
  );

  const runSkill = useCallback(
    async (skillId: SkillId) => {
      if (skillId === 'upload_document') {
        openFileDialog();
        return;
      }
      if (skillId === 'gmail_import') {
        openPanel('import');
        return;
      }
      if (skillId === 'review_queue') {
        openPanel('review');
        return;
      }
      if (skillId === 'tax_documents') {
        openPanel('tax-docs');
        return;
      }
      if (skillId === 'open_settings') {
        window.location.href = '/settings';
        return;
      }

      const thinkingId = nextId();
      setMessages((prev) => [
        ...prev,
        {
          id: nextId(),
          type: 'text',
          role: 'user',
          timestamp: new Date(),
          text: getTaskLabel(skillId),
        } satisfies TextMessage,
        {
          id: thinkingId,
          type: 'thinking',
          role: 'assistant',
          timestamp: new Date(),
        } satisfies ThinkingMessage,
      ]);

      if (skillId === 'financial_insights') {
        replaceThinkingMessage(
          thinkingId,
          `הנה תמונת המצב המעודכנת שלך לתקופה ${currentContext.periodLabel}.`,
          currentContext.widgets,
        );
        return;
      }

      try {
        const task = skillId === 'vat_report' ? 'vat_report' : 'tax_estimate';
        const res = await fetch('/api/ai/orchestrator', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ task, period: currentContext.period }),
        });

        const payload = (await res.json()) as Record<string, unknown>;
        if (!res.ok) {
          throw new Error(String(payload.error || 'Task request failed'));
        }

        if (skillId === 'vat_report') {
          const vatReport = payload.vatReport as {
            periodUsed: string;
            report: {
              amountDue: number;
              outputVat: number;
              inputVatClaimed: number;
              filingStatus: string;
            };
            readiness: {
              blockedInputVat: number;
              complianceIssues: string[];
            };
          };

          replaceThinkingMessage(
            thinkingId,
            `הכנתי לך תמונת מצב מע״מ לתקופה ${currentContext.periodLabel}.`,
            [
              buildVatSnapshotWidget({
                period: currentContext.period,
                periodLabel: currentContext.periodLabel,
                report: vatReport.report,
                readiness: vatReport.readiness,
              }),
            ],
          );
          return;
        }

        const taxEstimate = payload.taxEstimate as {
          taxYear: number;
          projectedTaxableIncome: number;
          totalEstimatedTaxBurden: number;
          suggestedMonthlyAdvance: number;
          estimatedIncomeTax: number;
          estimatedNationalInsurance: number;
          guidance?: string;
        };

        replaceThinkingMessage(
          thinkingId,
          `הכנתי הערכת מס עדכנית לשנת ${taxEstimate.taxYear}.`,
          [buildTaxEstimateWidget(taxEstimate)],
        );
      } catch {
        replaceThinkingMessage(thinkingId, 'מצטער, אירעה שגיאה. נסה שוב.');
      }
    },
    [
      currentContext.period,
      currentContext.periodLabel,
      currentContext.widgets,
      nextId,
      openFileDialog,
      openPanel,
      replaceThinkingMessage,
    ],
  );

  return {
    messages,
    chatLoading,
    sendMessage,
    runSkill,
    handleProgressMessage,
  };
}
