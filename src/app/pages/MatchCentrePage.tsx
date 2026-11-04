// Match Centre — the full match-detail page (`/match/:id`).
//
// Replaces the old detail modal with a tabbed page: score header plus
// Overview (scorers, venue, odds, key events, commentary), Stats
// (possession-led), Lineups, Form & H2H, Teams & Table, and Odds.
//
// Prefer the refreshed real feed, then the selected fixture in navigation
// state. Seed fixtures remain available as explicitly labelled demo matches.
// Unknown deep links report feed coverage limitations and offer retry.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useParams, useLocation } from 'react-router';
import { ArrowLeft, ArrowRight, CalendarClock, Loader2, RefreshCw, SearchX } from 'lucide-react';
import {
  LiveMatch,
  liveMatches as seedMatches,
  upcomingMatches as seedFixtures,
  type MatchStatus,
  type UpcomingMatch,
} from '@/app/data/sportsData';
import type { Match as FeedMatch } from '@/app/data/mockData';
import { useMatches } from '@/app/hooks/useMatches';
import { useMatchCentreData } from '@/app/hooks/useMatchCentreData';
import { EspnMatchSummaryContent } from '@/app/components/EspnMatchSummary';
import { setPageMeta } from "@/utils/seoMeta";
import { absoluteUrl } from "@/utils/siteUrl";
import { OddsPanel } from '@/app/components/OddsPanel';
import { MatchScoreHeader } from '@/app/components/match/MatchScoreHeader';
import { MatchShareSection } from '@/app/components/share/MatchShareSection';
import { MatchOverviewFacts } from '@/app/components/match/MatchOverviewFacts';
import { MatchHeadToHead } from '@/app/components/match/MatchHeadToHead';
import { MatchStatsPanel } from '@/app/components/match/MatchStatsPanel';
import { MatchLineupsPanel } from '@/app/components/match/MatchLineupsPanel';
import { MatchFormPanel } from '@/app/components/match/MatchFormPanel';
import { MatchTablePanel } from '@/app/components/match/MatchTablePanel';

function feedStatus(status: FeedMatch['status']): MatchStatus {
  if (status === 'finished') return 'final';
  if (status === 'upcoming') return 'scheduled';
  return 'live';
}

function abbr(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length === 0) return '???';
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words.map((w) => w[0]).join('').slice(0, 3).toUpperCase();
}

/** Normalize a feed `Match` onto the page's `LiveMatch` shape. */
function fromFeed(m: FeedMatch): LiveMatch {
  return {
    id: Number(m.id),
    sport: m.sport === 'cricket' ? 'all' : m.sport,
    league: m.league,
    homeTeam: m.homeTeam,
    awayTeam: m.awayTeam,
    homeScore: m.homeScore,
    awayScore: m.awayScore,
    time: m.time,
    status: feedStatus(m.status),
    minute: m.minute,
    kickoffAt: m.kickoffAt,
    venue: m.venue,
    broadcast: m.broadcast,
    homeColor: '#f59e0b',
    awayColor: '#60a5fa',
    homeAbbr: abbr(m.homeTeam),
    awayAbbr: abbr(m.awayTeam),
    espnEventId: m.espnEventId,
    espnLeagueSlug: m.espnLeagueSlug,
  };
}

/** A scheduled fixture becomes a kickoff-pending match row. */
function fromFixture(f: UpcomingMatch): LiveMatch {
  return {
    id: f.id,
    sport: f.sport,
    league: f.league,
    homeTeam: f.homeTeam,
    awayTeam: f.awayTeam,
    homeScore: 0,
    awayScore: 0,
    time: f.scheduledTime ?? `${f.date} ${f.time}`.trim(),
    status: 'scheduled',
    scheduleDate: f.date,
    venue: f.venue,
    broadcast: f.broadcast,
    note: f.note,
    homeRecord: f.homeRecord,
    awayRecord: f.awayRecord,
    homeColor: f.homeColor ?? '#f59e0b',
    awayColor: f.awayColor ?? '#60a5fa',
    homeAbbr: f.homeAbbr,
    awayAbbr: f.awayAbbr,
    homeLogo: f.homeLogo,
    awayLogo: f.awayLogo,
    leagueLogo: f.leagueLogo,
    countryLogo: f.countryLogo,
    odds: f.odds,
    espnEventId: f.espnEventId,
    espnLeagueSlug: f.espnLeagueSlug,
  };
}

