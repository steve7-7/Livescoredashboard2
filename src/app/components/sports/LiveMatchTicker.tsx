import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Radio } from 'lucide-react';
import { SPORT_LANDINGS, type LiveMatch } from '@/app/data/sportsData';
import { navSportIcon } from '@/app/data/sportCategoryIcons';
import { Crest } from '@/app/components/ui/Crest';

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
function scoreLabel(match: LiveMatch): string {
  if (!Number.isFinite(match.homeScore) || !Number.isFinite(match.awayScore)) return '–';
  return `${match.homeScore}–${match.awayScore}`;
}

/** The spoken scoreline, kept in step with the printed one. */
function spokenScore(match: LiveMatch): string {
  if (!Number.isFinite(match.homeScore) || !Number.isFinite(match.awayScore)) {
    return 'score unavailable against';
  }
  return `${match.homeScore} to ${match.awayScore}`;
}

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
  const score = scoreLabel(match);
  const glyph = navSportIcon(match.sport);
  const spoken = spokenScore(match);

  return (
    <button
      type="button"
      onClick={() => onOpen(match)}
      tabIndex={duplicate ? -1 : 0}
      aria-label={`Live: ${match.homeTeam} ${spoken} ${match.awayTeam}, ${clock}, ${match.league}. Open match details`}
      className="group flex w-[calc(100vw-2rem)] max-w-72 shrink-0 items-center gap-2 rounded-lg border border-white/10 bg-surface/80 px-2.5 py-1.5 text-left transition-colors hover:border-accent/50 hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent sm:w-60 sm:max-w-none"
    >
      <span
        key={`${match.id}-${match.homeScore}-${match.awayScore}-${clock}`}
        className="trending-ticker-text min-w-0 flex-1"
      >
        <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-white/60">
          {glyph && (
            <span aria-hidden="true" className="text-[11px] leading-none">
              {glyph}
            </span>
          )}
          <span className="min-w-0 truncate">{match.league}</span>
        </span>
        <span className="mt-0.5 flex items-center gap-1 text-xs font-bold text-foreground">
          <Crest
            src={match.homeLogo}
            alt={match.homeTeam}
            fallback={match.homeAbbr}
            bgColor={match.homeColor}
            size={18}
            shape="circle"
          />
          <span title={match.homeTeam} className="min-w-0 truncate">
            {match.homeAbbr}
          </span>
          <span className="shrink-0 tabular-nums text-accent">{score}</span>
          <span title={match.awayTeam} className="min-w-0 truncate">
            {match.awayAbbr}
          </span>
          <Crest
            src={match.awayLogo}
            alt={match.awayTeam}
            fallback={match.awayAbbr}
            bgColor={match.awayColor}
            size={18}
            shape="circle"
          />
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-0.5">
        <span
          key={`${match.id}-${clock}`}
          className="trending-ticker-text inline-flex items-center gap-1 text-[10px] font-bold uppercase text-accent-success"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-accent-success" aria-hidden="true" />
          Live
        </span>
        <span
          key={`${match.id}-clock-${clock}`}
          className="trending-ticker-text max-w-20 truncate text-[11px] font-bold tabular-nums text-foreground"
        >
          {clock}
        </span>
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
