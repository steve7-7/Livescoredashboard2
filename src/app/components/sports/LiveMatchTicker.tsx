import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Play, Radio } from 'lucide-react';
import { SPORT_LANDINGS, type LiveMatch } from '@/app/data/sportsData';
import { Crest } from '@/app/components/ui/Crest';
import { plateGradient, resolveTeamTint } from '@/app/services/teamTint';

/**
 * The home page's live-only stream ticker, sitting directly above the
 * highlights feature.
 *
 * The page already opens with `TrendingMatchTicker`, which deliberately shows a
 * *mixed* slate — live games first, then what is coming up, then recent
 * results, ranked by provider "trend". That is the right thing for the top of
 * the page but it means a reader scrolling past the hero can be looking at
 * fixtures that have not started. This strip is the opposite promise and holds
 * it absolutely: **only matches that are in play right now**, each with its
 * minute and its score. Nothing scheduled, nothing finished, no fallback slate.
 *
 * Two rules the renderer keeps:
 *
 *   1. **In play means in play.** `live` and `halftime` only. A halftime match
 *      is paused, not over, so it belongs here and shows `HT` where a running
 *      match shows its minute.
 *   2. **Never invent a clock or a score.** The minute comes from the feed's
 *      own label; when the provider supplies no clock the card says `LIVE`
 *      rather than guessing a number. A missing score renders a dash.
 *
 * Ordering is stable on purpose. A marquee that reshuffles when the 30-second
 * poll lands makes the strip impossible to read, so rows are sorted by sport
 * (the app's own landing order), then league, then id — rows only enter or
 * leave when a match actually kicks off or ends.
 */

/** A live strip longer than this is a board, and the board is further down. */
const MAX_MATCHES = 20;

/** Matches that are being played right now: in progress, or at the interval. */
export function isInPlay(match: Pick<LiveMatch, 'status'>): boolean {
  return match.status === 'live' || match.status === 'halftime';
}

/**
 * The clock label for an in-play match.
 *
 * `minute` is populated by the normalizers only while a match is genuinely in
 * play (`67'`, `90+3'`), which is exactly the case this strip covers. Sports
 * with period clocks rather than elapsed minutes (NFL `Q3 8:42`, MLB `Top 7th`)
 * carry their label in `time` instead, and halftime carries `HT`. So the order
 * is minute → time → a plain `LIVE` badge, never a fabricated number.
 */
export function liveClockLabel(
  // Both clock fields are optional in the signature on purpose: this function
  // exists for the case where the provider sent nothing usable for them.
  match: Pick<LiveMatch, 'status'> & Partial<Pick<LiveMatch, 'minute' | 'time'>>,
): string {
  if (match.status === 'halftime') return 'HT';
  const minute = match.minute?.trim();
  if (minute) return minute;
  const time = match.time?.trim();
  return time || 'LIVE';
}

const SPORT_ORDER = new Map(SPORT_LANDINGS.map((entry, index) => [entry.key, index]));

/**
 * The live-only subset, in a stable reading order.
 *
 * Pure and exported so the selection rule is testable without a DOM — the one
 * thing this component must never do is quietly let a finished or scheduled
 * match onto a strip labelled "live".
 */
export function selectLiveMatches(
  matches: LiveMatch[],
  limit: number = MAX_MATCHES,
): LiveMatch[] {
  const live = matches.filter(isInPlay);

  live.sort((a, b) => {
    const sportA = SPORT_ORDER.get(a.sport as never) ?? Number.MAX_SAFE_INTEGER;
    const sportB = SPORT_ORDER.get(b.sport as never) ?? Number.MAX_SAFE_INTEGER;
    if (sportA !== sportB) return sportA - sportB;
    const league = a.league.localeCompare(b.league);
    if (league !== 0) return league;
    return a.id - b.id;
  });

  return live.slice(0, Math.max(0, limit));
}

/**
 * A single dash when either side of the score is unusable, rather than a
 * half-invented `3–` or a double-dash `–`–` that reads as punctuation.
 */