function useMatchCentreMatch(routeId: string | undefined) {
  const { matches: feed, loading: feedLoading, error, useMockData, refetch } = useMatches({ pollIntervalMs: 30_000 });
  const location = useLocation();
  const selected = location.state?.selectedMatch as LiveMatch | undefined;
  const resolved = useMemo(() => {
    const empty = { match: null, loading: feedLoading, demo: false };
    if (!routeId) return { ...empty, loading: false };
    const live = feed.find((m) => String(m.id) === routeId);
    // Prefer real fresh data. A separately loaded scores feed may omit
    // published venue/broadcast context carried in the selected real fixture;
    // retain that context only when the id and both sides still match.
    if (live && !useMockData) {
      const fresh = fromFeed(live);
      const sameSelected = !location.state?.demo && selected && String(selected.id) === routeId
        && selected.homeTeam === live.homeTeam && selected.awayTeam === live.awayTeam;
      return { match: { ...fresh,
        venue: fresh.venue || (sameSelected ? selected.venue : undefined),
        broadcast: fresh.broadcast || (sameSelected ? selected.broadcast : undefined),
      }, loading: false, demo: false };
    }
    // Never replace a selected fixture with demo data just because the
    // independent feed request failed or lacks coverage.
    if (selected && String(selected.id) === routeId
      && typeof selected.homeTeam === 'string' && typeof selected.awayTeam === 'string') {
      return { match: selected, loading: false, demo: Boolean(location.state?.demo) };
    }
    const seed = seedMatches.find((m) => String(m.id) === routeId);
    if (seed) return { match: seed, loading: false, demo: true };
    const fixture = seedFixtures.find((f) => String(f.id) === routeId);
    if (fixture) return { match: fromFixture(fixture), loading: false, demo: true };
    if (live) return { match: fromFeed(live), loading: false, demo: Boolean(useMockData) };
    return empty;
  }, [routeId, feed, feedLoading, selected, useMockData, location.state?.demo]);
  return { ...resolved, error, refetch };
}

type TabId = 'overview' | 'stats' | 'lineups' | 'form' | 'teams' | 'odds';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'stats', label: 'Stats' },
  { id: 'lineups', label: 'Lineups' },
  { id: 'form', label: 'Form & H2H' },
  { id: 'teams', label: 'Teams & Table' },
  { id: 'odds', label: 'Odds' },
];

/** A scheduled match can have a real score row but no published ESPN summary. */
function BeforeKickoff({ match, demo, onOpenTab }: {
  match: LiveMatch;
  demo: boolean;
  onOpenTab: (tab: TabId) => void;
}) {
  const date = match.kickoffAt ? new Date(match.kickoffAt) : null;
  const kickoff = date && !Number.isNaN(date.getTime()) ? date : null;
  return (
    <section aria-labelledby="before-kickoff-heading" className="rounded-xl border border-border bg-card p-4 sm:p-6">
      <div className="flex items-start gap-3">
        <CalendarClock aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
        <div className="min-w-0">
          <h2 id="before-kickoff-heading" className="text-lg font-semibold text-foreground">Before kickoff</h2>
          <p className="mt-1 text-sm leading-6 text-text-secondary">
            {demo
              ? 'This is a sample fixture. Live events and lineups are not available for demo matches.'
              : 'Match events are not available yet. Coverage may begin closer to kickoff; lineups and statistics depend on the provider.'}
          </p>
        </div>
      </div>
      <dl className="mt-5 grid min-w-0 gap-3 border-t border-border pt-4 text-sm sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-xs text-muted-foreground">Competition</dt>
          <dd className="mt-1 break-words font-semibold text-foreground">{match.league}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-muted-foreground">Kickoff{kickoff ? ' · your local time' : ''}</dt>
          <dd className="mt-1 break-words font-semibold text-foreground">
            {kickoff ? <time dateTime={match.kickoffAt}>
              {kickoff.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
            </time> : match.time || 'Not announced'}
          </dd>
        </div>
      </dl>
      {!demo && (
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" onClick={() => onOpenTab('form')}
            className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border px-3 text-sm font-semibold text-accent hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
            Form &amp; H2H <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => onOpenTab('teams')}
            className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border px-3 text-sm font-semibold text-accent hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
            Teams &amp; Table <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      )}
    </section>
  );
}

