import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  AlertTriangle,
  CalendarClock,
  Clock,
  ExternalLink,
  Languages,
  Loader2,
  MapPin,
  Play,
  Radio,
  RefreshCw,
  Signal,
  Sparkles,
  Users,
  Tv,
  X,
} from 'lucide-react';
import { PageContainer } from '../components/ui/PageContainer';
import { Card } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { relativeUpdated } from '../services/freshness';
import { formatKickoffLabel, formatMatchDay } from '../services/matchTime';
import {
  formatViewers,
  utcDayKey,
  type BroadcastLeague,
  type SportSrcFeed,
  type SportSrcMatch,
} from '../services/sportSrcStreams';
import { useBroadcastDetail, useBroadcastListing } from '../hooks/useBroadcasts';
import { MatchArtwork } from '../components/broadcasts/MatchArtwork';
import { PlayCard } from '../components/broadcasts/PlayCard';

/**
 * Broadcasts — the independent stream provider's own page.
 *
 * Kept separate from the Watch page on purpose. The two answer different
 * questions and return different shapes:
 *
 *   • Watch lists matches that are LIVE right now, with one link per match.
 *   • This lists matches that HAVE a broadcast, grouped by competition, each
 *     with several feeds, and every feed is an embed page rather than an HLS
 *     file. The detail call also carries the venue and referee.
 *
 * Sharing a page would mean one of the two had to lie about what it knows.
 */

function TeamBadge({ name, src }: { name: string; src?: string }) {
  const [broken, setBroken] = useState(false);
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  if (!src || broken) {
    return (
      <span
        aria-hidden="true"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-raised text-[10px] font-bold text-text-secondary ring-1 ring-border"
      >
        {initials || '?'}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      onError={() => setBroken(true)}
      className="h-9 w-9 shrink-0 rounded-full bg-surface-raised object-contain p-0.5 ring-1 ring-border"
    />
  );
}

function LeagueFlag({ league }: { league: BroadcastLeague }) {
  const [broken, setBroken] = useState(false);
  if (!league.flag || broken) return null;
  return (
    <img
      src={league.flag}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      onError={() => setBroken(true)}
      className="h-3.5 w-5 shrink-0 rounded-[2px] object-cover ring-1 ring-border"
    />
  );
}

function StatusPill({ match }: { match: SportSrcMatch }) {
  if (match.status === 'live') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-300 ring-1 ring-red-500/30">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" aria-hidden="true" />
        {match.statusDetail ?? 'Live'}
      </span>
    );
  }

  const when = formatKickoffLabel(
    match.startsAt ? new Date(match.startsAt).toISOString() : undefined,
  );

  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
      <Clock className="h-3 w-3" aria-hidden="true" />
      {match.status === 'finished' ? 'Ended' : (when ?? 'Kick-off TBC')}
    </span>
  );
}

/**
 * A 24/7 channel or a named event — the provider sends these with no teams.
 *
 * They are not a lesser case: every row tennis, cricket, golf, darts and rugby
 * carry is one of these, with the same language-labelled feeds as a fixture.
 */
function ChannelCard({
  match,
  selected,
  onSelect,
}: {
  match: SportSrcMatch;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={
        'w-full rounded-xl border p-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
        (selected
          ? 'border-accent bg-surface-raised'
          : 'border-border bg-surface hover:border-accent/60 hover:bg-surface-raised')
      }
    >
      <div className="flex items-center gap-3">
        <MatchArtwork match={match} variant="thumb" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-foreground">
            {match.title}
          </span>
          <span className="mt-1 flex items-center gap-2">
            <StatusPill match={match} />
            <span className="rounded-full border border-border bg-surface-raised px-1.5 py-0 text-[9px] font-bold uppercase tracking-wider text-text-secondary">
              {match.startsAt === undefined && match.status === 'live' ? '24/7' : 'Event'}
            </span>
          </span>
        </span>
      </div>
    </button>
  );
}

