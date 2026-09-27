import { useEffect, useRef, useState } from 'react';

/** How long a refreshed score stays highlighted. */
const FLASH_MS = 4000;

/**
 * True for a few seconds after the score pair moves between board refreshes
 * (~30s). Mounting, filter changes and no-change refreshes never flash —
 * only a real score change does.
 */
export function useScoreFlash(homeScore: number, awayScore: number): boolean {
  const previous = useRef<{ home: number; away: number } | null>(null);
  const [flashing, setFlashing] = useState(false);

  useEffect(() => {
    const next = { home: homeScore, away: awayScore };
    const prev = previous.current;
    previous.current = next;
    if (!prev || (prev.home === next.home && prev.away === next.away)) return undefined;
    setFlashing(true);
    const timer = setTimeout(() => setFlashing(false), FLASH_MS);
    return () => clearTimeout(timer);
  }, [homeScore, awayScore]);

  return flashing;
}

export default useScoreFlash;
