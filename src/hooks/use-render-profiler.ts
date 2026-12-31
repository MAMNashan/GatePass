import { useEffect, useRef } from 'react';

export interface RenderProfilerMetrics {
  componentName: string;
  renderCount: number;
  lastCommitAt: number | null;
  averageIntervalMs: number | null;
}

export interface UseRenderProfilerOptions {
  /** Threshold in ms for flagging rapid back-to-back re-renders in dev logs. */
  warnBurstMs?: number;
  /** Emits console debug output in `__DEV__` when enabled. */
  logInDev?: boolean;
}

/**
 * Lightweight dev-only render counter and commit timing hook (W3-06).
 * Tracks render count and average inter-commit interval without triggering
 * extra re-renders or adding runtime overhead in production builds.
 */
export function useRenderProfiler(
  componentName: string,
  options: UseRenderProfilerOptions = {},
): RenderProfilerMetrics {
  const { warnBurstMs = 16, logInDev = false } = options;
  const renderCountRef = useRef(0);
  const lastCommitAtRef = useRef<number | null>(null);
  const totalIntervalRef = useRef(0);
  const intervalSamplesRef = useRef(0);

  if (__DEV__) {
    renderCountRef.current += 1;
  }

  useEffect(() => {
    if (!__DEV__) {
      return;
    }

    const now = Date.now();
    const previous = lastCommitAtRef.current;
    if (previous !== null) {
      const interval = Math.max(0, now - previous);
      totalIntervalRef.current += interval;
      intervalSamplesRef.current += 1;

      if (logInDev && interval <= warnBurstMs && renderCountRef.current > 2) {
        console.debug(
          `[Perf][${componentName}] rapid re-render #${renderCountRef.current} (${interval}ms since last commit)`,
        );
      }
    }
    lastCommitAtRef.current = now;
  });

  const samples = intervalSamplesRef.current;
  return {
    componentName,
    renderCount: renderCountRef.current,
    lastCommitAt: lastCommitAtRef.current,
    averageIntervalMs:
      samples > 0 ? Math.round(totalIntervalRef.current / samples) : null,
  };
}
