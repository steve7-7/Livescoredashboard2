import { useCallback, useEffect, useState } from 'react';
import { SPORT_LANDINGS, type Sport } from '@/app/data/sportsData';

type SportKey = Exclude<Sport, 'all'>;

/**
 * The pin-to-front preference, shared by every surface that orders sports
 * (the dashboard tiles today, the news rail, and anything else that grows
 * one). Storage is the source of truth: writers persist then broadcast a
 * window event, readers seed from storage and subscribe, so two components
 * on the same page reorder together without a context provider.
 */

export const PIN_STORAGE_KEY = 'scorehub.pinned-sports';
export const PIN_EVENT = 'scorehub:pinned-sports-changed';

/** Stored pin order, pruned of anything no longer in the landing config. */
export function readPinnedSports(): SportKey[] {
  try {
    const raw = window.localStorage.getItem(PIN_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = new Set<string>(SPORT_LANDINGS.map((e) => e.key));
    return parsed.filter((k): k is SportKey => typeof k === 'string' && valid.has(k));
  } catch {
    // No storage (SSR, private mode) or corrupt JSON: default order.
    return [];
  }
}

function writePinnedSports(next: SportKey[]): void {
  try {
    window.localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* storage may be unavailable (private mode); pins just don't persist */
  }
  window.dispatchEvent(new CustomEvent(PIN_EVENT, { detail: next }));
}

/** SPORT_LANDINGS reordered so pinned sports lead, newest pin first. */
export function orderSportsWithPins(
  pinned: SportKey[],
): typeof SPORT_LANDINGS {
  if (pinned.length === 0) return SPORT_LANDINGS;
  const front = SPORT_LANDINGS.filter((e) => pinned.includes(e.key)).sort(
    (a, b) => pinned.indexOf(a.key) - pinned.indexOf(b.key),
  );
  return [...front, ...SPORT_LANDINGS.filter((e) => !pinned.includes(e.key))];
}

export function usePinnedSports(): [SportKey[], (key: SportKey) => void] {
  const [pinned, setPinned] = useState<SportKey[]>(readPinnedSports);

  useEffect(() => {
    // Re-read from storage on every broadcast — the event says "something
    // changed", storage says what (and keeps tabs open in sync via 'storage'
    // is unnecessary here; same-page components only).
    const sync = () => setPinned(readPinnedSports());
    window.addEventListener(PIN_EVENT, sync);
    return () => window.removeEventListener(PIN_EVENT, sync);
  }, []);

  const togglePin = useCallback((key: SportKey) => {
    // Read the freshest order (not closure state) so simultaneous toggles
    // from different surfaces never clobber each other.
    const current = readPinnedSports();
    const next = current.includes(key) ? current.filter((k) => k !== key) : [key, ...current];
    writePinnedSports(next);
    setPinned(next);
  }, []);

  return [pinned, togglePin];
}