function MatchCard({
  match,
  selected,
  onSelect,
}: {
  match: SportSrcMatch;
  selected: boolean;
  onSelect: () => void;
}) {
  if (match.kind === 'channel') {
    return <ChannelCard match={match} selected={selected} onSelect={onSelect} />;
  }

  const hasScore = match.homeScore !== undefined && match.awayScore !== undefined;
  const homeTeam = match.homeTeam ?? 'Home';
  const awayTeam = match.awayTeam ?? 'Away';

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={
        'w-full rounded-xl border p-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
        (selected
          ? 'border-accent bg-surface-raised'
          : 'border-border bg-surface hover:border-accent/60 hover:bg-surface-raised')
      }
    >
      <div className="flex items-center justify-between gap-2">
        <StatusPill match={match} />
        {match.league.round && (
          <span className="truncate text-[10px] font-medium text-text-tertiary">
            {match.league.round}
          </span>
        )}
      </div>

      <div className="mt-2.5 flex items-center gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <TeamBadge name={homeTeam} src={match.homeBadge} />
          <span className="truncate text-sm font-semibold text-foreground">{homeTeam}</span>
        </div>

        {hasScore ? (
          <span className="shrink-0 font-display text-sm font-bold tabular-nums text-foreground">
            {match.homeScore} - {match.awayScore}
          </span>
        ) : (
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-widest text-text-tertiary">
            vs
          </span>
        )}

        <div className="flex min-w-0 flex-1 items-center justify-end gap-2 text-right">
          <span className="truncate text-sm font-semibold text-foreground">{awayTeam}</span>
          <TeamBadge name={awayTeam} src={match.awayBadge} />
        </div>
      </div>
    </button>
  );
}

