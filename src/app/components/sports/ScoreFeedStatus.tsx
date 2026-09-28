import { useEffect, useState } from 'react';
import { Clock3 } from 'lucide-react';

interface Props {
  source?: string;
  lastChecked?: number | null;
  loading?: boolean;
  error?: string | null;
}

export function feedAge(timestamp: number | null | undefined, now: number): string | null {
  if (timestamp == null || !Number.isFinite(timestamp) || timestamp <= 0 || timestamp > now + 5_000) return null;
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1_000));
  if (seconds < 15) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}

/** A successful client feed load is not necessarily a new provider score. */
export function ScoreFeedStatus({ source, lastChecked, loading = false, error }: Props) {
  const [now, setNow] = useState(Date.now);
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const connection = () => { setOnline(navigator.onLine !== false); tick(); };
    const timer = window.setInterval(() => { if (document.visibilityState !== 'hidden') tick(); }, 15_000);
    window.addEventListener('online', connection);
    window.addEventListener('offline', connection);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', connection);
      window.removeEventListener('offline', connection);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  const age = feedAge(lastChecked, Math.max(now, Date.now()));
  const liveSource = ['api-live', 'espn-live', 'allsports-api', 'sport-highlights-nba', 'live-streams'].includes(source ?? '');
  const delayed = liveSource && (Boolean(error) || (age != null && now - lastChecked! > 90_000));
  const label = source === 'fallback-demo' ? 'Demo results · not live'
    : source === 'espn-day' ? (loading ? 'Loading selected date · auto-refresh off' : 'Selected date · auto-refresh off')
    : source === 'cache' ? 'Cached results · waiting for a live feed'
    : !online ? 'Browser offline · scores may be out of date'
    : loading || source === 'loading' ? 'Checking score feed…'
    : delayed ? 'Live refresh delayed — showing the last loaded scores.'
    : liveSource ? 'Auto-refresh · every 30s' : 'Feed status unavailable';
  const warning = delayed || !online || source === 'cache' || source === 'fallback-demo';
  const showAge = liveSource && age != null;
  return (
    <div aria-label="Score feed freshness" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary">
      <span role="status" className={`inline-flex items-center gap-1.5 ${warning ? 'text-amber-300' : ''}`}>
        <Clock3 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />{label}
      </span>
      {showAge && <span title="Time of the last successful feed load. Providers may cache scores; this is not the time of the last scoring event.">
        Feed checked <time dateTime={new Date(lastChecked!).toISOString()}>{age}</time>
      </span>}
      {liveSource && !showAge && <span>Last successful check unknown</span>}
    </div>
  );
}
