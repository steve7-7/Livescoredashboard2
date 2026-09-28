import { useEffect, useState } from 'react';

export type ScoreboardGrouping = 'country' | 'league' | 'flat';
export const SCOREBOARD_GROUPING_KEY = 'scorehub.scoreboard.grouping';
const normalize = (value: string | null): ScoreboardGrouping => value === 'league' || value === 'flat' ? value : 'country';

export function useScoreboardGrouping() {
  const [grouping, setGrouping] = useState<ScoreboardGrouping>(() => {
    try { return normalize(localStorage.getItem(SCOREBOARD_GROUPING_KEY)); }
    catch { return 'country'; }
  });
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === SCOREBOARD_GROUPING_KEY || event.key === null) setGrouping(normalize(event.newValue));
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  const changeGrouping = (next: ScoreboardGrouping) => {
    setGrouping(next);
    try { localStorage.setItem(SCOREBOARD_GROUPING_KEY, next); }
    catch { /* Remain usable when browser storage is blocked. */ }
  };
  return [grouping, changeGrouping] as const;
}
