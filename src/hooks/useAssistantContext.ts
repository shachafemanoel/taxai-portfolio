'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AssistantDashboardData } from '@/lib/dashboard/assistant-types';

async function fetchAssistantContext(period: string) {
  const res = await fetch(`/api/dashboard/assistant-context?period=${encodeURIComponent(period)}`, {
    credentials: 'same-origin',
  });

  const data = (await res.json()) as AssistantDashboardData | { error?: string };
  if (!res.ok) {
    throw new Error('error' in data && data.error ? data.error : 'Failed to load assistant context');
  }

  return data as AssistantDashboardData;
}

export function useAssistantContext(period: string, initialData: AssistantDashboardData) {
  const [data, setData] = useState(initialData);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const load = useCallback(
    async (targetPeriod: string) => {
      requestIdRef.current += 1;
      const requestId = requestIdRef.current;
      setIsLoading(true);
      setError(null);

      try {
        const nextData = await fetchAssistantContext(targetPeriod);
        if (requestId === requestIdRef.current) {
          setData(nextData);
        }
      } catch (err) {
        if (requestId === requestIdRef.current) {
          setError(err instanceof Error ? err.message : 'טעינת הנתונים נכשלה');
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setIsLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (period === data.period) {
      return;
    }
    void load(period);
  }, [data.period, load, period]);

  const refresh = useCallback(async () => {
    await load(period);
  }, [load, period]);

  return {
    data,
    isLoading,
    error,
    refresh,
  };
}
