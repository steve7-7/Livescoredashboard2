// Match Centre — the full match-detail page (`/match/:id`).
//
// Replaces the old detail modal with a tabbed page: score header plus
// Overview (scorers, venue, odds, key events, commentary), Stats
// (possession-led), Lineups, Form & H2H, Teams & Table, and Odds.
//
// Prefer the refreshed real feed, then the selected fixture in navigation
// state. Seed fixtures remain available as explicitly labelled demo matches.
// Unknown deep links report feed coverage limitations and offer retry.

import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useLocation } from 'react-router';
import { ArrowLeft, Loader2, SearchX } from 'lucide-react';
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
    // Prefer real fresh data. Never replace a selected fixture with demo data
    // just because the independent feed request failed or lacks coverage.
    if (live && !useMockData) return { match: fromFeed(live), loading: false, demo: false };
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

export function MatchCentrePage() {
  const { id } = useParams<{ id: string }>();
  const { match, loading, demo, error, refetch } = useMatchCentreMatch(id);
  const [tab, setTab] = useState<TabId>('overview');
  const data = useMatchCentreData(demo ? null : match);

  // Fresh match → back to Overview; keeps tab state from leaking across
  // matches when navigating centre-to-centre.
  useEffect(() => {
    setTab('overview');
  }, [id]);

  useEffect(() => {
    if (match) {
      setPageMeta('match', {
        title: `${match.homeTeam} vs ${match.awayTeam} | Match Centre`,
        description: `${match.homeTeam} vs ${match.awayTeam}: scores, statistics, lineups and match information.`,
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

  return (
    <div className="mx-auto max-w-5xl px-4 py-4 sm:py-6">
      <Link
        to={backTo}
        className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to {match.sport === 'all' ? 'scores' : `${match.sport} scores`}
      </Link>

      {(demo || error) && (
        <p role="status" className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
          {demo ? 'Demo match — scores are sample data, not live results.'
            : 'Live updates are temporarily unavailable. Showing the last loaded score.'}
        </p>
      )}
      <MatchScoreHeader match={match} summary={data.summary} detail={data.detail} />

      <div
        role="tablist"
        aria-label="Match centre sections"
        className="-mx-4 mt-4 flex gap-1 overflow-x-auto bg-background/95 px-4 py-2 backdrop-blur sm:mx-0 sm:rounded-xl sm:border sm:border-border sm:bg-card sm:px-2"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-11 shrink-0 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors sm:text-sm ${
              tab === t.id
                ? 'bg-accent text-background'
                : 'text-muted-foreground hover:bg-surface-raised hover:text-foreground'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-4" role="tabpanel">
        {tab === 'overview' && (demo
          ? <p className="rounded-xl border border-border p-5 text-sm text-white">Live match information is unavailable for demo fixtures.</p>
          : <EspnMatchSummaryContent match={match} result={{
              state: data.summaryState, summary: data.summary,
              error: data.summaryError, refresh: data.refreshSummary,
            }} />)}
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
