'use client';

import { useEffect } from 'react';

let didInitAppCheck = false;

function runWhenIdle(task: () => void) {
  if ('requestIdleCallback' in window) {
    const idleId = window.requestIdleCallback(task, { timeout: 3000 });
    return () => window.cancelIdleCallback(idleId);
  }

  const timeoutId = setTimeout(task, 1);
  return () => clearTimeout(timeoutId);
}

export function FirebaseAppCheckProvider() {
  useEffect(() => {
    if (didInitAppCheck) {
      return;
    }

    return runWhenIdle(() => {
      if (didInitAppCheck) {
        return;
      }

      didInitAppCheck = true;
      void import('@/lib/firebase/client').then(({ getFirebaseAppCheck }) => getFirebaseAppCheck());
    });
  }, []);

  return null;
}
