import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Radio } from 'lucide-react';
import type { LiveMatch } from '@/app/data/sportsData';
import {
  selectTrendingMatches,
  type TrendingMatch,
  type TrendingSelection,
  type TrendingSport,
} from '@/app/services/trendingMatchFeed';
import { fetchTrendingMatches, type TrendingResult } from '@/app/services/trendingMatches';
import { Crest } from '@/app/components/ui/Crest';

const VERIFIED_FEEDS = new Set(['espn-live', 'api-live', 'allsports-api', 'live-streams', 'sport-highlights-nba']);
const VALID_SPORTS = new Set<TrendingSport>(['soccer', 'basketball', 'football', 'baseball', 'hockey']);
const POLL_MS = 30_000;

interface TrendingMatchTickerProps {
  onMatchClick: (match: LiveMatch) => void;
  /** Existing real scoreboard feed as an alternative if the dedicated API fails. */
  fallbackMatches?: LiveMatch[];
  fallbackSource?: string;
}

function fromScoreboard(match: LiveMatch): TrendingMatch | null {
  if (!VALID_SPORTS.has(match.sport as TrendingSport) || !Number.isSafeInteger(match.id)) return null;
  const homeScore = Number.isFinite(match.homeScore) && match.homeScore >= 0 ? match.homeScore : null;
  const awayScore = Number.isFinite(match.awayScore) && match.awayScore >= 0 ? match.awayScore : null;
  if (match.status !== 'scheduled' && (homeScore === null || awayScore === null)) return null;
  return {
    id: match.id,
    sport: match.sport as TrendingSport,
    league: match.league,
    homeTeam: match.homeTeam,
    awayTeam: match.awayTeam,
    homeAbbr: match.homeAbbr,
    awayAbbr: match.awayAbbr,
    homeLogo: match.homeLogo,
    awayLogo: match.awayLogo,
    homeColor: match.homeColor,
    awayColor: match.awayColor,
    homeScore: match.status === 'scheduled' ? null : homeScore,
    awayScore: match.status === 'scheduled' ? null : awayScore,
    status: match.status,
    time: match.time,
    kickoffAt: match.kickoffAt,
    espnEventId: match.espnEventId == null ? undefined : String(match.espnEventId),
    espnLeagueSlug: match.espnLeagueSlug,
  };
}

function kickoffLabel(match: TrendingMatch): string {
  if (match.status !== 'scheduled') return match.time || (match.status === 'final' ? 'FT' : 'In play');
  if (!match.kickoffAt) return match.time || 'Time TBC';
  const date = new Date(match.kickoffAt);
  if (Number.isNaN(date.getTime())) return match.time || 'Time TBC';
  const time = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return date.toDateString() === new Date().toDateString()
    ? time : `${date.toLocaleDateString(undefined, { weekday: 'short' })} ${time}`;
}