/** A single dash when either side of the score is unusable, never `3–` or `–`–`. */
function hasScore(match: LiveMatch): boolean {
  return Number.isFinite(match.homeScore) && Number.isFinite(match.awayScore);
}

/** The spoken scoreline, kept in step with the printed one. */
function spokenScore(match: LiveMatch): string {
  if (!hasScore(match)) return 'score unavailable against';
  return `${match.homeScore} to ${match.awayScore}`;
}

/**
 * One live match, drawn as the same card the NBA page's ticker uses.
 *
 * The ticker on `/nba-scores` renders `PlayCard`: a 16:9 plate washed in the
 * two clubs' own tints, both crests with the scoreline between them, a live
 * pill in the top-left corner, the competition along the bottom of the plate,
 * and the team names in a solid strip beneath it. This is that design, rebuilt
 * for scoreboard data instead of the broadcast catalogue.
 *
 * Two things deliberately differ, because this strip makes a different promise:
 *
 *   - The live pill carries the **minute** (`67'`, `HT`), not the provider's
 *     status wording. The strip exists to show live minutes and scores.
 *   - The play affordance is pinned to the **top-right corner** of the plate
 *     rather than centred on it. The broadcast card centres its play circle
 *     over the artwork, which here would cover the score — the one thing this
 *     strip exists to show. Cornering it adds the button without moving a
 *     crest, a digit or the league label, so the card keeps its footprint.
 *
 * The glyph is decoration inside the card's single button, exactly as the
 * broadcast card's is decoration inside its link: a nested button would be
 * invalid markup and a second tab stop onto the same match.
 */
