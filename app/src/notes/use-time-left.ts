import { useEffect, useMemo, useState } from 'react';

import type { NotesStore, TimeLeft } from './store';

const HOUR = 3_600_000;

/**
 * What each chunk of a temporal leaf has left (see timeLeft in the store);
 * null for any other leaf. Worked out again when the leaf is made temporal or
 * not, when the days are set, every hour, and whenever `signal` is another:
 * give it what the caller already has of the leaf's cards.
 */
export function useTimeLeft(
  store: NotesStore,
  leafId: string,
  signal: unknown
): Map<string, TimeLeft> | null {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const again = () => setTick((n) => n + 1);
    const leaf = store.leaves.get(leafId);
    leaf?.observe(again);
    store.prefs.observe(again);
    const hourly = setInterval(again, HOUR);
    return () => {
      leaf?.unobserve(again);
      store.prefs.unobserve(again);
      clearInterval(hourly);
    };
  }, [store, leafId]);
  return useMemo(
    () => store.timeLeft(leafId),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tick and signal say when
    [store, leafId, tick, signal]
  );
}

/** How faint a section is drawn for the time it has left: never unreadable. */
export const fadeOf = (time: TimeLeft | undefined): number =>
  time ? 0.35 + 0.65 * time.left : 1;
