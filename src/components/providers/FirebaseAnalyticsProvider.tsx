'use client';

import { useEffect } from 'react';

let didInitAnalytics = false;

function runWhenIdle(task: () => void) {
  if ('requestIdleCallback' in window) {
    const idleId = window.requestIdleCallback(task, { timeout: 3000 });
    return () => window.cancelIdleCallback(idleId);
  }

  const timeoutId = setTimeout(task, 1);
  return () => clearTimeout(timeoutId);
}

export function FirebaseAnalyticsProvider() {
  useEffect(() => {
    if (didInitAnalytics) {
      return;
    }

    return runWhenIdle(() => {
      if (didInitAnalytics) {
        return;
      }

      didInitAnalytics = true;
      void import('@/lib/firebase/client').then(({ getFirebaseAnalytics }) => getFirebaseAnalytics());
    });
  }, []);

  return null;
}