function TickerCard({ match, cached, onOpen, duplicate }: {
  match: TrendingMatch;
  cached: boolean;
  onOpen: (match: TrendingMatch) => void;
  duplicate: boolean;
}) {
  const hasScore = match.homeScore !== null && match.awayScore !== null && match.status !== 'scheduled';
  const clock = kickoffLabel(match);
  const inPlay = match.status === 'live' || match.status === 'halftime';
  const label = cached ? 'Cached' : inPlay ? 'Live' : match.status === 'final' ? 'Final' : 'Upcoming';
  const accessibleScore = hasScore ? `${match.homeScore} to ${match.awayScore}` : 'versus';
  return (
    <button
      type="button"
      onClick={() => onOpen(match)}
      tabIndex={duplicate ? -1 : 0}
      aria-label={`${label} match: ${match.homeTeam} ${accessibleScore} ${match.awayTeam}, ${clock}. Open match details`}
      className="group flex w-[calc(100vw-2rem)] max-w-72 shrink-0 items-center gap-2 rounded-lg border border-white/10 bg-surface/80 px-2.5 py-1.5 text-left transition-colors hover:border-accent/50 hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent sm:w-56 sm:max-w-none"
    >
      <span key={`${match.id}-${match.homeScore}-${match.awayScore}-${clock}`} className="trending-ticker-text min-w-0 flex-1">
        <span className="block truncate text-[10px] font-semibold uppercase tracking-wide text-white/60">{match.league}</span>
        <span className="mt-0.5 flex items-center gap-1 text-xs font-bold text-foreground">
          <Crest src={match.homeLogo} alt={match.homeTeam} fallback={match.homeAbbr} bgColor={match.homeColor} size={18} shape="circle" />
          <span title={match.homeTeam} className="min-w-0 truncate">{match.homeAbbr}</span>
          <span className="shrink-0 tabular-nums text-accent">
            {hasScore ? `${match.homeScore} : ${match.awayScore}` : 'vs'}
          </span>
          <span title={match.awayTeam} className="min-w-0 truncate">{match.awayAbbr}</span>
          <Crest src={match.awayLogo} alt={match.awayTeam} fallback={match.awayAbbr} bgColor={match.awayColor} size={18} shape="circle" />
        </span>
      </span>
      <span className={`flex max-w-20 shrink-0 flex-col items-end gap-0.5 text-[10px] font-bold ${cached ? 'text-yellow-300' : inPlay ? 'text-accent-success' : 'text-white/75'}`}>
        <span key={`${match.id}-${label}`} className="trending-ticker-text inline-flex items-center gap-1 uppercase">
          {inPlay && !cached && <span className="h-1.5 w-1.5 rounded-full bg-accent-success" aria-hidden="true" />}
          {label}
        </span>
        <span key={`${match.id}-${clock}-${match.homeScore}-${match.awayScore}`} className="trending-ticker-text max-w-full truncate tabular-nums">{clock}</span>
      </span>
    </button>
  );
}

