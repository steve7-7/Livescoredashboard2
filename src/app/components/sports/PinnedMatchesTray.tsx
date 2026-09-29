import { Pin, X } from 'lucide-react';
import type { LiveMatch } from '@/app/data/sportsData';
import { MAX_PINNED_MATCHES, pinnedMatchKey, type MatchPin } from '@/app/hooks/usePinnedMatches';
import { Crest } from '@/app/components/ui/Crest';
import { formatKickoffLabel } from '@/app/services/matchTime';

interface Props {
  pins: MatchPin[];
  matches: LiveMatch[];
  source?: string;
  onOpen: (match: LiveMatch) => void;
  onRemove: (key: string) => void;
  onClear: () => void;
}

export function PinnedMatchesTray({ pins, matches, source, onOpen, onRemove, onClear }: Props) {
  const feed = new Map(matches.map((match) => [pinnedMatchKey(match, source), match]));
  const sourceLabel = source === 'loading' ? 'Refreshing' : source === 'fallback-demo' ? 'Demo' : source === 'cache' ? 'Cached'
    : source === 'espn-day' ? 'Date view' : source === 'live-streams' ? 'Stream listing' : null;
  return (
    <section aria-labelledby="pinned-matches-heading" className="mb-5 rounded-xl border border-border bg-surface/40 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Pin aria-hidden="true" className="h-4 w-4 text-accent" />
          <h3 id="pinned-matches-heading" className="text-sm font-bold text-foreground">Pinned matches</h3>
          <span className="rounded-full bg-accent/10 px-2 py-1 text-xs tabular-nums text-accent" aria-label={`${pins.length} of ${MAX_PINNED_MATCHES} matches pinned`}>{pins.length}/{MAX_PINNED_MATCHES}</span>
        </div>
        {pins.length > 0 && <button type="button" onClick={onClear} className="min-h-11 rounded-lg px-3 text-xs text-text-secondary hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">Clear pins</button>}
      </div>
      <p className="mt-1 text-xs text-text-secondary" role="status">
        {pins.length === MAX_PINNED_MATCHES ? 'Tray full — unpin a match to add another.'
          : pins.length ? 'Independent of filters. Temporary pins for this page session.'
            : 'Use the pin beside a match to keep it here. Up to four matches, without following their teams.'}
      </p>
      {pins.length > 0 && <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {pins.map((pin) => {
          const match = feed.get(pin.key);
          const name = `${pin.homeTeam} vs ${pin.awayTeam}`;
          const state = !match ? 'Not in the current feed' : sourceLabel ?? (match.status === 'scheduled' ? 'Upcoming'
            : match.status === 'final' ? 'Finished' : match.status === 'halftime' ? 'Half time' : 'Live');
          return (
            <li key={pin.key} className="min-w-0 rounded-lg border border-border bg-card" data-testid="pinned-match-card">
              <div className="flex items-center justify-between gap-2 border-b border-border px-3">
                <span className={`text-[11px] font-semibold ${match?.status === 'live' && !sourceLabel ? 'text-accent-success' : 'text-text-secondary'}`}>{state}</span>
                <button type="button" aria-label={`Unpin ${name}`} onClick={() => onRemove(pin.key)}
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-text-secondary hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"><X aria-hidden="true" className="h-4 w-4" /></button>
              </div>
              <button type="button" disabled={!match} aria-label={`Open pinned match: ${name}`} onClick={() => match && onOpen(match)}
                className="block w-full rounded-b-lg p-3 text-left hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60">
                <span className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1 py-2">
                  {(['home', 'away'] as const).map((side) => <span key={side} className={`flex min-w-0 flex-col items-center gap-1.5 text-center ${side === 'away' ? 'col-start-3' : ''}`}>
                    {match && <Crest src={side === 'home' ? match.homeLogo : match.awayLogo} alt="" fallback={side === 'home' ? match.homeAbbr : match.awayAbbr} size={32} />}
                    <span className="w-full break-words text-xs font-semibold leading-tight text-foreground">{side === 'home' ? pin.homeTeam : pin.awayTeam}</span>
                  </span>)}
                  <span className="col-start-2 row-start-1 min-w-[3.25rem] text-center font-mono text-lg font-black tabular-nums text-foreground">
                    {match && match.status !== 'scheduled' ? `${match.homeScore}–${match.awayScore}` : 'vs'}
                  </span>
                </span>
                <span className="block truncate text-[11px] text-text-secondary">{pin.league}</span>
                {match && <span className="mt-1 block truncate text-xs text-text-secondary">{match.status === 'scheduled' ? (formatKickoffLabel(match.kickoffAt) ?? match.time ?? 'Kickoff to be confirmed') : match.time}</span>}
              </button>
            </li>
          );
        })}
      </ul>}
    </section>
  );
}
