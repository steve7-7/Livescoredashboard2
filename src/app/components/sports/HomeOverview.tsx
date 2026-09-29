import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Activity, ArrowRight, CheckCircle2, ChevronDown, Clock3, Radio, Star } from 'lucide-react';
import type { LiveMatch } from '@/app/data/sportsData';
import { matchInvolvesFavorite, nextFavoritesForMatch } from '@/app/services/matchAlerts';
import { matchProgressPercent } from '@/app/services/matchTime';
import { useFavoriteTeams } from '@/app/hooks/useFavoriteTeams';
import { CompactScoreRow, MiniLogo } from './CompactScoreRow';
import { PopularLeagueCards } from './PopularLeagueCards';

interface HomeOverviewProps {
  matches: LiveMatch[];
  source: string;
  onMatchClick: (match: LiveMatch) => void;
}

const isInPlay = (match: LiveMatch) => match.status === 'live' || match.status === 'halftime';

/** Soonest kickoff first; matches with no kickoff sort last. */
function byKickoffAsc(a: LiveMatch, b: LiveMatch): number {
  const aTime = a.kickoffAt ? new Date(a.kickoffAt).getTime() : Number.POSITIVE_INFINITY;
  const bTime = b.kickoffAt ? new Date(b.kickoffAt).getTime() : Number.POSITIVE_INFINITY;
  return aTime - bTime;
}

/** Most recently kicked off first. */
function byKickoffDesc(a: LiveMatch, b: LiveMatch): number {
  const aTime = a.kickoffAt ? new Date(a.kickoffAt).getTime() : 0;
  const bTime = b.kickoffAt ? new Date(b.kickoffAt).getTime() : 0;
  return bTime - aTime;
}

/** Rows shown per panel before "Show all"; the full board is a click away. */
const VISIBLE_ROWS = 3;
/** With a hero on top, the live panel shows two rows before expanding. */
const LIVE_COLLAPSED_ROWS = 2;

type PanelKey = 'live' | 'upcoming' | 'finished';

/** Per-state header identity: icon, tone, card top border. */
const PANEL_STATE: Record<PanelKey, {
  Icon: React.ComponentType<{ className?: string }>;
  tone: string;
  borderTone: string;
  countTone: string;
}> = {
  live: {
    Icon: Activity,
    tone: 'text-accent-success',
    borderTone: 'border-t-accent-success/70',
    countTone: 'bg-accent-success/10 text-accent-success',
  },
  upcoming: {
    Icon: Clock3,
    tone: 'text-accent',
    borderTone: 'border-t-accent/60',
    countTone: 'bg-accent/10 text-accent',
  },
  finished: {
    Icon: CheckCircle2,
    tone: 'text-text-tertiary',
    borderTone: 'border-t-white/20',
    countTone: 'bg-white/5 text-text-tertiary',
  },
};

/**
 * The most watchable live match: most combined scoring, tie-broken by the
 * most elapsed football clock. Purely editorial and derived from the feed —
 * no invented data.
 */
function pickFeaturedMatch(live: LiveMatch[]): LiveMatch | null {
  if (live.length === 0) return null;
  return [...live].sort((a, b) => {
    const totalA = a.homeScore + a.awayScore;
    const totalB = b.homeScore + b.awayScore;
    if (totalB !== totalA) return totalB - totalA;
    const progA = matchProgressPercent(a.minute ?? a.time) ?? 0;
    const progB = matchProgressPercent(b.minute ?? b.time) ?? 0;
    return progB - progA;
  })[0];
}

/**
 * The homepage's match snapshot: Live | Upcoming | Finished panels of the
 * shared match row cards. The Live panel opens with a featured-match hero;
 * every panel has a state-colored header, a "Show all" expander, and — on
 * phones — the three collapse into one tabbed panel. The section id
 * `match-snapshot` is what the hero's "Explore live matches" button jumps to.
 */
