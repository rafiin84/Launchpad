import { useEffect, useRef } from 'react';

/**
 * Re-run `refresh` every `intervalMs` while the tab is visible, and right away
 * when the user comes back to the tab or window. Used where another person's
 * change (a founder submitting, an investor reviewing) should show up without a
 * manual reload. Nothing runs while the tab is hidden.
 */
export function useLiveRefresh(refresh: () => void, intervalMs: number, enabled = true): void {
  const latest = useRef(refresh);
  useEffect(() => { latest.current = refresh; }, [refresh]);

  useEffect(() => {
    if (!enabled) return;
    const run = () => { if (document.visibilityState === 'visible') latest.current(); };
    const timer = window.setInterval(run, intervalMs);
    window.addEventListener('focus', run);
    document.addEventListener('visibilitychange', run);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', run);
      document.removeEventListener('visibilitychange', run);
    };
  }, [intervalMs, enabled]);
}
