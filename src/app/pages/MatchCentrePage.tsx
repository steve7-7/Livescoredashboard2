// Match Centre — the full match-detail page (`/match/:id`).
//
// Replaces the old detail modal with a tabbed page: score header plus
// Overview (scorers, venue, odds, key events, commentary), Stats
// (possession-led), Lineups, Form & H2H, Teams & Table, and Odds.
//
// The match itself resolves from three sources so deep links keep working
// after refresh: the live feed (`useMatches`, ESPN-first), the seeded demo
// matches, and the upcoming-fixtures list (negative ids).

import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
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
import { EspnMatchSummary } from '@/app/components/EspnMatchSummary';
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
    sport: (m.sport === 'football' ? 'soccer' : m.sport) as LiveMatch['sport'],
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

function useMatchCentreMatch(routeId: string | undefined): { match: LiveMatch | null; loading: boolean } {
  const { matches: feed, loading: feedLoading } = useMatches();
  return useMemo(() => {
    if (!routeId) return { match: null, loading: false };
    const seed = seedMatches.find((m) => String(m.id) === routeId);
    if (seed) return { match: seed, loading: false };
    const fixture = seedFixtures.find((f) => String(f.id) === routeId);
    if (fixture) return { match: fromFixture(fixture), loading: false };
    const live = feed.find((m) => String(m.id) === routeId);
    if (live) return { match: fromFeed(live), loading: false };
    return { match: null, loading: feedLoading };
  }, [routeId, feed, feedLoading]);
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
  const { match, loading } = useMatchCentreMatch(id);
  const [tab, setTab] = useState<TabId>('overview');
  const data = useMatchCentreData(match);

  // Fresh match → back to Overview; keeps tab state from leaking across
  // matches when navigating centre-to-centre.
  useEffect(() => {
    setTab('overview');
  }, [id]);

  useEffect(() => {
    if (match) {
      document.title = `${match.homeTeam} vs ${match.awayTeam} | Match Centre`;
    }
  }, [match]);

  if (loading || !match) {
    if (!loading) {
      return (
        <div className="mx-auto max-w-3xl px-4 py-16 text-center">
          <SearchX className="mx-auto h-10 w-10 text-muted-foreground" />
          <h1 className="mt-3 text-xl font-bold text-foreground">Match not found</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            This match isn't in the live feed right now — it may have finished long ago or the link is stale.
          </p>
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
        className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to {match.sport === 'all' ? 'scores' : `${match.sport} scores`}
      </Link>

      <MatchScoreHeader match={match} summary={data.summary} detail={data.detail} />

      <div
        role="tablist"
        aria-label="Match centre sections"
        className="sticky top-0 z-10 -mx-4 mt-4 flex gap-1 overflow-x-auto bg-background/95 px-4 py-2 backdrop-blur sm:mx-0 sm:rounded-xl sm:border sm:border-border sm:bg-card sm:px-2"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`shrink-0 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors sm:text-sm ${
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
        {tab === 'overview' && <EspnMatchSummary match={match} resolveScheduled />}
        {tab === 'stats' && (
          <MatchStatsPanel
            match={match}
            summary={data.summary}
            summaryState={data.summaryState}
            edgeStats={data.edgeStats}
            edgeStatsState={data.edgeStatsState}
          />
        )}
        {tab === 'lineups' && <MatchLineupsPanel match={match} />}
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
        {tab === 'odds' && (
          <OddsPanel matchId={match.id} homeTeam={match.homeTeam} awayTeam={match.awayTeam} />
        )}
      </div>
    </div>
  );
}

export default MatchCentrePage;
