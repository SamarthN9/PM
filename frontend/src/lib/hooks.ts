import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiClientError } from '../api/client';
import { candidateApi } from '../api/proctorx';
import type { LeaveState } from '../types/api';

export function errorText(err: unknown, fallback: string): string {
  return err instanceof ApiClientError ? err.message : fallback;
}

/** Loads data, then keeps it fresh while the page is visible. A failed refresh keeps the last good data. */
export function useLiveData<T>(load: () => Promise<T>, refreshMs = 15_000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const next = await load();
      if (ticket === latest.current) {
        setData(next);
        setError(null);
      }
    } catch (err) {
      if (ticket === latest.current) setError(errorText(err, 'This page could not be loaded. Please try again.'));
    }
  }, [load]);

  useEffect(() => {
    void reload();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void reload();
    }, refreshMs);
    return () => {
      window.clearInterval(timer);
      latest.current++;
    };
  }, [reload, refreshMs]);

  return { data, error, reload };
}

/** Ticks once a second and returns the server's time, so a wrong clock on the computer does no harm. */
export function useServerNow(serverTime: string | undefined): number {
  const [, tick] = useState(0);
  const offset = useRef(0);
  const seen = useRef<string | undefined>(undefined);
  if (serverTime && serverTime !== seen.current) {
    seen.current = serverTime;
    offset.current = new Date(serverTime).getTime() - Date.now();
  }
  useEffect(() => {
    const timer = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return Date.now() + offset.current;
}

// True only for the first exam page shown after the candidate pressed refresh.
let justRefreshed =
  (performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload';

/** Whether an exam already in progress was opened again, other than by refreshing the page. */
export function wasReopened(): boolean {
  const reopened = !justRefreshed;
  justRefreshed = false;
  return reopened;
}

const BLUR_SETTLE_MS = 300;

async function sendEvent(
  attemptId: string,
  type: 'FOCUS_LOSS' | 'TAB_SWITCH' | 'FOCUS_REGAIN',
  metadata: Record<string, unknown>
): Promise<LeaveState | null> {
  // The same id is used for each retry, so the server counts the event once.
  const id = globalThis.crypto?.randomUUID?.() ?? `evt-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return (await candidateApi.recordIntegrityEvent(attemptId, type, id, metadata)).leaving ?? null;
    } catch (err) {
      const worthRetrying = !(err instanceof ApiClientError) || err.status === 0 || err.status >= 500;
      if (!worthRetrying) return null;
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  return null;
}

/**
 * Notes each time the candidate leaves the exam, exactly once per absence.
 *
 * Switching tabs makes a browser fire both "blur" and "visibilitychange". Counting both would
 * flag an honest candidate after two slips instead of three, so one absence is one event.
 *
 * Refreshing the page is not leaving it, so unloading is ignored. Closing the exam and opening it
 * again later (`reopened`) is noted once, on return.
 */
export function useLeaveNotice(
  attemptId: string | null,
  { reopened = false, initial = null, onLocked }: { reopened?: boolean; initial?: LeaveState | null; onLocked?: () => void } = {}
) {
  const [leftWindow, setLeftWindow] = useState(false);
  const [leaving, setLeaving] = useState<LeaveState | null>(initial);
  const leavingRef = useRef(initial);
  const onLockedRef = useRef(onLocked);
  onLockedRef.current = onLocked;

  // The server counts. This only shows its answer, and opens the locked page when it locks the exam.
  const report = useCallback(
    async (type: 'FOCUS_LOSS' | 'TAB_SWITCH', metadata: Record<string, unknown>) => {
      setLeftWindow(true);
      const state = await sendEvent(attemptId!, type, metadata);
      if (!state) return;
      const justLocked = state.reviewRequested && !leavingRef.current?.reviewRequested;
      leavingRef.current = state;
      setLeaving(state);
      if (justLocked) onLockedRef.current?.();
    },
    [attemptId]
  );
  const reopenNoted = useRef(false);

  useEffect(() => {
    if (!attemptId || !reopened || reopenNoted.current) return;
    reopenNoted.current = true;
    void report('TAB_SWITCH', { source: 'browser', reopened: true });
  }, [attemptId, reopened, report]);

  useEffect(() => {
    if (!attemptId) return;
    let unloading = false;
    let awaySince: number | null = null;
    let blurTimer: number | undefined;

    const leave = (type: 'FOCUS_LOSS' | 'TAB_SWITCH') => {
      window.clearTimeout(blurTimer);
      blurTimer = undefined;
      if (awaySince !== null || unloading) return;
      awaySince = Date.now();
      void report(type, { source: 'browser' });
    };
    const comeBack = () => {
      if (blurTimer !== undefined) leave('FOCUS_LOSS');
      if (awaySince === null) return;
      const awaySeconds = Math.round((Date.now() - awaySince) / 1000);
      awaySince = null;
      void sendEvent(attemptId, 'FOCUS_REGAIN', { source: 'browser', awaySeconds });
    };
    const onBlur = () => {
      if (awaySince !== null || blurTimer !== undefined) return;
      // Wait briefly: if the tab is also hidden, this is one tab switch and not two events.
      blurTimer = window.setTimeout(() => leave('FOCUS_LOSS'), BLUR_SETTLE_MS);
    };
    const onVisibility = () => (document.visibilityState === 'hidden' ? leave('TAB_SWITCH') : comeBack());

    // Fires before the final "hidden" of a refresh. A page restored from history starts noting again.
    const onPageHide = () => {
      unloading = true;
    };
    const onPageShow = () => {
      unloading = false;
    };

    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', comeBack);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(blurTimer);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', comeBack);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [attemptId, report]);

  return { leftWindow, leaving, dismiss: useCallback(() => setLeftWindow(false), []) };
}
