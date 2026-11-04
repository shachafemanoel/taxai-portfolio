type ServerTimingEntry = {
  name: string;
  durationMs: number;
};

function nowMs() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function formatDuration(durationMs: number) {
  return Math.max(0, durationMs).toFixed(1);
}

function sanitizeMetricName(name: string) {
  return name.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export async function measureAsync<T>(
  name: string,
  fn: () => Promise<T>,
  options: { thresholdMs?: number } = {},
): Promise<T> {
  const start = nowMs();
  try {
    return await fn();
  } finally {
    const durationMs = nowMs() - start;
    if (durationMs >= (options.thresholdMs ?? 500)) {
      console.info(`[perf] ${name} ${formatDuration(durationMs)}ms`);
    }
  }
}

export function createServerTimer(routeName: string) {
  const start = nowMs();
  const entries: ServerTimingEntry[] = [];

  return {
    async time<T>(name: string, fn: () => Promise<T>): Promise<T> {
      const mark = nowMs();
      try {
        return await fn();
      } finally {
        entries.push({ name, durationMs: nowMs() - mark });
      }
    },
    apply<T extends Response>(response: T, options: { logThresholdMs?: number } = {}): T {
      const totalMs = nowMs() - start;
      const headerEntries = [
        ...entries,
        { name: 'total', durationMs: totalMs },
      ]
        .map((entry) => `${sanitizeMetricName(entry.name)};dur=${formatDuration(entry.durationMs)}`)
        .join(', ');

      if (headerEntries) {
        response.headers.set('Server-Timing', headerEntries);
      }

      if (totalMs >= (options.logThresholdMs ?? 500)) {
        const detail = entries
          .map((entry) => `${entry.name}=${formatDuration(entry.durationMs)}ms`)
          .join(' ');
        console.info(`[perf] ${routeName} total=${formatDuration(totalMs)}ms ${detail}`.trim());
      }

      return response;
    },
  };
}
