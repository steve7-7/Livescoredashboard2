import { useEffect, useState } from 'react';

export type ScoreboardInsights = 'both' | 'headlines' | 'predictions' | 'none';
export const SCOREBOARD_INSIGHTS_KEY = 'scorehub.scoreboard.insights';
const normalize = (value: string | null): ScoreboardInsights =>
  value === 'headlines' || value === 'predictions' || value === 'none' ? value : 'both';

/** Desktop-only preference; small-screen news navigation keeps its target. */
export function useScoreboardInsights() {
  const [insights, setInsights] = useState<ScoreboardInsights>(() => {
    try { return normalize(localStorage.getItem(SCOREBOARD_INSIGHTS_KEY)); }
    catch { return 'both'; }
  });
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === SCOREBOARD_INSIGHTS_KEY || event.key === null) setInsights(normalize(event.newValue));
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  const changeInsights = (next: ScoreboardInsights) => {
    setInsights(next);
    try { localStorage.setItem(SCOREBOARD_INSIGHTS_KEY, next); }
    catch { /* The current layout still updates when storage is unavailable. */ }
  };
  return [insights, changeInsights] as const;
}
