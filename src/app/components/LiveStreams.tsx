import { useEffect, useState } from "react";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import {
  AlertTriangle,
  CalendarClock,
  Clock,
  Eye,
  Play,
  Radio,
  RefreshCw,
  Signal,
  Sparkles,
  TrendingUp,
  Tv,
} from "lucide-react";
import { LiveStreamViewer } from "./LiveStreamViewer";
import { Match } from "../data/mockData";
import { normalizeStreamLeagueLabel } from "../services/streamLeagueIdentity";
import { hasPlayableStream, type UpcomingMatch } from "../services/fallbackStreams";
import { motion } from "motion/react";
import { TeamCrest, teamColor } from "./livestreams/teamCrest";
import "./livestreams/shimmer.css";

/**
 * How many cards render before the "show all" control.
 *
 * The feed regularly carries 40+ live matches. Rendering every one — each an
 * animated `motion.div` — made the first paint slow on mid-range phones for
 * cards nobody had scrolled to yet. Sixteen fills the widest grid.
 */
export const INITIAL_VISIBLE_MATCHES = 16;

/**
 * How many upcoming fixtures render before the "show all" control.
 *
 * The section is context, not the main event: a screenful of fixtures that
 * cannot be watched must not push the live grid below the fold.
 */
export const INITIAL_UPCOMING_MATCHES = 8;

/**
 * Human label for a kick-off instant: "in 40 min", "in 2 h 15 min".
 *
 * Returned alongside the clock time because "21:00" alone makes the reader do
 * the arithmetic — and the whole point of the section is "when is the next one".
 */
