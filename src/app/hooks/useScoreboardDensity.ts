import { useEffect, useState } from 'react';

export type ScoreboardDensity = 'compact' | 'comfortable';
export const SCOREBOARD_DENSITY_KEY = 'scorehub.scoreboard.density';
const normalize = (value: string | null): ScoreboardDensity => value === 'comfortable' ? 'comfortable' : 'compact';

export function useScoreboardDensity() {
  const [density, setDensity] = useState<ScoreboardDensity>(() => {
    try { return normalize(localStorage.getItem(SCOREBOARD_DENSITY_KEY)); }
    catch { return 'compact'; }
  });
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === SCOREBOARD_DENSITY_KEY || event.key === null) setDensity(normalize(event.newValue));
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  const changeDensity = (next: ScoreboardDensity) => {
    setDensity(next);
    try { localStorage.setItem(SCOREBOARD_DENSITY_KEY, next); }
    catch { /* A blocked/full store should not disable layout controls. */ }
  };
  return [density, changeDensity] as const;
}