function LiveCard({
  match,
  onOpen,
  duplicate,
}: {
  match: LiveMatch;
  onOpen: (match: LiveMatch) => void;
  duplicate: boolean;
}) {
  const clock = liveClockLabel(match);
  const spoken = spokenScore(match);
  const score = hasScore(match);

  // Home on the left, away on the right, meeting in the middle — the same
  // two-sided wash `MatchArtwork` composes, from the same helper.
  const homeTint = resolveTeamTint(match.homeTeam, match.homeColor);
  const awayTint = resolveTeamTint(match.awayTeam, match.awayColor);
  const gradient = plateGradient(homeTint, awayTint);

  return (
    <button
      type="button"
      onClick={() => onOpen(match)}
      tabIndex={duplicate ? -1 : 0}
      aria-label={`Live: ${match.homeTeam} ${spoken} ${match.awayTeam}, ${clock}, ${match.league}. Open match details`}
      className="group relative block w-[210px] shrink-0 overflow-hidden rounded-xl border border-border text-left transition-all hover:border-accent/60 hover:shadow-lg hover:shadow-black/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      {/* The plate. Decorative: the button label above already carries the
          fixture, the score, the clock and the league. */}
      <span
        aria-hidden="true"
        className="relative isolate flex aspect-[16/9] w-full items-center justify-center overflow-hidden bg-background-deep"
      >
        <span
          className="absolute inset-0"
          style={{ backgroundImage: gradient }}
          data-tint-home={Math.round(homeTint.hue)}
          data-tint-away={Math.round(awayTint.hue)}
        />
        {/* The competition's mark as a watermark, the way the broadcasts plate
            uses it — never as a logo competing with the crests. */}
        {match.leagueLogo && (
          <img
            src={match.leagueLogo}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute left-1/2 top-1/2 h-32 w-32 -translate-x-1/2 -translate-y-1/2 object-contain opacity-10"
          />
        )}
        {/* Deepens the foot of the plate so the league label reads on any hue. */}
        <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/25" />

        {/* The play affordance, top-right, clear of the scoreline. Sized in
            absolute pixels rather than flow, so it cannot alter the card. */}
        <span
          aria-hidden="true"
          className="absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/40 backdrop-blur-sm transition-transform group-hover:scale-110 group-hover:bg-white/25 group-focus-visible:scale-110"
        >
          <Play className="ml-0.5 h-3.5 w-3.5 fill-white text-white" aria-hidden="true" />
        </span>

        {/* Live pill, top-left, carrying the minute. The key is deliberate: a
            changed clock remounts the node so the ticker's fade replays, the
            way every other strip on the page signals a value that just moved. */}
        <span
          key={`${match.id}-${clock}`}
          className="trending-ticker-text absolute left-2 top-2 z-10 inline-flex items-center gap-1.5 rounded-full bg-red-500/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white shadow"
        >
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
          {clock}
        </span>

        {/* The fixture, centred on the plate. Keyed on the score for the same
            reason: a goal replays the fade rather than silently swapping digits. */}
        <span
          key={`${match.id}-${match.homeScore}-${match.awayScore}`}
          className="trending-ticker-text relative flex items-center gap-2 px-3"
        >
          <Crest
            src={match.homeLogo}
            alt={match.homeTeam}
            fallback={match.homeAbbr}
            bgColor={match.homeColor}
            size={40}
            shape="circle"
          />
          {/* The scoreline on its own, so the accessible name never has to be
              reconstructed by reading the crests around it. */}
          {score ? (
            <span
              data-testid="live-score"
              className="text-sm font-black tabular-nums text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]"
            >
              {match.homeScore}
              <span className="mx-1 text-white/40">-</span>
              {match.awayScore}
            </span>
          ) : (
            <span
              data-testid="live-score"
              className="text-sm font-black uppercase tracking-widest text-white/60"
            >
              –
            </span>
          )}
          <Crest
            src={match.awayLogo}
            alt={match.awayTeam}
            fallback={match.awayAbbr}
            bgColor={match.awayColor}
            size={40}
            shape="circle"
          />
        </span>

        {/* The competition, along the bottom of the plate — the same row the
            broadcast plate uses, flag included when the feed carries one. */}
        <span className="absolute bottom-2 left-2 right-2 z-10 flex items-center gap-1.5">
          {match.countryLogo && (
            <img
              src={match.countryLogo}
              alt=""
              loading="lazy"
              decoding="async"
              className="h-3 w-4 shrink-0 rounded-[2px] object-cover ring-1 ring-white/20"
            />
          )}
          <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-white/80">
            {match.league}
          </span>
        </span>
      </span>

      {/* Names live below the plate, not on it, so they stay legible at any
          hue — the same split `PlayCard` uses. */}
      <span className="flex items-center gap-2 bg-surface px-3 py-2">
        <span className="min-w-0 flex-1">
          <span title={match.homeTeam} className="block truncate text-xs font-semibold text-foreground">
            {match.homeTeam}
          </span>
          <span title={match.awayTeam} className="block truncate text-xs text-text-secondary">
            {match.awayTeam}
          </span>
        </span>
        {/* The live state is already on the plate; here it is only a marker,
            the way the broadcast card signs off an in-play fixture. */}
        <Radio className="h-3.5 w-3.5 shrink-0 text-red-400" aria-hidden="true" />
      </span>
    </button>
  );
}

export interface LiveMatchTickerProps {
  /** The scoreboard feed the page already holds — no extra request is made. */
  matches: LiveMatch[];
  onMatchClick: (match: LiveMatch) => void;
  /** Override for tests; the board below is the full list beyond this. */
  limit?: number;
}