export function MatchCentrePage() {
  const { id } = useParams<{ id: string }>();
  const { match, loading, demo, error, refetch } = useMatchCentreMatch(id);
  const [tab, setTab] = useState<TabId>('overview');
  const [refreshing, setRefreshing] = useState(false);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const refreshRequest = useRef(0);
  const data = useMatchCentreData(demo ? null : match);

  // Fresh match → back to Overview; ignore a pending refresh for the old id.
  useEffect(() => {
    setTab('overview');
    refreshRequest.current += 1;
    setRefreshing(false);
  }, [id]);

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1
      : event.key === 'ArrowRight' ? (index + 1) % TABS.length : (index + TABS.length - 1) % TABS.length;
    setTab(TABS[next].id);
    tabRefs.current[next]?.focus();
  };

  const checkForUpdates = async () => {
    if (demo || refreshing || !match) return;
    const request = ++refreshRequest.current;
    setRefreshing(true);
    try {
      // The score feed and ESPN summary are independent. A missing summary
      // must not prevent refreshing the score, and vice versa.
      await Promise.allSettled([
        Promise.resolve().then(() => refetch(true)),
        Promise.resolve().then(() => data.refreshSummary()),
      ]);
    } finally {
      if (request === refreshRequest.current) setRefreshing(false);
    }
  };

  useEffect(() => {
    if (match) {
      setPageMeta('match', {
        title: `${match.homeTeam} vs ${match.awayTeam} | Match Centre`,
        description: `${match.homeTeam} vs ${match.awayTeam}: score, match status, and available statistics, lineups and updates. Coverage varies by competition.`,
        canonicalUrl: absoluteUrl(`/match/${match.id}`),
      });
    }
  }, [match]);

  if (loading || !match) {
    if (!loading) {
      return (
        <div className="mx-auto max-w-3xl px-4 py-16 text-center">
          <SearchX className="mx-auto h-10 w-10 text-muted-foreground" />
          <h1 className="mt-3 text-xl font-bold text-foreground">Match details unavailable</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {error ? 'The match feed is temporarily unavailable. Please try again.'
              : 'This fixture is not in the current feed. Older matches and some competitions may not be covered.'}
          </p>
          <button type="button" onClick={() => void refetch()} className="mx-auto mt-4 block min-h-11 rounded-lg border border-border px-4 text-white">Try again</button>
          <Link
            to="/"
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-bold text-background transition-opacity hover:opacity-90"
          >
            <ArrowLeft className="h-4 w-4" /> Back to live scores
          </Link>
        </div>
      );
    }
    return (
      <div className="mx-auto max-w-5xl px-4 py-16">
        <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-accent" />
          Loading match…
        </div>
      </div>
    );
  }

  const backTo = match.sport && match.sport !== 'all' ? `/sport/${match.sport}` : '/';
  const scheduled = data.summary?.statusState
    ? data.summary.statusState === 'pre'
    : match.status === 'scheduled';
  const beforeKickoff = scheduled && (demo || data.summaryState === 'unavailable' || data.summaryState === 'idle');

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl px-3 pb-10 pt-3 sm:px-6 sm:pt-6">
      <div className="mb-4 flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <Link to={backTo}
            className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
            <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
            Back to {match.sport === 'all' ? 'scores' : `${match.sport} scores`}
          </Link>
          <h1 aria-label={`${match.homeTeam} vs ${match.awayTeam} match details`}
            className="font-display text-2xl font-semibold uppercase tracking-wide text-foreground sm:text-3xl">
            Match details
          </h1>
        </div>
        {!demo && (
          <button type="button" onClick={() => void checkForUpdates()} disabled={refreshing}
            className="inline-flex min-h-11 w-fit items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-60">
            <RefreshCw aria-hidden="true" className={`h-4 w-4 text-accent ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Checking…' : 'Check for updates'}
          </button>
        )}
      </div>

      {(demo || error) && (
        <p role="status" className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
          {demo ? 'Demo match — scores are sample data, not live results.'
            : 'The score feed is temporarily unavailable. Match details may still update from other sources.'}
        </p>
      )}
      <MatchScoreHeader match={match} summary={data.summary} detail={data.detail} />
      <MatchShareSection match={match} demo={demo} />

      <div className="sticky top-16 z-30 -mx-3 mt-4 bg-background/95 backdrop-blur sm:static sm:mx-0 sm:rounded-xl sm:border sm:border-border sm:bg-card">
        <div role="tablist" aria-label="Match centre sections"
          className="flex gap-1 overflow-x-auto scroll-px-3 px-3 py-2 sm:px-2 lg:grid lg:grid-cols-6">
          {TABS.map((t, index) => (
            <button key={t.id} type="button" role="tab"
              ref={(element) => { tabRefs.current[index] = element; }}
              id={`match-tab-${t.id}`}
              aria-controls="match-section-panel"
              aria-selected={tab === t.id}
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => setTab(t.id)}
              onKeyDown={(event) => onTabKeyDown(event, index)}
              className={`min-h-11 shrink-0 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent sm:text-sm ${
                tab === t.id
                  ? 'bg-accent text-background'
                  : 'text-muted-foreground hover:bg-surface-raised hover:text-foreground'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <p className="px-3 pb-2 text-[11px] text-muted-foreground lg:hidden">Swipe for more sections · arrow keys also work</p>
      </div>

      <div id="match-section-panel" role="tabpanel" aria-labelledby={`match-tab-${tab}`} tabIndex={0} className="mt-4 min-w-0">
        {tab === 'overview' && (
          <div className="min-w-0 space-y-4">
            {/* The three bands a match page is expected to open with:
                probability, form duel, key players. They read the same
                scoreboard and schedule payloads as the tabs below, so a
                section can never disagree with the header it sits under. */}
            <MatchHeadToHead
              match={match}
              probability={data.probability}
              probabilityState={data.probabilityState}
              formHome={data.formHome}
              formAway={data.formAway}
              formState={data.formState}
              h2h={data.h2h}
              demo={demo}
            />
            {beforeKickoff && <BeforeKickoff match={match} demo={demo} onOpenTab={(next) => {
              setTab(next);
              tabRefs.current[TABS.findIndex((item) => item.id === next)]?.focus();
            }} />}
            <MatchOverviewFacts match={match} summary={data.summary} detail={data.detail} demo={demo}
              loadingSummary={!demo && (data.summaryState === 'loading' || data.summaryState === 'idle')}
              loadingDetail={!demo && (data.detailState === 'loading' || data.detailState === 'idle')} />
            {!beforeKickoff && (demo
              ? <p className="rounded-xl border border-border bg-card p-5 text-sm text-text-secondary">Match events are unavailable for demo fixtures.</p>
              : <EspnMatchSummaryContent match={match} hideFacts result={{
                  state: data.summaryState, summary: data.summary,
                  error: data.summaryError, refresh: data.refreshSummary,
                }} />)}
          </div>
        )}
        {tab === 'stats' && (
          <MatchStatsPanel
            match={match}
            summary={data.summary}
            summaryState={data.summaryState}
            edgeStats={data.edgeStats}
            edgeStatsState={data.edgeStatsState}
            disabled={demo}
          />
        )}
        {tab === 'lineups' && <MatchLineupsPanel match={match} disabled={demo} summary={data.summary} summaryState={data.summaryState} onRefreshSummary={data.refreshSummary} />}
        {tab === 'form' && (
          <MatchFormPanel
            match={match}
            formHome={data.formHome}
            formAway={data.formAway}
            formState={data.formState}
            h2h={data.h2h}
          />
        )}
        {tab === 'teams' && (
          <MatchTablePanel
            match={match}
            table={data.table}
            tableRef={data.tableRef}
            tableState={data.tableState}
            formHome={data.formHome}
            formAway={data.formAway}
            summary={data.summary}
          />
        )}
        {tab === 'odds' && (demo ? <p className="text-sm text-white">Live odds are unavailable for demo fixtures.</p> : (
          <OddsPanel matchId={match.id} homeTeam={match.homeTeam} awayTeam={match.awayTeam} sport={match.sport} />
        ))}
      </div>
    </div>
  );
}

export default MatchCentrePage;
