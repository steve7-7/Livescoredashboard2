import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { relativeKickoffLabel } from '../../services/matchTime';

/**
 * Minutes-to-kick-off, re-read once a minute while the element is mounted.
 *
 * Only future kick-offs render: `relativeKickoffLabel` answers "Kicking off"
 * for anything already started, and a countdown saying that next to a finished
 * result would be worse than no countdown at all. An ISO timestamp is required
 * — the app stores instants, so re-parsing a display string (as some tip-card
 * components do) would invent a date whenever the month rolled over.
 */
export function KickoffCountdown({ iso, className = '' }: { iso: string | undefined; className?: string }) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const label = relativeKickoffLabel(iso, nowMs);
  if (!label || !label.startsWith('in ')) return null;

  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-medium text-accent ${className}`}
    >
      <Clock className="h-3 w-3" aria-hidden="true" />
      {label}
    </span>
  );
}

export default KickoffCountdown;
