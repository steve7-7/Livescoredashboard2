import { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Loader2, Play, Radio, RefreshCw, Tv, Zap, ChevronRight } from 'lucide-react';
import { useLiveStreams, findMatchingStreamMatch } from '../hooks/useLiveStreams';
import { useStreamLeagueIdentity } from '../hooks/useStreamLeagueIdentity';
import {
  leagueCrestUrl,
  leagueDisplayName,
  leagueFlagUrl,
  normalizeStreamLeagueLabel,
  type StreamLeagueIdentity,
} from '../services/streamLeagueIdentity';
import { LiveStreams } from '../components/LiveStreams';
import { hasPlayableStream } from '../services/fallbackStreams';
import { relativeUpdated } from '../services/freshness';
import { Match } from '../data/mockData';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Card } from '../components/ui/card';
import { TeamCrest, teamColor } from '../components/livestreams/teamCrest';

/**
 * One league/tournament chip for the "Leagues & tournaments live now" strip.
 * Identified competitions show the ESPN crest (or country flag for leagues
 * whose core-API entry carries one) and ESPN's official display name; leagues
 * the provider reports but ESPN doesn't carry stay text-only on purpose.
 */
/**
 * How many competition chips show before the "show all" control. The strip is
 * a summary, not an index — a big live day reports 200+ competitions.
 */
export const VISIBLE_LEAGUE_CHIPS = 12;

function LeagueChip({ identity }: { identity: StreamLeagueIdentity }) {
  const crest = leagueCrestUrl(identity);
  const flag = leagueFlagUrl(identity);
  const img = crest || flag;
  return (
    <div
      className={
        'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 ' +
        (identity.identified
          ? 'border-emerald-500/25 bg-emerald-500/10'
          : 'border-slate-700/60 bg-slate-800/40')
      }
    >
      {img && (
        <img
          decoding="async"
          src={img}
          alt=""
          aria-hidden="true"
          loading="lazy"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
          className={
            crest
              ? 'h-4 w-4 shrink-0 object-contain'
              : 'h-3 w-4 shrink-0 rounded-[2px] object-cover ring-1 ring-white/20'
          }
        />
      )}
      <span
        className={
          'max-w-[180px] truncate text-xs font-semibold sm:max-w-[220px] ' +
          (identity.identified ? 'text-emerald-100' : 'text-white')
        }
      >
        {leagueDisplayName(identity)}
      </span>
      <span className="shrink-0 text-[10px] font-bold text-white/70 tabular-nums">
        {identity.matchCount}
      </span>
      {identity.identified && (
        <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
      )}
    </div>
  );
}

/**
 * Exported for the regression test that pins the CTA label to the same rule
 * the page uses when choosing the featured match.
 */
