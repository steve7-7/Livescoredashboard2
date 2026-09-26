import { useCallback, useEffect, useState } from 'react';

/** Browser preference for leagues that should remain one-tap filters. */
export const PINNED_LEAGUES_STORAGE_KEY = 'scorehub.pinned-leagues';
export const PINNED_LEAGUES_EVENT = 'scorehub:pinned-leagues-changed';

export function readPinnedLeagues(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PINNED_LEAGUES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const seen = new Set<string>();
    return parsed.flatMap((value) => {
      if (typeof value !== 'string') return [];
      const league = value.trim();
      const key = league.toLocaleLowerCase();
      if (!league || seen.has(key)) return [];
      seen.add(key);
      return [league];
    });
  } catch {
    // Storage can be unavailable in private browsing or contain invalid JSON.
    return [];
  }
}

function writePinnedLeagues(next: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PINNED_LEAGUES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* Pins remain usable for this render if browser storage is unavailable. */
  }
  window.dispatchEvent(new CustomEvent(PINNED_LEAGUES_EVENT, { detail: next }));
}

export function usePinnedLeagues(): [string[], (league: string) => void] {
  const [pinned, setPinned] = useState<string[]>(readPinnedLeagues);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => setPinned(readPinnedLeagues());
    window.addEventListener(PINNED_LEAGUES_EVENT, sync);
    return () => window.removeEventListener(PINNED_LEAGUES_EVENT, sync);
  }, []);

  const togglePin = useCallback((value: string) => {
    const league = value.trim();
    if (!league) return;
    const current = readPinnedLeagues();
    const existing = current.find((pinnedLeague) => pinnedLeague.toLocaleLowerCase() === league.toLocaleLowerCase());
    const next = existing
      ? current.filter((pinnedLeague) => pinnedLeague.toLocaleLowerCase() !== league.toLocaleLowerCase())
      : [league, ...current];
    writePinnedLeagues(next);
    setPinned(next);
  }, []);

  return [pinned, togglePin];
}