function FeedList({
  feeds,
  active,
  onPick,
}: {
  feeds: SportSrcFeed[];
  active: SportSrcFeed | null;
  onPick: (feed: SportSrcFeed) => void;
}) {
  return (
    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2" aria-label="Available feeds">
      {feeds.map((feed) => {
        const isActive = active?.embedUrl === feed.embedUrl;
        return (
          <li key={feed.embedUrl}>
            <button
              type="button"
              onClick={() => onPick(feed)}
              aria-pressed={isActive}
              className={
                'flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
                (isActive
                  ? 'border-accent bg-surface-raised'
                  : 'border-border bg-surface hover:border-accent/60 hover:bg-surface-raised')
              }
            >
              <Languages className="h-3.5 w-3.5 shrink-0 text-text-tertiary" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-foreground">
                  {feed.language}
                </span>
                <span className="block text-[10px] text-text-secondary">
                  Feed {feed.streamNo} · {formatViewers(feed.viewers)} watching
                </span>
              </span>
              <Badge
                className={
                  'shrink-0 px-1.5 py-0 text-[9px] font-bold ' +
                  (feed.hd
                    ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : 'border border-border bg-surface-raised text-text-secondary')
                }
              >
                {feed.hd ? 'HD' : 'SD'}
              </Badge>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Label for a matchday chip.
 *
 * "Today" and "Tomorrow" are relative to the **provider's** day, not the
 * viewer's, because that is what the chip filters on. Calling the provider's
 * day "Today" while it is already tomorrow locally would be a label that
 * contradicts its own contents; a weekday and date has no such problem, so
 * every other day is named outright.
 */
function matchdayLabel(day: string, now: Date): string {
  const instant = now.getTime();
  if (day === utcDayKey(instant)) return 'Today';
  if (day === utcDayKey(instant + 24 * 60 * 60 * 1000)) return 'Tomorrow';

  // Noon UTC, so the weekday reads correctly from any timezone within ±11h.
  const midday = Date.parse(`${day}T12:00:00Z`);
  const iso = Number.isNaN(midday) ? undefined : new Date(midday).toISOString();
  return formatMatchDay(iso, now) ?? day;
}

/**
 * The matchday filter.
 *
 * Only the days the provider actually publishes are offered: probing showed
 * fixtures for today and the next three days, and nothing beyond, so a full
 * calendar would be a list of guaranteed-empty pages.
 */
function MatchdayFilter({
  matchdays,
  value,
  onChange,
}: {
  matchdays: string[];
  value: string | null;
  onChange: (next: string | null) => void;
}) {
  const now = new Date();

  return (
    <div className="mb-6">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Choose a matchday">
        <button
          type="button"
          onClick={() => onChange(null)}
          aria-pressed={value === null}
          className={
            'min-h-8 rounded-full border px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
            (value === null
              ? 'border-accent bg-accent text-background'
              : 'border-border bg-surface text-text-secondary hover:bg-surface-raised hover:text-foreground')
          }
        >
          All days
        </button>

        {matchdays.map((day) => {
          const isActive = value === day;
          return (
            <button
              key={day}
              type="button"
              onClick={() => onChange(day)}
              aria-pressed={isActive}
              data-day={day}
              className={
                'min-h-8 rounded-full border px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
                (isActive
                  ? 'border-accent bg-accent text-background'
                  : 'border-border bg-surface text-text-secondary hover:bg-surface-raised hover:text-foreground')
              }
            >
              {matchdayLabel(day, now)}
            </button>
          );
        })}
      </div>

      <p className="mt-2 text-[11px] text-text-tertiary">
        Matchdays follow the provider&apos;s UTC schedule; kick-off times are shown in your
        timezone.
      </p>
    </div>
  );
}

/** Fixtures grouped under their competition, in the order the provider sent. */
function useGroupedMatches(matches: SportSrcMatch[]) {
  return useMemo(() => {
    const groups = new Map<string, { league: BroadcastLeague; matches: SportSrcMatch[] }>();
    for (const match of matches) {
      const key = `${match.league.name}|${match.league.country ?? ''}`;
      const existing = groups.get(key);
      if (existing) {
        existing.matches.push(match);
      } else {
        groups.set(key, { league: match.league, matches: [match] });
      }
    }
    return [...groups.values()];
  }, [matches]);
}

export function BroadcastsPage() {
  const {
    categories,
    sport,
    setSport,
    status,
    setStatus,
    date,
    setDate,
    matchdays,
    matches,
    loading,
    error,
    degraded,
    degradedReason,
    updatedAt,
    refetch,
  } = useBroadcastListing();
  const [selected, setSelected] = useState<SportSrcMatch | null>(null);
  const [activeFeed, setActiveFeed] = useState<SportSrcFeed | null>(null);
  const { detail, loading: feedsLoading, error: feedsError, refetch: retryFeeds } =
    useBroadcastDetail(selected);

  const groups = useGroupedMatches(matches);
  const activeSport = useMemo(
    () => categories.find((entry) => entry.id === sport)?.name ?? sport,
    [categories, sport],
  );
  const feeds = detail?.feeds ?? [];

  function chooseMatch(match: SportSrcMatch) {
    setSelected((prev) => (prev?.id === match.id ? prev : match));
    // A different fixture must never inherit the previous one's player.
    setActiveFeed(null);
  }

  function chooseSport(next: string) {
    setSport(next);
    setSelected(null);
    setActiveFeed(null);
  }

  function chooseStatus(next: 'inprogress' | 'upcoming') {
    setStatus(next);
    setSelected(null);
    setActiveFeed(null);
  }

  /** Start the first announced feed — the card's play affordance. */
  function playFirstFeed() {
    const first = feeds[0];
    if (first) setActiveFeed(first);
  }

  function chooseDate(next: string | null) {
    setDate(next);
    setSelected(null);
    setActiveFeed(null);
  }

  return (
    <PageContainer className="py-8 sm:py-10">
      <header className="mb-6">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Radio className="h-6 w-6 text-accent" aria-hidden="true" />
          <h1 className="text-2xl font-bold text-foreground sm:text-3xl">Broadcasts</h1>
          <Badge className="border border-border bg-surface-raised text-text-secondary">
            <Tv className="mr-1 h-3 w-3" aria-hidden="true" />
            Independent provider
          </Badge>
        </div>
        <p className="max-w-3xl text-sm text-text-secondary sm:text-base">
          Every fixture that has a live broadcast attached, grouped by competition, with all of its
          feeds — language variants, HD and SD. Pick a match, then pick a feed.
        </p>
      </header>

      {/* Honest disclosure: this page embeds third-party players. */}
      <div
        className="mb-6 flex flex-wrap items-start gap-3 rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-sm text-sky-100"
        role="note"
      >
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="flex-1">
          Feeds are hosted by an external provider and open in their player, which carries its own
          advertising. Scores and match facts stay on the{' '}
          <Link className="font-semibold underline underline-offset-2" to="/streams">
            live streams
          </Link>{' '}
          page — this page only lists what is being broadcast.
        </p>
      </div>

      {/* Sport chips */}
      <div className="mb-4" aria-label="Choose a sport">
        <div className="flex flex-wrap gap-2">
          {categories.map((entry) => {
            const isActive = entry.id === sport;
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => chooseSport(entry.id)}
                aria-pressed={isActive}
                className={
                  'min-h-9 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
                  (isActive
                    ? 'border-accent bg-accent text-background'
                    : 'border-border bg-surface text-text-secondary hover:bg-surface-raised hover:text-foreground')
                }
              >
                {entry.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live / upcoming toggle — one listing call per view, because the
          provider meters every request against a daily allowance. */}
      <div className="mb-6" role="group" aria-label="Choose live or upcoming">
        <div className="inline-flex rounded-lg border border-border bg-surface p-1">
          {(
            [
              { id: 'inprogress', label: 'Live now', icon: <Radio className="h-3.5 w-3.5" /> },
              { id: 'upcoming', label: 'Upcoming', icon: <CalendarClock className="h-3.5 w-3.5" /> },
            ] as const
          ).map((tab) => {
            const isActive = status === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => chooseStatus(tab.id)}
                aria-pressed={isActive}
                className={
                  'inline-flex min-h-8 items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
                  (isActive
                    ? 'bg-accent text-background'
                    : 'text-text-secondary hover:text-foreground')
                }
              >
                {tab.icon}
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Offered only when the source can actually answer for more than one
          day; a single-day filter is a button that does nothing. */}
      {status === 'upcoming' && matchdays.length > 1 && (
        <MatchdayFilter matchdays={matchdays} value={date} onChange={chooseDate} />
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        {/* Listing */}
        <section aria-label={`${activeSport} broadcasts`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-text-secondary">
              {activeSport}
              {date ? ` · ${matchdayLabel(date, new Date())}` : ''} · {matches.length}{' '}
              {matches.length === 1 ? 'match' : 'matches'}
            </h2>
            <div className="flex items-center gap-2">
              {updatedAt && (
                <span className="text-[11px] text-text-tertiary">
                  Updated {relativeUpdated(updatedAt)}
                </span>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={refetch}
                className="h-7 gap-1.5 px-2 text-xs"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Refresh
              </Button>
            </div>
          </div>

          {degraded && (
            <p
              className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100"
              role="status"
            >
              Showing the backup broadcast list
              {degradedReason ? ` — ${degradedReason}` : ''}. Competition grouping, live scores and
              venues are unavailable in this view.
            </p>
          )}

          {loading && matches.length === 0 && (
            <Card className="flex items-center justify-center gap-3 border-border bg-surface p-10 text-text-secondary">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              <span role="status">Loading broadcasts…</span>
            </Card>
          )}

          {error && !loading && (
            <Card className="border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-100">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="flex-1">
                  <p role="status">{error}</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={refetch}
                    className="mt-3 border-amber-400/40 text-amber-100 hover:bg-amber-500/20"
                  >
                    <RefreshCw className="mr-1.5 h-3 w-3" aria-hidden="true" />
                    Try again
                  </Button>
                </div>
              </div>
            </Card>
          )}

          {!loading && !error && matches.length === 0 && (
            <Card className="border-border bg-surface p-8 text-center">
              <Radio className="mx-auto mb-3 h-8 w-8 text-text-tertiary" aria-hidden="true" />
              <p className="font-semibold text-foreground">
                {status === 'inprogress'
                  ? `Nothing in ${activeSport.toLowerCase()} is live right now`
                  : date
                    ? `No ${activeSport.toLowerCase()} broadcasts listed for ${matchdayLabel(date, new Date())}`
                    : `No upcoming ${activeSport.toLowerCase()} broadcasts listed`}
              </p>
              {status === 'upcoming' && date && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => chooseDate(null)}
                  className="mt-4 border-border text-text-secondary hover:bg-surface-raised"
                >
                  <CalendarClock className="mr-1.5 h-3 w-3" aria-hidden="true" />
                  Show all days
                </Button>
              )}
              {status === 'inprogress' && (
                <>
                  <p className="mt-1 text-sm text-text-secondary">
                    The provider publishes fixtures before kick-off.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => chooseStatus('upcoming')}
                    className="mt-4 border-border text-text-secondary hover:bg-surface-raised"
                  >
                    <CalendarClock className="mr-1.5 h-3 w-3" aria-hidden="true" />
                    See upcoming fixtures
                  </Button>
                </>
              )}
            </Card>
          )}

          {matches.length > 0 && (
            <div className="space-y-5">
              {groups.map((group) => (
                <div key={`${group.league.name}|${group.league.country ?? ''}`}>
                  <div className="mb-2 flex items-center gap-2">
                    <LeagueFlag league={group.league} />
                    <p className="text-[11px] font-bold uppercase tracking-wider text-text-secondary">
                      {group.league.name}
                    </p>
                    {group.league.country && (
                      <span className="text-[10px] text-text-tertiary">{group.league.country}</span>
                    )}
                    <span className="ml-auto text-[10px] text-text-tertiary">
                      {group.matches.length}
                    </span>
                  </div>
                  {/*
                    Live fixtures are few and high-intent, so they earn artwork
                    and a play affordance — the grid the stream sites lead with.
                    Upcoming fixtures are many and for planning, so they stay
                    compact rows: forty image cards would halve what fits on a
                    screen and push the rest behind a scroll nobody finishes.
                  */}
                  <div
                    className={
                      status === 'inprogress'
                        ? 'grid grid-cols-1 gap-3 sm:grid-cols-2'
                        : 'space-y-2'
                    }
                  >
                    {group.matches.map((match) =>
                      status === 'inprogress' && match.kind === 'fixture' ? (
                        <PlayCard
                          key={match.id}
                          match={match}
                          selected={selected?.id === match.id}
                          onSelect={() => chooseMatch(match)}
                          showLeague={false}
                        />
                      ) : (
                        <MatchCard
                          key={match.id}
                          match={match}
                          selected={selected?.id === match.id}
                          onSelect={() => chooseMatch(match)}
                        />
                      ),
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Player / feeds */}
        <section aria-label="Feeds for the selected match" className="lg:sticky lg:top-4 lg:self-start">
          {!selected ? (
            <Card className="border-border bg-surface p-8 text-center">
              <Play className="mx-auto mb-3 h-8 w-8 text-text-tertiary" aria-hidden="true" />
              <p className="font-semibold text-foreground">Select a fixture</p>
              <p className="mt-1 text-sm text-text-secondary">
                Its feeds and player appear here without leaving the page.
              </p>
            </Card>
          ) : (
            <Card className="overflow-hidden border-border bg-surface">
              <div className="flex items-start justify-between gap-3 border-b border-border p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-foreground">{selected.title}</p>
                  <p className="flex flex-wrap items-center gap-x-2 text-[11px] text-text-secondary">
                    <span>{selected.league.name}</span>
                    {selected.startsAt && (
                      <span>· {formatKickoffLabel(new Date(selected.startsAt).toISOString())}</span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelected(null);
                    setActiveFeed(null);
                  }}
                  aria-label="Close the selected match"
                  className="rounded-md p-1 text-text-secondary hover:bg-surface-raised hover:text-foreground"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="border-b border-border bg-background">
                {activeFeed ? (
                  <div className="relative aspect-video w-full bg-black">
                    {/*
                      The provider's own integration note: render their player in
                      an iframe with standard permissions and DO NOT add the
                      `sandbox` attribute — it breaks the player's scripts and
                      anti-bot checks. The referrer policy is left at the browser
                      default because their edge inspects it.
                    */}
                    <iframe
                      key={activeFeed.embedUrl}
                      src={activeFeed.embedUrl}
                      title={`${selected.title} — ${activeFeed.language}`}
                      className="absolute inset-0 h-full w-full"
                      allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                ) : (
                  /*
                    The slot before playback: the same artwork as the listing,
                    sized up, with one obvious way in. Pressing play starts the
                    first feed rather than making the viewer scroll the list to
                    work out which one to choose.
                  */
                  <MatchArtwork match={selected} variant="hero">
                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-gradient-to-t from-black/70 via-black/20 to-transparent px-4 text-center">
                      <button
                        type="button"
                        onClick={playFirstFeed}
                        disabled={feeds.length === 0}
                        className={
                          'inline-flex min-h-11 items-center gap-2 rounded-full px-5 py-2 text-sm font-bold transition-transform focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
                          (feeds.length > 0
                            ? 'bg-accent text-background hover:scale-105'
                            : 'cursor-not-allowed bg-white/15 text-white/60')
                        }
                      >
                        <Play className="h-4 w-4" aria-hidden="true" />
                        {feeds.length > 0 ? 'Watch now' : 'Preparing…'}
                      </button>
                      {/* The detailed reason and the retry live in the feed
                          panel below; repeating them here would say the same
                          thing twice on one screen. */}
                      <p className="text-xs font-medium text-white/85">
                        {feedsLoading
                          ? 'Loading feeds…'
                          : feeds.length > 0
                            ? `${feeds.length} ${feeds.length === 1 ? 'feed' : 'feeds'} ready · ${feeds[0].language}${feeds[0].hd ? ' HD' : ''}`
                            : 'No feeds to show yet'}
                      </p>
                    </div>
                  </MatchArtwork>
                )}
              </div>

              <div className="p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
                    <Signal className="h-3 w-3" aria-hidden="true" />
                    {feeds.length > 0
                      ? `${feeds.length} ${feeds.length === 1 ? 'feed' : 'feeds'}`
                      : 'Feeds'}
                    {activeFeed ? ` · watching ${activeFeed.language}` : ''}
                  </p>
                  {activeFeed ? (
                    <a
                      href={activeFeed.embedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline"
                    >
                      Open in new tab
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-text-tertiary">
                      Open in new tab
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </span>
                  )}
                </div>

                {(detail?.venue || detail?.referee) && (
                  <p className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-text-tertiary">
                    {detail.venue?.stadium && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3" aria-hidden="true" />
                        {detail.venue.stadium}
                        {detail.venue.city ? `, ${detail.venue.city}` : ''}
                      </span>
                    )}
                    {detail.referee && (
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3 w-3" aria-hidden="true" />
                        {detail.referee}
                      </span>
                    )}
                  </p>
                )}

                {feedsLoading && feeds.length === 0 && (
                  <p className="flex items-center gap-2 py-3 text-sm text-text-secondary">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span role="status">Loading feeds…</span>
                  </p>
                )}

                {feedsError && !feedsLoading && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100">
                    <p role="status">{feedsError}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={retryFeeds}
                      className="mt-2 border-amber-400/40 text-amber-100 hover:bg-amber-500/20"
                    >
                      <RefreshCw className="mr-1.5 h-3 w-3" aria-hidden="true" />
                      Retry feeds
                    </Button>
                  </div>
                )}

                {feeds.length > 0 && (
                  <FeedList feeds={feeds} active={activeFeed} onPick={setActiveFeed} />
                )}

                <p className="mt-3 text-[11px] leading-relaxed text-text-tertiary">
                  Streams are supplied and hosted by a third party. ScoreHub does not host, control
                  or verify their availability, and their player may show advertising.
                </p>
              </div>
            </Card>
          )}
        </section>
      </div>
    </PageContainer>
  );
}

export default BroadcastsPage;