export function HeroFeaturedMatch({
  match,
  onWatch,
  leagueLabel,
}: {
  match: Match;
  onWatch: () => void;
  /** Official competition name when the page identified the league via ESPN. */
  leagueLabel?: string;
}) {
  // Same predicate the hero picker uses: a backup HLS link is just as
  // playable as a primary-provider stream id, and reading only `streamId` put
  // an "Open Demo Player" button on a card that had a working stream.
  const streamReady = hasPlayableStream(match);
  const homeColor = teamColor(match.homeTeam);
  const awayColor = teamColor(match.awayTeam);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-slate-900/70 shadow-2xl backdrop-blur">
      {/* Ambient glow */}
      <div
        className="pointer-events-none absolute -left-20 -top-20 h-64 w-64 rounded-full opacity-30 blur-3xl"
        style={{ background: homeColor }}
      />
      <div
        className="pointer-events-none absolute -bottom-20 -right-20 h-64 w-64 rounded-full opacity-30 blur-3xl"
        style={{ background: awayColor }}
      />

      <div className="relative grid items-center gap-6 p-5 sm:p-7 md:grid-cols-[1fr_auto_1fr] md:gap-8 md:p-8">
        {/* Home team */}
        <div className="flex items-center gap-4 md:justify-end md:text-right">
          <div className="order-2 md:order-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-200 md:text-right">
              Home
            </p>
            <h3 className="text-xl font-bold text-white sm:text-2xl">{match.homeTeam}</h3>
          </div>
          <div className="order-1 md:order-2">
            <TeamCrest name={match.homeTeam} size="lg" />
          </div>
        </div>

        {/* Scoreblock */}
        <div className="flex flex-col items-center gap-2">
          <Badge className="bg-red-500/90 text-white shadow-md shadow-red-500/20 animate-pulse">
            <span className="mr-1.5 h-2 w-2 rounded-full bg-white" />
            LIVE · {match.time}
          </Badge>
          <div className="flex items-center gap-3 sm:gap-4">
            <span className="font-display text-5xl font-black tabular-nums text-white sm:text-6xl">
              {match.homeScore}
            </span>
            <span className="text-3xl font-light text-white">:</span>
            <span className="font-display text-5xl font-black tabular-nums text-white sm:text-6xl">
              {match.awayScore}
            </span>
          </div>
          <p className="text-xs font-medium uppercase tracking-widest text-white">
            {leagueLabel ?? match.league}
          </p>
          <Button
            onClick={onWatch}
            className={
              'mt-2 gap-2 px-6 text-sm shadow-lg sm:text-base ' +
              (streamReady
                ? 'bg-emerald-500 text-white hover:bg-emerald-400 shadow-emerald-500/30'
                : 'bg-blue-500 text-white hover:bg-blue-400 shadow-blue-500/30')
            }
          >
            <Play className="h-4 w-4 fill-current" />
            {streamReady ? 'Watch Live Now' : 'Open Demo Player'}
          </Button>
        </div>

        {/* Away team */}
        <div className="flex items-center gap-4 md:justify-start">
          <div>
            <TeamCrest name={match.awayTeam} size="lg" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-200">
              Away
            </p>
            <h3 className="text-xl font-bold text-white sm:text-2xl">{match.awayTeam}</h3>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatChip({ icon: Icon, label, value, accent = 'text-accent' }: {
  icon: typeof Radio;
  label: string;
  value: string | number;
  accent?: string;
}) {
  return (
    <Card className="flex items-center gap-3 border-slate-700/60 bg-slate-800/40 px-4 py-3 backdrop-blur">
      <div className={`flex h-9 w-9 items-center justify-center rounded-lg bg-slate-700/60 ${accent}`}>
        <Icon className="h-4 w-4" />
      </div>
      <div>
        <p className="text-xs font-medium uppercase tracking-wider text-white">{label}</p>
        <p className="text-lg font-bold text-white leading-none">{value}</p>
      </div>
    </Card>
  );
}

/**
 * Watch page — premium hero + live stream grid + in-app stream viewer.
 */
export function StreamsPage() {
  const {
    matches,
    upcoming,
    loading,
    error,
    usingDemoData,
    streamLinksAvailable,
    coverage,
    coverageNote,
    fallbackMode,
    updatedAt,
    refetch,
  } = useLiveStreams();
  const [heroMatch, setHeroMatch] = useState<Match | null>(null);
  const [showAllLeagues, setShowAllLeagues] = useState(false);
  // Drives the "Updated …" label; 15 s is fine for a minute-scale poll.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  const liveFootballMatches = matches.filter(
    (m) => m.status === 'live' && m.sport === 'football',
  );
  // `matches` is live-only since the split; the fixtures that have not kicked
  // off arrive separately and never reach the live grid.
  const upcomingCount = upcoming.length;

  // Pin every distinct league label in the listing to an ESPN competition
  // (name/crest/flag) — the providers give us raw strings only.
  const leagueIdentity = useStreamLeagueIdentity(matches);
  const leagueLabelByRaw = useMemo(() => {
    const map = new Map<string, string>();
    for (const identity of leagueIdentity.identified) {
      map.set(normalizeStreamLeagueLabel(identity.raw), leagueDisplayName(identity));
    }
    return map;
  }, [leagueIdentity.identified]);
  const competitionLabels = useMemo(
    () => (raw: string) => leagueLabelByRaw.get(normalizeStreamLeagueLabel(raw)),
    [leagueLabelByRaw],
  );
  const readyCount = liveFootballMatches.filter(hasPlayableStream).length;

  const visibleLeagues = showAllLeagues
    ? leagueIdentity.leagues
    : leagueIdentity.leagues.slice(0, VISIBLE_LEAGUE_CHIPS);
  const hiddenLeagueCount = leagueIdentity.leagues.length - visibleLeagues.length;

  // Pick a featured match for the hero when the list loads. Prefer one that
  // has a real stream id so the primary CTA actually launches a stream.
  useEffect(() => {
    if (liveFootballMatches.length === 0) {
      setHeroMatch(null);
      return;
    }
    // If the user arrived here via a "Watch" link on a live-score card, try to
    // auto-open that exact fixture and clear the one-shot payload.
    let requestedFixture: { homeTeam: string; awayTeam: string; league?: string } | null = null;
    try {
      const raw = sessionStorage.getItem('streams:open-fixture');
      if (raw) {
        requestedFixture = JSON.parse(raw) as { homeTeam: string; awayTeam: string; league?: string };
        sessionStorage.removeItem('streams:open-fixture');
      }
    } catch {
      /* storage blocked or bad payload — ignore */
    }

    const pick =
      (requestedFixture && findMatchingStreamMatch(liveFootballMatches, requestedFixture)) ||
      liveFootballMatches.find(hasPlayableStream) ||
      liveFootballMatches[0];

    setHeroMatch((prev) => {
      if (!prev) return pick;
      const stillLive = liveFootballMatches.find((m) => m.id === prev.id);
      return stillLive ?? pick;
    });

    // If a cross-page fixture was requested, auto-open the matching card.
    if (requestedFixture) {
      const target = findMatchingStreamMatch(liveFootballMatches, requestedFixture);
      if (target) {
        // Wait one tick so LiveStreams has mounted and is listening.
        requestAnimationFrame(() => {
          const grid = document.getElementById('stream-grid');
          if (grid) grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
          window.dispatchEvent(
            new CustomEvent('streams:open-match', { detail: { id: target.id } }),
          );
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matches.length, usingDemoData]);

  // With a cached listing the grid is already populated, so a refresh must not
  // replace it with a full-page spinner.
  if (loading && matches.length === 0) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
        <div className="flex min-h-[60vh] flex-col items-center justify-center">
          <Loader2 className="h-12 w-12 animate-spin text-accent" />
          <p className="mt-4 text-white">Tuning in to live broadcasts…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative">
      {/* Background wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-gradient-to-b from-emerald-500/10 via-slate-900/0 to-transparent"
      />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:py-14">
        {/* Breadcrumb/eyebrow */}
        <div className="mb-5 flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-accent">
          <Tv className="h-3.5 w-3.5" />
          <span>Watch Live</span>
          <span className="text-white" aria-hidden="true">/</span>
          <span className="text-white">Football</span>
        </div>

        {/* Hero content — text on the left, CTA row */}
        <div className="mb-8 grid gap-8 lg:mb-10 lg:grid-cols-[1.1fr_1fr] lg:items-end">
          <div>
            <div
              className={
                'mb-4 inline-flex items-center gap-2 rounded-full border px-3 py-1 ' +
                (coverage === 'unavailable'
                  ? 'border-sky-500/30 bg-sky-500/10'
                  : 'border-emerald-500/30 bg-emerald-500/10')
              }
            >
              <span
                className={
                  'h-2 w-2 animate-pulse rounded-full ' +
                  (coverage === 'unavailable' ? 'bg-sky-400' : 'bg-emerald-400')
                }
              />
              <span
                className={
                  'text-xs font-bold uppercase tracking-wider ' +
                  (coverage === 'unavailable' ? 'text-sky-300' : 'text-emerald-300')
                }
              >
                {coverage === 'unavailable'
                  ? 'Live scores · video offline'
                  : fallbackMode === 'primary-down'
                    ? 'On air · backup source'
                    : 'On Air Now'}
              </span>
            </div>
            <h1 className="font-display text-4xl font-black uppercase leading-[1.05] tracking-tight text-white sm:text-5xl lg:text-6xl">
              Live football <span className="text-accent">streams</span>,
              <br className="hidden sm:block" /> every kick-off.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-white sm:text-lg">
              Tune in to real-time broadcasts with live scores, elapsed clock and league
              context. Matches with embeddable coverage launch directly in the player;
              everything else keeps you up to date with a demo preview of the interface.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button
                onClick={() => {
                  document.getElementById('stream-grid')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="gap-2 bg-accent px-6 py-6 text-base font-bold text-background hover:bg-accent/90"
              >
                <Zap className="h-4 w-4" />
                Browse live matches
              </Button>
              <Button
                onClick={refetch}
                variant="outline"
                className="gap-2 border-slate-600 bg-slate-800/50 px-6 py-6 text-base font-semibold text-white hover:bg-slate-700/60"
              >
                <RefreshCw className="h-4 w-4" />
                Refresh listings
                <ChevronRight className="h-4 w-4 opacity-60" />
              </Button>
            </div>
            {updatedAt && (
              <p className="mt-3 text-xs font-medium text-white/60" data-testid="streams-updated">
                Updated {relativeUpdated(updatedAt, now)} · refreshes every minute
              </p>
            )}
            {usingDemoData && error && (
              <div className="mt-5 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
                <span className="mt-0.5 h-2 w-2 shrink-0 animate-pulse rounded-full bg-amber-400" />
                <span>{error}</span>
              </div>
            )}
          </div>

          {/* Stats strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2">
            <StatChip icon={Radio} label="Live now" value={liveFootballMatches.length} accent="text-red-400" />
            <StatChip icon={Play} label="Ready to stream" value={readyCount} accent="text-emerald-400" />
            <StatChip
              icon={Tv}
              label="Stream links"
              value={
                coverage === 'unavailable'
                  ? 'Unavailable'
                  : streamLinksAvailable
                    ? 'On'
                    : 'Preview'
              }
              accent={coverage === 'unavailable' ? 'text-sky-300' : 'text-accent'}
            />
            <StatChip icon={RefreshCw} label="Upcoming" value={upcomingCount} accent="text-white" />
          </div>
        </div>

        {/* Leagues & tournaments currently on air, verified against ESPN. */}
        {matches.length > 0 && (
          <div className="mb-8" aria-label="Leagues and tournaments live now">
            <div className="mb-3 flex items-center gap-2">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white">
                Leagues &amp; tournaments live now
              </p>
              {leagueIdentity.loadingMeta ? (
                <Loader2 className="h-3 w-3 animate-spin text-white/50" aria-hidden="true" />
              ) : (
                <Badge className="border border-emerald-500/30 bg-emerald-500/10 text-emerald-300">
                  <BadgeCheck className="mr-1 h-3 w-3" />
                  {leagueIdentity.identified.length} verified on ESPN
                </Badge>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {visibleLeagues.map((identity) => (
                <LeagueChip key={normalizeStreamLeagueLabel(identity.raw)} identity={identity} />
              ))}
              {hiddenLeagueCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllLeagues(true)}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-600/60 bg-slate-800/60 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700/60"
                >
                  Show all {leagueIdentity.leagues.length} competitions
                </button>
              )}
            </div>
          </div>
        )}

        {/* Featured match hero card */}
        {heroMatch ? (
          <div className="mb-10">
            <HeroFeaturedMatch
              match={heroMatch}
              leagueLabel={competitionLabels(heroMatch.league)}
              onWatch={() => {
                // Jump to the stream viewer via LiveStreams by clicking its
                // featured card. Simpler to re-render LiveStreams with the
                // hero match pre-selected.
                const grid = document.getElementById('stream-grid');
                if (grid) grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
                // Use a custom event so LiveStreams can honour "open this match".
                window.dispatchEvent(
                  new CustomEvent('streams:open-match', { detail: { id: heroMatch.id } }),
                );
              }}
            />
          </div>
        ) : (
          <Card className="mb-10 border-slate-700/60 bg-slate-800/40 p-8 text-center">
            <Radio className="mx-auto mb-3 h-10 w-10 text-white" />
            <h3 className="text-xl font-semibold text-white">No matches are live right now</h3>
            <p className="mt-2 text-white">
              Stream listings refresh automatically. Check back in a few minutes, or use the demo
              player to preview the experience.
            </p>
            {upcoming.length > 0 && (
              <p className="mt-3 text-sm font-semibold text-sky-200">
                Next up: {upcoming[0].homeTeam} vs {upcoming[0].awayTeam} at {upcoming[0].time}
              </p>
            )}
          </Card>
        )}

        {/* Grid */}
        <section id="stream-grid">
          <LiveStreams
            matches={matches}
            upcoming={upcoming}
            error={error}
            usingDemoData={usingDemoData}
            streamLinksAvailable={streamLinksAvailable}
            coverageNote={coverageNote}
            onRetry={refetch}
            heroMatchId={heroMatch?.id}
            leagueLabels={leagueLabelByRaw}
          />
        </section>
      </div>
    </div>
  );
}

export default StreamsPage;