/** A seamless, CSS-driven loop; stops on hover/focus and respects reduced motion. */
export function LiveMatchTicker({ matches, onMatchClick, limit = MAX_MATCHES }: LiveMatchTickerProps) {
  const live = useMemo(() => selectLiveMatches(matches, limit), [matches, limit]);

  // Each pass must be at least one viewport wide so translating by exactly half
  // the track never exposes a blank gap, even with a single live match.
  const [repeatCount, setRepeatCount] = useState(0);
  const viewportRef = useRef<HTMLDivElement>(null);
  const groupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const viewport = viewportRef.current;
    const group = groupRef.current;
    if (!viewport || !group) {
      setRepeatCount(0);
      return;
    }
    const measure = () => {
      const width = group.scrollWidth;
      const viewportWidth = viewport.clientWidth;
      setRepeatCount(width > 0 && viewportWidth > 0 ? Math.max(1, Math.ceil(viewportWidth / width)) : 0);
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
  }, [live]);

  const repeats = Array.from({ length: Math.max(1, repeatCount) }, (_, index) => index);
  const count = live.length;

  if (count === 0) {
    // Nothing is in play. Say so in one slim row rather than disappearing (a
    // section that vanishes and reappears is worse than a quiet one) or
    // padding the strip with fixtures, which would break its whole promise.
    return (
      <section
        aria-labelledby="live-ticker-heading"
        className="border-y border-white/10 bg-background-deep"
      >
        <div className="mx-auto flex min-h-9 max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5 sm:px-6">
          <div className="flex items-center gap-2">
            <Radio className="h-4 w-4 text-white/40" aria-hidden="true" />
            <h2
              id="live-ticker-heading"
              className="font-display text-sm font-semibold uppercase tracking-wide text-white"
            >
              Live now
            </h2>
          </div>
          <div role="status" className="ml-auto flex min-w-0 flex-wrap items-center gap-2 text-xs text-white/75">
            <span>No matches in play right now.</span>
            <Link to="/matches" className="font-semibold text-accent hover:underline">
              Match Center{" "}
              <ArrowRight className="inline h-3 w-3" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="live-ticker-heading"
      className="border-y border-white/10 bg-background-deep"
    >
      <div className="mx-auto max-w-7xl px-4 py-2 sm:px-6">
        <div className="mb-1.5 flex min-w-0 flex-col items-start gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4 sm:gap-y-1">
          <div className="flex items-center gap-2">
            <Radio className="h-4 w-4 text-accent-success" aria-hidden="true" />
            <h2
              id="live-ticker-heading"
              className="font-display text-sm font-semibold uppercase tracking-wide text-white"
            >
              Live now
            </h2>
            <span className="rounded-full border border-accent-success/30 bg-accent-success/10 px-2 py-0.5 text-[10px] font-bold tabular-nums text-accent-success">
              {count} {count === 1 ? 'match' : 'matches'}
            </span>
          </div>
          <span className="max-w-full break-words text-[11px] text-white/60 sm:text-right">
            In play only · minute and score · updates every 30s
          </span>
        </div>
        <div
          role="region"
          aria-label="Live match ticker"
          ref={viewportRef}
          className="trending-ticker-viewport min-w-0 max-w-full touch-pan-x overscroll-x-contain overflow-x-auto"
          tabIndex={0}
        >
          <div
            data-testid="live-ticker-track"
            className={`trending-ticker-track flex w-max ${repeatCount > 0 ? 'trending-ticker-scrolling' : ''}`}
            style={{ '--ticker-duration': `${Math.max(24, repeats.length * count * 7)}s` } as React.CSSProperties}
          >
            <div className="flex shrink-0" data-testid="live-ticker-loop">
              {repeats.map((index) => (
                <div
                  key={index}
                  ref={index === 0 ? groupRef : undefined}
                  data-testid={index === 0 ? 'live-ticker-group' : 'live-ticker-extra'}
                  className={`flex shrink-0 gap-2.5 pr-2.5 ${index > 0 ? 'trending-ticker-duplicate' : ''}`}
                  aria-hidden={index > 0 ? true : undefined}
                >
                  {live.map((match) => (
                    <LiveCard
                      key={`${match.sport}-${match.id}`}
                      match={match}
                      onOpen={onMatchClick}
                      duplicate={index > 0}
                    />
                  ))}
                </div>
              ))}
            </div>
            {repeatCount > 0 && (
              <div className="trending-ticker-duplicate flex shrink-0" aria-hidden="true" data-testid="live-ticker-copy">
                {repeats.map((index) => (
                  <div key={index} className="flex shrink-0 gap-2.5 pr-2.5">
                    {live.map((match) => (
                      <LiveCard
                        key={`${match.sport}-${match.id}`}
                        match={match}
                        onOpen={onMatchClick}
                        duplicate
                      />
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export default LiveMatchTicker;