export function describeKickoff(startsAt: number | undefined, now: number = Date.now()): string | null {
  if (startsAt === undefined || !Number.isFinite(startsAt)) return null;
  const diff = startsAt - now;
  if (diff <= 0) return "kicking off";
  const minutes = Math.round(diff / 60_000);
  if (minutes < 60) return `in ${Math.max(1, minutes)} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `in ${hours} h` : `in ${hours} h ${rest} min`;
}

interface LiveStreamsProps {
  matches: Match[];
  error?: string | null;
  usingDemoData?: boolean;
  /** True when the edge function returned cards with usable stream ids. */
  streamLinksAvailable?: boolean;
  /**
   * Honest explanation shown when the coverage probe found no playable video
   * (provider outage/quota) — as opposed to cards merely lacking an id.
   */
  coverageNote?: string | null;
  onRetry?: () => void;
  /** Optional match id that the page hero asked us to open. */
  heroMatchId?: string;
  /**
   * Fixtures that have not kicked off yet. Rendered as a listing-only section
   * — no Watch button, because the provider only publishes a stream link a few
   * minutes before kick-off.
   */
  upcoming?: UpcomingMatch[];
  /**
   * Provider league label → official competition name (ESPN-verified).
   * Cards show the official name when the label is known, else the raw
   * provider text.
   */
  leagueLabels?: ReadonlyMap<string, string>;
}

function TeamBadge({ name, size = "sm" }: { name: string; size?: "xs" | "sm" }) {
  return <TeamCrest name={name} size={size} />;
}

export function LiveStreams({
  matches,
  error,
  usingDemoData = false,
  streamLinksAvailable = true,
  coverageNote,
  onRetry,
  heroMatchId,
  leagueLabels,
  upcoming,
}: LiveStreamsProps) {
  const [selectedMatch, setSelectedMatch] = useState<Match | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [showAllUpcoming, setShowAllUpcoming] = useState(false);

  const liveFootballMatches = matches.filter(
    (m) => m.status === "live" && m.sport === "football",
  );

  // Upcoming fixtures are filtered at render time on purpose: a cached listing
  // painted on the next visit can contain a match that has since kicked off.
  const upcomingMatches = (upcoming ?? [])
    .filter((m) => m.sport === "football")
    .filter((m) => m.startsAt === undefined || m.startsAt > Date.now() - 60_000)
    .sort(
      (a, b) => (a.startsAt ?? Number.MAX_SAFE_INTEGER) - (b.startsAt ?? Number.MAX_SAFE_INTEGER),
    );
  const visibleUpcoming = showAllUpcoming
    ? upcomingMatches
    : upcomingMatches.slice(0, INITIAL_UPCOMING_MATCHES);
  const hiddenUpcomingCount = upcomingMatches.length - visibleUpcoming.length;

  const visibleMatches = showAll
    ? liveFootballMatches
    : liveFootballMatches.slice(0, INITIAL_VISIBLE_MATCHES);
  const hiddenCount = liveFootballMatches.length - visibleMatches.length;

  useEffect(() => {
    function handleOpen(e: Event) {
      const detail = (e as CustomEvent<{ id?: string }>).detail;
      const id = detail?.id ?? heroMatchId;
      const match = matches.find((m) => m.id === id);
      if (match) setSelectedMatch(match);
    }
    window.addEventListener("streams:open-match", handleOpen);
    return () => window.removeEventListener("streams:open-match", handleOpen);
  }, [matches, heroMatchId]);

  if (selectedMatch) {
    return (
      <div className="mb-8">
        <LiveStreamViewer match={selectedMatch} onClose={() => setSelectedMatch(null)} />
      </div>
    );
  }

  return (
    <div className="mb-8">
      {/* Section header */}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-3">
            <div className="relative">
              <Radio className="h-6 w-6 text-emerald-500" />
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-ping rounded-full bg-emerald-400/70" />
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500" />
            </div>
            <h2 className="text-2xl font-bold text-white sm:text-3xl">Live Matches</h2>
            <Badge className="border border-red-500/30 bg-red-500/15 text-red-300">
              <span className="mr-1.5 h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />
              {liveFootballMatches.length} LIVE
            </Badge>
            {!streamLinksAvailable && (
              <Badge
                className={
                  coverageNote
                    ? "border border-sky-500/30 bg-sky-500/15 text-sky-200"
                    : "border border-blue-500/30 bg-blue-500/15 text-blue-300"
                }
              >
                <Sparkles className="mr-1 h-3 w-3" />
                {coverageNote ? "Video unavailable" : "Preview mode"}
              </Badge>
            )}
          </div>
          <p className="text-sm text-white sm:text-base">
            {coverageNote
              ? "Scores and clocks are live. Cards open the demo preview until the video provider recovers."
              : "Tap a card to tune in. Emerald cards launch a real broadcast; blue cards open the demo preview."}
          </p>
        </div>
        {onRetry && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRetry}
            className="hidden gap-2 border-slate-600 text-slate-200 hover:bg-slate-800 sm:inline-flex"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        )}
      </div>

      {usingDemoData && (
        <div
          className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200"
          role="status"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">
            {error || "The live stream listing is unavailable. Showing demo cards."}
          </span>
          {onRetry && (
            <Button
              type="button"
              variant="outline"
              onClick={onRetry}
              className="border-amber-400/40 text-amber-100 hover:bg-amber-500/20"
            >
              <RefreshCw className="mr-2 h-4 w-4" />
              Retry listing
            </Button>
          )}
        </div>
      )}
      {!usingDemoData && error && (
        <p className="mb-4 text-sm text-amber-300" role="status">
          {error}
        </p>
      )}

      {!usingDemoData && coverageNote && (
        <div
          className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-sm text-sky-100"
          role="status"
        >
          <Tv className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">{coverageNote}</span>
          {onRetry && (
            <Button
              type="button"
              variant="outline"
              onClick={onRetry}
              className="border-sky-400/40 text-sky-100 hover:bg-sky-500/20"
            >
              <RefreshCw className="mr-2 h-4 w-4" />
              Check again
            </Button>
          )}
        </div>
      )}

      {liveFootballMatches.length === 0 ? (
        <Card className="border-slate-700/60 bg-slate-800/40 p-10 sm:p-14">
          <div className="text-center">
            <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-slate-700/50">
              <Radio className="h-10 w-10 text-white" />
            </div>
            <h3 className="text-xl font-semibold text-white">No live streams right now</h3>
            <p className="mt-2 text-white">
              {upcomingMatches.length > 0
                ? "Nothing has kicked off yet — the next fixtures are listed below. Stream links appear 5–15 minutes before start time."
                : "Kick-offs are usually added 5–15 minutes before start time. Check back soon."}
            </p>
            {onRetry && (
              <Button
                type="button"
                onClick={onRetry}
                className="mt-6 gap-2 bg-accent text-background hover:bg-accent/90"
              >
                <RefreshCw className="h-4 w-4" />
                Check again
              </Button>
            )}
          </div>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4 xl:gap-6">
            {visibleMatches.map((match, index) => (
              <motion.div
                key={match.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: Math.min(index * 0.04, 0.4) }}
              >
                <StreamCard match={match} leagueLabels={leagueLabels} onWatch={() => setSelectedMatch(match)} />
              </motion.div>
            ))}
          </div>
          {hiddenCount > 0 && (
            <div className="mt-5 flex justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowAll(true)}
                className="gap-2 border-slate-600 text-slate-200 hover:bg-slate-800"
              >
                Show all {liveFootballMatches.length} live matches
                <span className="text-white/60">(+{hiddenCount})</span>
              </Button>
            </div>
          )}
        </>
      )}

      {upcomingMatches.length > 0 && (
        <section className="mt-10" aria-label="Upcoming fixtures">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <CalendarClock className="h-5 w-5 text-sky-300" aria-hidden="true" />
                <h3 className="text-lg font-bold text-white sm:text-xl">Coming up</h3>
                <Badge className="border border-sky-500/30 bg-sky-500/10 text-sky-200">
                  {upcomingMatches.length} {upcomingMatches.length === 1 ? "fixture" : "fixtures"}
                </Badge>
              </div>
              <p className="text-xs text-white/80 sm:text-sm">
                Listing only — stream links appear 5–15 minutes before kick-off.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3 xl:grid-cols-4">
            {visibleUpcoming.map((match) => (
              <UpcomingCard key={match.id} match={match} leagueLabels={leagueLabels} />
            ))}
          </div>

          {hiddenUpcomingCount > 0 && (
            <div className="mt-4 flex justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowAllUpcoming(true)}
                className="gap-2 border-slate-600 text-slate-200 hover:bg-slate-800"
              >
                Show all {upcomingMatches.length} upcoming fixtures
                <span className="text-white/60">(+{hiddenUpcomingCount})</span>
              </Button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

interface UpcomingCardProps {
  match: UpcomingMatch;
  leagueLabels?: ReadonlyMap<string, string>;
}

/**
 * One not-yet-kicked-off fixture.
 *
 * There is deliberately no button here: the provider publishes the stream key
 * a few minutes before kick-off, so a Watch CTA would either 404 or open the
 * demo player over a match that has not started. The card states when it
 * starts and nothing more.
 */
function UpcomingCard({ match, leagueLabels }: UpcomingCardProps) {
  const relative = describeKickoff(match.startsAt);
  const league =
    (match.league && leagueLabels?.get(normalizeStreamLeagueLabel(match.league))) || match.league;

  return (
    <Card className="flex h-full flex-col justify-between gap-3 border-slate-700/50 bg-slate-900/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-200 ring-1 ring-sky-400/25 sm:text-[11px]">
          <Clock className="h-3 w-3" aria-hidden="true" />
          {match.time}
          {relative ? <span className="font-normal normal-case text-sky-200/70">· {relative}</span> : null}
        </span>
        <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-white/70 sm:text-[11px]">
          {league}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
          <TeamBadge name={match.homeTeam} size="xs" />
          <p className="w-full truncate text-[11px] font-bold leading-tight text-white sm:text-sm">
            {match.homeTeam}
          </p>
        </div>
        <span className="shrink-0 text-[10px] font-semibold uppercase tracking-widest text-white/50 sm:text-xs">
          vs
        </span>
        <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
          <TeamBadge name={match.awayTeam} size="xs" />
          <p className="w-full truncate text-[11px] font-bold leading-tight text-white sm:text-sm">
            {match.awayTeam}
          </p>
        </div>
      </div>

      <p className="flex items-center gap-1 text-[10px] text-white/60 sm:text-[11px]">
        <Tv className="h-3 w-3 shrink-0" aria-hidden="true" />
        Stream links open near kick-off
      </p>
    </Card>
  );
}

interface StreamCardProps {
  match: Match;
  leagueLabels?: ReadonlyMap<string, string>;
  onWatch: () => void;
}

function StreamCard({ match, leagueLabels, onWatch }: StreamCardProps) {
  // Watch is offered for both providers: a primary `streamId` (embed fetch) or
  // a backup `streamUrl` (HLS the player opens directly).
  const streamReady = hasPlayableStream(match);
  const homeCol = teamColor(match.homeTeam);
  const awayCol = teamColor(match.awayTeam);
  const accentBg = streamReady ? "emerald" : "blue";

  return (
    <Card
      className={
        "group relative flex h-full flex-col overflow-hidden border-slate-700/60 bg-slate-800/40 transition-all hover:-translate-y-0.5 hover:shadow-2xl " +
        (streamReady
          ? "hover:border-emerald-500/40 hover:shadow-emerald-900/20"
          : "hover:border-blue-500/40 hover:shadow-blue-900/20")
      }
    >
      {/* Diagonal watermark for preview-only cards */}
      {!streamReady && (
        <>
          <div
            className="pointer-events-none absolute -right-10 top-4 z-20 rotate-45 overflow-hidden bg-gradient-to-r from-blue-600 to-blue-400 px-10 py-0.5 text-[9px] font-black uppercase tracking-[0.25em] text-white shadow-lg ring-1 ring-white/25 sm:text-[10px]"
            aria-hidden="true"
          >
            Preview
          </div>
          <div className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-br from-blue-900/25 via-transparent to-purple-900/20" />
          <div className="preview-shimmer pointer-events-none absolute inset-x-0 top-0 z-[1] h-full" />
        </>
      )}
      {streamReady && (
        <div className="pointer-events-none absolute inset-0 z-0 rounded-[inherit] opacity-0 ring-2 ring-emerald-400/40 transition-opacity group-hover:opacity-100" />
      )}

      {/* Thumbnail */}
      <div className="relative aspect-[3/4] overflow-hidden bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 sm:aspect-[16/10]">
        <div
          className="absolute inset-0 opacity-40"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDAiIGhlaWdodD0iNDAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PGRlZnM+PHBhdHRlcm4gaWQ9ImciIHdpZHRoPSI0MCIgaGVpZ2h0PSI0MCIgcGF0dGVyblVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+PHBhdGggZD0iTSAwIDEwIEwgNDAgMTAgTSAxMCAwIEwgMTAgNDAgTSAwIDIwIEwgNDAgMjAgTSAyMCAwIEwgMjAgNDAgTSAwIDMwIEwgNDAgMzAgTSAzMCAwIEwgMzAgNDAiIGZpbGw9Im5vbmUiIHN0cm9rZT0icmdiYSgyNTUsMjU1LDI1NSwwLjA1KSIgc3Ryb2tlLXdpZHRoPSIxIi8+PC9wYXR0ZXJuPjwvZGVmcz48cmVjdCB3aWR0aD0iMTAwJSIgaGVpZ2h0PSIxMDAlIiBmaWxsPSJ1cmwoI2cpIi8+PC9zdmc+\")",
          }}
        />
        <div
          className="pointer-events-none absolute -left-6 -top-6 h-24 w-24 rounded-full opacity-30 blur-3xl transition-opacity group-hover:opacity-50 sm:h-32 sm:w-32"
          style={{ background: homeCol }}
        />
        <div
          className="pointer-events-none absolute -bottom-6 -right-6 h-24 w-24 rounded-full opacity-30 blur-3xl transition-opacity group-hover:opacity-50 sm:h-32 sm:w-32"
          style={{ background: awayCol }}
        />

        {/* Top badges */}
        <div className="absolute inset-x-0 top-0 z-[3] flex items-start justify-between p-2 sm:p-3">
          <Badge className="gap-1 bg-red-500/90 px-1.5 py-0 text-[10px] text-white shadow-lg shadow-red-900/30 sm:gap-1.5 sm:px-2 sm:py-0.5 sm:text-xs">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
            {match.status === "live" ? "LIVE" : "UPCOMING"}
          </Badge>
          <Badge
            className={
              "gap-1 px-1.5 py-0 text-[10px] backdrop-blur sm:gap-1 sm:px-2 sm:py-0.5 sm:text-xs " +
              (streamReady
                ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/30"
                : "bg-blue-500/20 text-blue-200 ring-1 ring-blue-400/30")
            }
          >
            {streamReady ? <Signal className="h-2.5 w-2.5 sm:h-3 sm:w-3" /> : <Sparkles className="h-2.5 w-2.5 sm:h-3 sm:w-3" />}
            {streamReady ? "HD" : "DEMO"}
          </Badge>
        </div>

        {/* Center content */}
        <div className="absolute inset-0 z-[2] flex items-center justify-center px-2 sm:px-4">
          <div className="flex w-full items-center justify-between gap-1.5 sm:gap-3">
            <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center sm:gap-2">
              <TeamBadge name={match.homeTeam} size="xs" />
              <p className="w-full max-w-[80px] truncate text-[10px] font-bold leading-tight text-white sm:max-w-[110px] sm:text-sm">
                {match.homeTeam}
              </p>
            </div>
            <div className="flex flex-col items-center gap-0.5 px-1 sm:gap-1 sm:px-2">
              <div className="flex items-center gap-1.5 sm:gap-3">
                <span className="font-display text-2xl font-black tabular-nums text-white sm:text-4xl">
                  {match.homeScore}
                </span>
                <span className="text-lg font-light text-white sm:text-xl">-</span>
                <span className="font-display text-2xl font-black tabular-nums text-white sm:text-4xl">
                  {match.awayScore}
                </span>
              </div>
              <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-white sm:text-[11px]">
                <Clock className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
                {match.time}
              </div>
            </div>
            <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center sm:gap-2">
              <TeamBadge name={match.awayTeam} size="xs" />
              <p className="w-full max-w-[80px] truncate text-[10px] font-bold leading-tight text-white sm:max-w-[110px] sm:text-sm">
                {match.awayTeam}
              </p>
            </div>
          </div>
        </div>

        {/* Play CTA */}
        <div className="absolute inset-x-0 bottom-2 z-[3] flex justify-center px-2 sm:bottom-3 sm:px-3">
          <Button
            onClick={onWatch}
            size="sm"
            className={
              "gap-1 px-3 text-[11px] font-semibold shadow-xl transition-transform group-hover:scale-105 sm:gap-2 sm:px-5 sm:text-sm " +
              (streamReady
                ? "bg-emerald-500 text-white hover:bg-emerald-400 shadow-emerald-900/40"
                : "bg-blue-500 text-white hover:bg-blue-400 shadow-blue-900/40")
            }
          >
            <Play className="h-3 w-3 fill-current sm:h-3.5 sm:w-3.5" />
            {streamReady ? "Watch" : "Preview"}
          </Button>
        </div>
      </div>

      {/* Footer */}
      <div className="flex flex-1 flex-col justify-between gap-1.5 border-t border-slate-700/40 bg-slate-900/50 p-2.5 sm:gap-2 sm:p-4">
        <div className="flex items-center gap-1.5">
          <span
            className={
              "inline-block h-1.5 w-1.5 rounded-full " +
              (streamReady ? "bg-emerald-400" : "bg-blue-400")
            }
          />
          <p
            className="truncate text-[10px] font-semibold uppercase tracking-wider sm:text-xs"
            style={{ color: accentBg === "emerald" ? "rgb(110 231 183 / 0.9)" : "rgb(147 197 253 / 0.9)" }}
          >
            {(match.league && leagueLabels?.get(normalizeStreamLeagueLabel(match.league))) ||
              match.league}
          </p>
        </div>
        <div className="flex items-center justify-between text-[10px] sm:text-xs">
          <div className="flex items-center gap-1 text-white sm:gap-1.5">
            {streamReady ? (
              <>
                <TrendingUp className="h-3 w-3 text-emerald-400 sm:h-3.5 sm:w-3.5" />
                <span>Live</span>
              </>
            ) : (
              <>
                <Eye className="h-3 w-3 text-blue-400 sm:h-3.5 sm:w-3.5" />
                <span>Preview</span>
              </>
            )}
          </div>
          <span
            className={
              "inline-flex items-center gap-1 font-semibold " +
              (streamReady ? "text-emerald-400" : "text-blue-400")
            }
          >
            <span className="hidden sm:inline">{streamReady ? "Tap to play" : "Demo player"}</span>
            <Play className="h-2.5 w-2.5 fill-current opacity-70 sm:h-3 sm:w-3" />
          </span>
        </div>
      </div>
    </Card>
  );
}