/** A seamless, CSS-driven loop; stops on hover/focus and respects reduced motion. */
export function TrendingMatchTicker({
  onMatchClick,
  fallbackMatches = [],
  fallbackSource,
}: TrendingMatchTickerProps) {
  const [result, setResult] = useState<TrendingResult | null>(null);
  const [failed, setFailed] = useState(false);
  // Each pass must be at least one viewport wide so translating by exactly
  // half the track never exposes a blank gap, even with just one real match.
  const [repeatCount, setRepeatCount] = useState(0);
  const viewportRef = useRef<HTMLDivElement>(null);
  const groupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    let controller: AbortController | null = null;
    const refresh = async () => {
      if (document.hidden) return;
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const feed = await fetchTrendingMatches(request.signal);
        if (alive && !request.signal.aborted) { setResult(feed); setFailed(false); }
      } catch {
        if (alive && !request.signal.aborted) { setResult(null); setFailed(true); }
      }
    };
    void refresh();
    const interval = window.setInterval(() => { void refresh(); }, POLL_MS);
    const onVisible = () => { if (!document.hidden) void refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      controller?.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const backup = useMemo(() => {
    if (!fallbackSource || !VERIFIED_FEEDS.has(fallbackSource)) return null;
    const rows = fallbackMatches.map(fromScoreboard).filter((m): m is TrendingMatch => m !== null);
    return selectTrendingMatches([rows]);
  }, [fallbackMatches, fallbackSource]);

  const useBackup = (!result || result.matches.length === 0 || result.source === 'cached')
    && (backup?.matches.length ?? 0) > 0;
  const matches = useBackup ? backup!.matches : result?.matches ?? [];
  const selection: TrendingSelection = useBackup ? backup!.selection : result?.selection ?? 'empty';
  const cached = !useBackup && result?.source === 'cached';

  useEffect(() => {
    const viewport = viewportRef.current;
    const group = groupRef.current;
    if (!viewport || !group) { setRepeatCount(0); return; }
    const measure = () => {
      const width = group.scrollWidth;
      const viewportWidth = viewport.clientWidth;
      setRepeatCount(width > 0 && viewportWidth > 0
        ? Math.max(1, Math.ceil(viewportWidth / width)) : 0);
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure);
      observer.observe(viewport);
      observer.observe(group);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [matches]);

  const repeats = Array.from({ length: Math.max(1, repeatCount) }, (_, index) => index);

  const onOpen = (match: TrendingMatch) => onMatchClick({
    ...match,
    homeScore: match.homeScore ?? 0,
    awayScore: match.awayScore ?? 0,
    homeColor: '#64748b',
    awayColor: '#64748b',
  });
  const heading = cached ? 'Cached match pulse' : selection === 'live' ? 'Trending matches'
    : selection === 'upcoming' ? 'Coming up' : 'Recent results';
  const title = matches.length ? heading : 'Match pulse';
  const caption = cached ? 'Cached ESPN scores'
    : selection === 'live' && matches.length ? 'Live games first · ranked by score and match time'
      : 'Provider-backed scores and fixtures';
  const emptyMessage = failed ? 'Match feed unavailable right now.'
    : result ? 'No verified matches to feature right now.' : 'Checking the latest matches…';

  return (
    <section aria-labelledby="trending-ticker-heading" className="sticky top-16 z-40 border-b border-white/10 bg-background-deep sm:relative sm:top-auto sm:z-10">
      <div className="mx-auto max-w-7xl px-4 py-2 sm:px-6">
        {matches.length > 0 ? (
          <>
            <div className="mb-1.5 flex min-w-0 flex-col items-start gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4 sm:gap-y-1">
              <div className="flex items-center gap-2">
                <Radio className={`h-4 w-4 ${cached ? 'text-yellow-300' : 'text-accent-success'}`} aria-hidden="true" />
                <h2 key={title} id="trending-ticker-heading" className="trending-ticker-text font-display text-sm font-semibold uppercase tracking-wide text-white">
                  {title}
                </h2>
                {useBackup && <span className="trending-ticker-text text-[10px] font-medium text-white/60">Scoreboard feed</span>}
              </div>
              <span key={caption} className="trending-ticker-text max-w-full break-words text-[11px] text-white/60 sm:text-right">
                {caption}
              </span>
            </div>
            <div role="region" aria-label="Match pulse ticker" ref={viewportRef} className="trending-ticker-viewport min-w-0 max-w-full touch-pan-x overscroll-x-contain overflow-x-auto" tabIndex={0}>
              <div
                data-testid="trending-ticker-track"
                className={`trending-ticker-track flex w-max ${repeatCount > 0 ? 'trending-ticker-scrolling' : ''}`}
                style={{ '--ticker-duration': `${Math.max(24, repeats.length * matches.length * 7)}s` } as React.CSSProperties}
              >
                <div className="flex shrink-0" data-testid="trending-ticker-loop">
                  {repeats.map((index) => (
                    <div
                      key={index}
                      ref={index === 0 ? groupRef : undefined}
                      data-testid={index === 0 ? 'trending-ticker-group' : 'trending-ticker-extra'}
                      className={`flex shrink-0 gap-2.5 pr-2.5 ${index > 0 ? 'trending-ticker-duplicate' : ''}`}
                      aria-hidden={index > 0 ? true : undefined}
                    >
                      {matches.map((match) => <TickerCard key={`${match.sport}-${match.id}`} match={match} cached={cached} onOpen={onOpen} duplicate={index > 0} />)}
                    </div>
                  ))}
                </div>
                {repeatCount > 0 && (
                  <div className="trending-ticker-duplicate flex shrink-0" aria-hidden="true" data-testid="trending-ticker-copy">
                    {repeats.map((index) => (
                      <div key={index} className="flex shrink-0 gap-2.5 pr-2.5">
                        {matches.map((match) => <TickerCard key={`${match.sport}-${match.id}`} match={match} cached={cached} onOpen={onOpen} duplicate />)}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          // Nothing to scroll: one compact row instead of a stacked heading +
          // caption + status, so an unavailable feed never owns the viewport.
          <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1">
            <div className="flex items-center gap-2">
              <Radio className={`h-4 w-4 ${cached ? 'text-yellow-300' : 'text-accent-success'}`} aria-hidden="true" />
              <h2 key={title} id="trending-ticker-heading" className="trending-ticker-text font-display text-sm font-semibold uppercase tracking-wide text-white">
                {title}
              </h2>
              {useBackup && <span className="trending-ticker-text text-[10px] font-medium text-white/60">Scoreboard feed</span>}
            </div>
            <div role="status" className="ml-auto flex min-w-0 flex-wrap items-center gap-2 text-xs text-white/75">
              <span key={emptyMessage} className="trending-ticker-text">{emptyMessage}</span>
              {(failed || result) && <Link to="/matches" className="trending-ticker-text font-semibold text-accent hover:underline">Open Match Center <ArrowRight className="inline h-3 w-3" aria-hidden="true" /></Link>}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export default TrendingMatchTicker;
