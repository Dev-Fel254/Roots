import { useEffect, useRef } from 'react';

/**
 * Periodically triggers `callback` in the background while the browser tab is visible,
 * and immediately when the user switches back to the tab, providing near-realtime sync
 * across family members without WebSocket overhead on serverless hosts.
 */
export function useAutoRefresh(
  callback: () => void | Promise<void>,
  enabled = true,
  intervalMs = 12000
): void {
  const savedCallback = useRef(callback);

  useEffect(() => {
    savedCallback.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled) return;

    const run = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void savedCallback.current();
    };

    const timer = window.setInterval(run, intervalMs);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void savedCallback.current();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', run);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', run);
    };
  }, [enabled, intervalMs]);
}
