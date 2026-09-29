import { useEffect, useState } from 'react';
import { Crest } from '@/app/components/ui/Crest';
import { pinnedMatchKey } from '@/app/hooks/usePinnedMatches';
import { formatKickoffLabel } from '@/app/services/matchTime';
import { ScoreFeedStatus } from './ScoreFeedStatus';
import type { MatchdayModeProps } from './MatchdayMode';

const PAGE_SIZE = 6;
interface Props extends MatchdayModeProps {
  view: 'filtered' | 'pinned';
  setView: (view: 'filtered' | 'pinned') => void;
}

/** Loaded only while Matchday is open; closed boards do no mapping or pagination work. */
export default function MatchdayBoard({ matches, filteredMatches, pins, source, lastChecked, loading, error, onOpenMatch, view, setView }: Props) {
  const [page, setPage] = useState(0);
  const feed = new Map(matches.map((match) => [pinnedMatchKey(match, source), match]));
  const cards = view === 'pinned'
    ? pins.map((pin) => ({ ...pin, match: feed.get(pin.key) }))
    : filteredMatches.map((match) => ({ key: pinnedMatchKey(match, source), homeTeam: match.homeTeam,
      awayTeam: match.awayTeam, league: match.league, match }));
  const pageCount = Math.max(1, Math.ceil(cards.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  useEffect(() => { setPage((current) => Math.min(current, pageCount - 1)); }, [pageCount]);
  const visibleCards = cards.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const sourceLabel = source === 'fallback-demo' ? 'Demo' : source === 'cache' ? 'Cached'
    : source === 'espn-day' ? 'Date view' : source === 'live-streams' ? 'Stream listing' : null;
  const buttonClass = 'min-h-11 rounded-lg border border-border px-4 text-sm font-semibold text-foreground hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40';

  return (<>
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
              <div role="group" aria-label="Matchday match selection" className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={view === 'filtered'} onClick={() => { setView('filtered'); setPage(0); }} className={`${buttonClass} ${view === 'filtered' ? 'bg-accent/15 text-accent' : ''}`}>Filtered matches ({filteredMatches.length})</button>
                <button type="button" aria-pressed={view === 'pinned'} onClick={() => { setView('pinned'); setPage(0); }} className={`${buttonClass} ${view === 'pinned' ? 'bg-accent/15 text-accent' : ''}`}>Pinned matches ({pins.length})</button>
              </div>
              <ScoreFeedStatus source={source} lastChecked={lastChecked} loading={loading} error={error} />
            </div>
          <main aria-label="Matchday scores" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
            {visibleCards.length ? (
              <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {visibleCards.map((card) => {
                  const match = card.match;
                  const status = !match ? 'Not in the current feed' : match.status === 'scheduled' ? 'Upcoming'
                    : match.status === 'final' ? 'Finished' : match.status === 'halftime' ? 'Half time' : 'Live';
                  return (
                    <li key={card.key} className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5">
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                        <span className="min-w-0 break-words text-text-secondary">{card.league}</span>
                        <span className="rounded-full bg-surface px-3 py-1 text-accent">{sourceLabel && match ? `${sourceLabel} · ${status}` : status}</span>
                      </div>
                      <div className="mt-5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                        {(['home', 'away'] as const).map((side) => (
                          <div key={side} className={`flex min-w-0 flex-col items-center gap-2 text-center ${side === 'away' ? 'col-start-3' : ''}`}>
                            {match && <Crest src={side === 'home' ? match.homeLogo : match.awayLogo} alt="" fallback={side === 'home' ? match.homeAbbr : match.awayAbbr} size={40} />}
                            <span className="w-full break-words text-sm font-semibold leading-tight sm:text-base">{side === 'home' ? card.homeTeam : card.awayTeam}</span>
                          </div>
                        ))}
                        <span className="col-start-2 row-start-1 min-w-[4rem] text-center font-mono text-3xl font-black tabular-nums sm:text-4xl">
                          {match && match.status !== 'scheduled' ? `${match.homeScore} – ${match.awayScore}` : 'vs'}
                        </span>
                      </div>
                      <p className="mb-3 mt-4 min-h-5 text-sm text-text-secondary">{match ? (match.status === 'scheduled' ? formatKickoffLabel(match.kickoffAt) ?? match.time : match.time) : 'Return to the dashboard to remove this pin.'}</p>
                      <button type="button" disabled={!match} aria-label={`Open Match Centre: ${card.homeTeam} vs ${card.awayTeam}`}
                        onClick={() => { if (match) { onOpenMatch(match); } }} className={`${buttonClass} w-full`}>Open Match Centre</button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="mx-auto max-w-md rounded-xl border border-dashed border-border p-8 text-center">
                <h3 className="text-lg font-semibold">{view === 'pinned' ? 'No pinned matches yet' : loading ? 'Loading match feed…' : 'No matches in this view'}</h3>
                <p className="mt-2 text-sm text-text-secondary">{view === 'pinned' ? 'Exit Matchday mode and use the pin icon beside a match.' : 'Return to the dashboard to adjust your filters or choose another date.'}</p>
              </div>
            )}
          </main>
          <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-border px-4 py-3 sm:px-6">
            <button type="button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)} className={buttonClass}>Previous</button>
            <p role="status" className="text-center text-xs tabular-nums text-text-secondary">Page {currentPage + 1} of {pageCount} · {cards.length} {cards.length === 1 ? 'match' : 'matches'}</p>
            <button type="button" disabled={currentPage + 1 >= pageCount} onClick={() => setPage(currentPage + 1)} className={buttonClass}>Next</button>
          </footer>
  </>);
}