export function HomeOverview({ matches, source, onMatchClick }: HomeOverviewProps) {
  const { favorites, replaceFavorites } = useFavoriteTeams();
  const demo = source === 'fallback-demo';
  const cached = source === 'cache';
  const checking = source === 'loading';
  const sourceBadge = demo ? ('demo' as const) : cached ? ('cached' as const) : undefined;

  // Wall clock for the relative kickoff countdowns ("in 2h 15m") — refreshed
  // once a minute so the chips age in place without a re-fetch.
  const [nowTs, setNowTs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowTs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Phone layout: one panel at a time behind segmented tabs (lg+ shows all).
  const [activePanel, setActivePanel] = useState<PanelKey>('live');
  const [expanded, setExpanded] = useState<Record<PanelKey, boolean>>({
    live: false,
    upcoming: false,
    finished: false,
  });
  const toggleExpanded = (key: PanelKey) =>
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));

  /** Starring a row follows/unfollows both teams of the match. */
  const toggleFavorite = (match: LiveMatch) => {
    replaceFavorites(nextFavoritesForMatch(favorites, match));
  };

  const liveAll = useMemo(() => matches.filter(isInPlay), [matches]);
  const featured = useMemo(() => pickFeaturedMatch(liveAll), [liveAll]);
  const liveRows = useMemo(
    () => (featured ? liveAll.filter((match) => match !== featured) : liveAll),
    [liveAll, featured],
  );
  const upcomingAll = useMemo(
    () => matches.filter((match) => match.status === 'scheduled').sort(byKickoffAsc),
    [matches],
  );
  const finishedAll = useMemo(
    () => matches.filter((match) => match.status === 'final').sort(byKickoffDesc),
    [matches],
  );
  const nothingAtAll = liveAll.length === 0 && upcomingAll.length === 0 && finishedAll.length === 0;

  const panels: {
    key: PanelKey;
    title: string;
    total: number;
    empty: string;
    live: boolean;
    rows: LiveMatch[];
    collapsedRows: number;
  }[] = [
    {
      key: 'live',
      title: 'Live Now',
      total: liveAll.length,
      empty: 'No matches in play right now',
      live: true,
      rows: liveRows,
      collapsedRows: featured ? LIVE_COLLAPSED_ROWS : VISIBLE_ROWS,
    },
    {
      key: 'upcoming',
      title: 'Upcoming',
      total: upcomingAll.length,
      empty: 'No upcoming fixtures',
      live: false,
      rows: upcomingAll,
      collapsedRows: VISIBLE_ROWS,
    },
    {
      key: 'finished',
      title: 'Finished',
      total: finishedAll.length,
      empty: 'No finished matches yet',
      live: false,
      rows: finishedAll,
      collapsedRows: VISIBLE_ROWS,
    },
  ];

  return (
    <section id="match-snapshot" aria-label="Latest matches and headlines" className="scroll-mt-24">
      <div className="mx-auto max-w-7xl border-b border-white/10 px-4 py-10 sm:px-6 lg:py-12">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Radio className="h-5 w-5 text-accent-success" aria-hidden="true" />
            <h2 className="font-display text-2xl font-semibold uppercase tracking-wide text-foreground">Live matches</h2>
          </div>
          {(demo || cached) && (
            <span className="rounded-full border border-yellow-500/30 bg-yellow-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-yellow-300">
              {demo ? 'Demo scores' : 'Cached scores'}
            </span>
          )}
        </div>

        {/* League shortcuts ride directly under the section header, in the
            same card chrome as the match panels below. */}
        <PopularLeagueCards matches={matches} />

        {checking && nothingAtAll ? (
          <div role="status" aria-label="Checking matches" className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="space-y-1.5 rounded-xl border border-border bg-card p-3">
                <div className="h-14 animate-pulse rounded-lg bg-white/5" />
                <div className="h-14 animate-pulse rounded-lg bg-white/5" />
              </div>
            ))}
          </div>
        ) : nothingAtAll ? (
          <div className="flex min-h-44 flex-col items-center justify-center rounded-xl border border-border bg-card px-5 py-8 text-center">
            <Radio className="h-7 w-7 text-text-tertiary" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-foreground">No matches in play right now</p>
            <p className="mt-1 text-xs leading-5 text-text-tertiary">Upcoming fixtures and recent results are in Match Center.</p>
          </div>
        ) : (
          <>
            {/* Phone segmented control: one panel at a time. */}
            <div
              role="tablist"
              aria-label="Match status panels"
              className="mb-4 grid grid-cols-3 gap-1 rounded-lg border border-border bg-background p-1 lg:hidden"
            >
              {panels.map((panel) => {
                const active = activePanel === panel.key;
                const { Icon, tone } = PANEL_STATE[panel.key];
                return (
                  <button
                    key={panel.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActivePanel(panel.key)}
                    className={`flex min-h-11 items-center justify-center gap-1.5 rounded-md px-1 text-[11px] font-bold uppercase tracking-wide transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
                      active ? 'bg-accent/15 text-accent' : 'text-text-secondary hover:bg-white/5'
                    }`}
                  >
                    <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? '' : tone}`} aria-hidden="true" />
                    <span className="min-w-0 truncate">{panel.title.split(' ')[0]}</span>
                    <span className={`shrink-0 rounded-full px-1.5 text-[9px] tabular-nums ${panel.total > 0 ? 'bg-white/10 text-foreground' : 'text-text-tertiary'}`}>
                      {panel.total}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* The live panel is the star: a wider first column on lg+. */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.2fr_1fr_1fr]">
              {panels.map((panel) => {
                const { Icon, tone, borderTone, countTone } = PANEL_STATE[panel.key];
                const isExpanded = expanded[panel.key];
                const visibleRows = isExpanded ? panel.rows : panel.rows.slice(0, panel.collapsedRows);
                // The toggle lives whenever the feed holds more than the
                // collapsed view shows — the label carries the count.
                const hasMore = panel.rows.length > panel.collapsedRows;
                const active = activePanel === panel.key;
                return (
                  <div
                    key={panel.key}
                    className={`overflow-hidden rounded-xl border border-border border-t-2 bg-card ${borderTone} ${active ? 'block' : 'hidden'} lg:block`}
                  >
                    <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2.5">
                      {panel.live && (
                        <span className="h-2 w-2 animate-pulse rounded-full bg-accent-success" aria-hidden="true" />
                      )}
                      <Icon className={`h-3.5 w-3.5 shrink-0 ${tone}`} aria-hidden="true" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">{panel.title}</h3>
                      <span className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${countTone}`}>
                        {panel.total} {panel.total === 1 ? 'match' : 'matches'}
                      </span>
                      <Link
                        to="/matches"
                        className="ml-1 inline-flex shrink-0 items-center gap-0.5 text-[10px] font-bold uppercase tracking-wide text-accent hover:underline"
                        aria-label={`All ${panel.title} matches in Match Center`}
                      >
                        All <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    </div>

                    {panel.key === 'live' && featured ? (
                      <div className="flex flex-col gap-2.5 p-2.5 sm:p-3">
                        <FeaturedMatchCard
                          match={featured}
                          sourceBadge={sourceBadge}
                          isFavorite={matchInvolvesFavorite(featured, favorites)}
                          onToggleFavorite={toggleFavorite}
                          onClick={onMatchClick}
                        />
                        {visibleRows.map((match) => (
                          <CompactScoreRow
                            key={match.id}
                            testId={`home-overview-${panel.key}-row-${match.id}`}
                            match={match}
                            isFavorite={matchInvolvesFavorite(match, favorites)}
                            onToggleFavorite={toggleFavorite}
                            onClick={onMatchClick}
                            homepage
                            cardStyle
                            sourceBadge={sourceBadge}
                            nowTs={nowTs}
                          />
                        ))}
                      </div>
                    ) : panel.rows.length > 0 ? (
                      <div className="flex flex-col gap-2.5 p-2.5 sm:p-3">
                        {visibleRows.map((match) => (
                          <CompactScoreRow
                            key={match.id}
                            testId={`home-overview-${panel.key}-row-${match.id}`}
                            match={match}
                            isFavorite={matchInvolvesFavorite(match, favorites)}
                            onToggleFavorite={toggleFavorite}
                            onClick={onMatchClick}
                            homepage
                            cardStyle
                            sourceBadge={sourceBadge}
                            nowTs={nowTs}
                          />
                        ))}
                      </div>
                    ) : (
                      <p className="px-4 py-6 text-center text-xs text-text-tertiary">{panel.empty}</p>
                    )}

                    {hasMore && (
                      <button
                        type="button"
                        onClick={() => toggleExpanded(panel.key)}
                        aria-expanded={isExpanded}
                        className="flex w-full items-center justify-center gap-1 border-t border-white/10 px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-accent transition-colors hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        {isExpanded ? 'Show less' : `Show all ${panel.total}`}
                        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        <Link to="/matches" className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent-deep px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-accent-deep/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
          View all live scores <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>

      </div>
    </section>
  );
}

/**
 * The Live panel's featured match: big crests, a display-size scoreline and
 * the elapsed-minute bar. Same honesty rules as the rows — demo/cached feeds
 * are labeled, and the favorite star follows/unfollows both teams.
 */
function FeaturedMatchCard({
  match,
  sourceBadge,
  isFavorite,
  onToggleFavorite,
  onClick,
}: {
  match: LiveMatch;
  sourceBadge?: 'demo' | 'cached';
  isFavorite: boolean;
  onToggleFavorite: (match: LiveMatch) => void;
  onClick: (match: LiveMatch) => void;
}) {
  const showScore = match.status !== 'scheduled';
  const progressPct =
    match.status === 'halftime' ? 50 : match.status === 'live' ? matchProgressPercent(match.minute ?? match.time) : undefined;
  const clockLabel = sourceBadge
    ? sourceBadge === 'demo' ? 'Demo' : 'Cached'
    : match.status === 'live'
      ? (match.minute ?? match.time ?? 'Live')
      : match.status === 'halftime' ? 'Half time' : 'Live';
  const winnerSide =
    match.status === 'final' && match.homeScore !== match.awayScore
      ? match.homeScore > match.awayScore ? 'home' : 'away'
      : null;
  const ariaLabel = `${sourceBadge ? 'Featured demo match: ' : 'Featured live match: '}${match.homeTeam} ${showScore ? `${match.homeScore} to ${match.awayScore}` : 'versus'} ${match.awayTeam}${match.league ? `, ${match.league}` : ''}. Open match details`;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={ariaLabel}
      onClick={() => onClick(match)}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onClick(match);
        }
      }}
      data-testid={`home-overview-live-hero-${match.id}`}
      className="group relative cursor-pointer rounded-lg border border-accent/25 bg-gradient-to-br from-accent/10 via-transparent to-transparent p-4 transition-colors hover:border-accent/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-widest ${sourceBadge ? 'bg-yellow-500/15 text-yellow-300' : 'bg-accent-success/15 text-accent-success'}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${sourceBadge ? 'bg-yellow-400' : 'animate-pulse bg-accent-success'}`} aria-hidden="true" />
          {sourceBadge ? `Featured ${sourceBadge}` : 'Featured'}
        </span>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggleFavorite(match);
          }}
          aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
          aria-pressed={isFavorite}
          className="grid min-h-11 min-w-11 place-items-center rounded-md transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          <Star className={`h-4 w-4 ${isFavorite ? 'fill-yellow-400 text-yellow-400' : 'text-text-tertiary'}`} aria-hidden="true" />
        </button>
      </div>

      <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        <div className="flex min-w-0 flex-col items-center gap-1.5 text-center">
          <MiniLogo src={match.homeLogo} color={match.homeColor} fallback={match.homeAbbr} large />
          <span className={`w-full truncate text-xs font-bold sm:text-sm ${winnerSide === 'away' ? 'text-text-tertiary' : 'text-foreground'}`}>
            {match.homeTeam}
          </span>
        </div>
        <div className="flex min-w-14 flex-col items-center px-1">
          <span className="font-display text-2xl font-black tabular-nums tracking-wider text-foreground sm:text-3xl">
            {showScore ? `${match.homeScore} - ${match.awayScore}` : 'v'}
          </span>
          <span className={`mt-0.5 flex items-center gap-1 text-[10px] font-bold uppercase ${sourceBadge ? 'text-yellow-300' : 'text-accent-success'}`}>
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent-success" aria-hidden="true" />
            {clockLabel}
          </span>
          {progressPct !== undefined && (
            <span aria-hidden="true" className="mt-1.5 block h-1 w-full max-w-24 overflow-hidden rounded-full bg-white/10">
              <span
                className="block h-full animate-pulse rounded-full bg-accent-success"
                style={{ width: `${progressPct}%` }}
              />
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-col items-center gap-1.5 text-center">
          <MiniLogo src={match.awayLogo} color={match.awayColor} fallback={match.awayAbbr} large />
          <span className={`w-full truncate text-xs font-bold sm:text-sm ${winnerSide === 'home' ? 'text-text-tertiary' : 'text-foreground'}`}>
            {match.awayTeam}
          </span>
        </div>
      </div>

      <p className="mt-2.5 truncate text-center text-[10px] uppercase tracking-wide text-text-tertiary">
        {match.league}
        {match.note ? ` · ${match.note}` : ''}
      </p>
    </div>
  );
}

export default HomeOverview;
