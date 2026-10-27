import React, { useEffect, useRef, useState } from 'react';
import { Radio } from 'lucide-react';
import { PlayCard } from '@/app/components/broadcasts/PlayCard';
import { LiveTickerFallback } from './LiveTickerFallback';
import { useLiveBroadcasts, LIVE_TICKER_REFRESH_MS } from '@/app/hooks/useLiveBroadcasts';
import {
  LIVE_TICKER_SPORTS,
  competitionLabel,
  liveBroadcastKey,
} from '@/app/services/liveTicker';
import type { SportSrcMatch } from '@/app/services/sportSrcStreams';

/**
 * The home page's live ticker, sitting directly above the highlights feature.
 *
 * It shows **broadcasts**, not scoreboard rows: every card is a match the
 * provider is streaming right now, taken from the same catalogue /broadcasts
 * and /nba-scores read. That is what makes the card's play affordance honest —
 * there is a feed behind it — and it is why a card is a link to the match's own
 * page (`/broadcasts/<source>/<sport>/<id>`) rather than a button that opens a
 * statistics modal. A reader who taps a live card wants to watch it.
 *
 * Three rules the renderer keeps:
 *
 *   1. **In play means in play.** The listing is asked for `inprogress`, and
 *      `mergeLiveBroadcasts` drops anything that has finished, so a fixture or
 *      a result never reaches a strip labelled "Live now".
 *   2. **Never invent a clock or a score.** The live pill carries the provider's
 *      own words ("2nd half", "Q3"); when it sends none the card says `Live`.
 *      A match listed without a score shows `vs`, never a fabricated 0-0.
 *   3. **The card is the broadcast card.** It is `PlayCard` itself — the same
 *      plate, tints, crests, play button and width as the ticker on
 *      /nba-scores — so the two strips cannot drift apart.
 *
 * Ordering is stable on purpose (see `mergeLiveBroadcasts`): a marquee that
 * reshuffles when the five-minute refresh lands is impossible to read.
 */

/** Matches entering the strip are capped; see LIVE_TICKER_MAX. */
export interface LiveMatchTickerProps {
  /** Override for tests — the six provider categories the strip reads. */
  sports?: readonly string[];
  /** Override for tests — how often the catalogue is re-read. */
  refreshMs?: number;
}

/** `300000` → `5 min`; sub-minute intervals keep their seconds. */
function refreshLabel(ms: number): string {
  return ms >= 60_000 ? `${Math.round(ms / 60_000)} min` : `${Math.round(ms / 1000)}s`;
}

/** The provider's competition name, or its category when it sent a placeholder. */
function withCompetition(match: SportSrcMatch): SportSrcMatch {
  return { ...match, league: { ...match.league, name: competitionLabel(match) } };
}

export function LiveMatchTicker({
  sports = LIVE_TICKER_SPORTS,
  refreshMs = LIVE_TICKER_REFRESH_MS,
}: LiveMatchTickerProps = {}) {
  const { matches, loading, error } = useLiveBroadcasts(sports, refreshMs);

  // Each pass must be at least one viewport wide so translating by exactly half
  // the track never exposes a blank gap, even with a single live match.
  const [repeatCount, setRepeatCount] = useState(0);
  const viewportRef = useRef<HTMLDivElement>(null);
  const groupRef = useRef<HTMLDivElement>(null);

  const live = matches;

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

  const heading = (
    <div className="flex items-center gap-2">
      <Radio
        className={`h-4 w-4 ${count > 0 ? 'text-accent-success' : 'text-white/40'}`}
        aria-hidden="true"
      />
      <h2
        id="live-ticker-heading"
        className="font-display text-sm font-semibold uppercase tracking-wide text-white"
      >
        Live now
      </h2>
      {count > 0 && (
        <span className="rounded-full border border-accent-success/30 bg-accent-success/10 px-2 py-0.5 text-[10px] font-bold tabular-nums text-accent-success">
          {count} {count === 1 ? 'match' : 'matches'}
        </span>
      )}
    </div>
  );

  if (count === 0) {
    // Nothing is on. Say so in one line rather than disappearing (a section
    // that vanishes and reappears is worse than a quiet one) or padding the
    // strip with fixtures, which would break its whole promise. While the first
    // read is still in flight it says it is looking, instead of claiming the
    // night is over. `LiveTickerFallback` is the same row the dashboard renders
    // while this chunk loads, so nothing moves when it resolves.
    return (
      <LiveTickerFallback
        message={
          loading
            ? 'Checking live broadcasts…'
            : error
              ? 'The live broadcast listing is unavailable right now.'
              : 'No broadcasts in play right now.'
        }
      />
    );
  }

  return (
    <section
      aria-labelledby="live-ticker-heading"
      className="border-y border-white/10 bg-background-deep"
    >
      <div className="mx-auto max-w-7xl px-4 py-2 sm:px-6">
        <div className="mb-1.5 flex min-w-0 flex-col items-start gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4 sm:gap-y-1">
          {heading}
          <span className="max-w-full break-words text-[11px] text-white/60 sm:text-right">
            In play only · tap a card to watch · refreshes every {refreshLabel(refreshMs)}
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
                    <div
                      key={liveBroadcastKey(match)}
                      data-testid="live-ticker-card"
                      className="w-[210px] shrink-0"
                    >
                      <PlayCard
                        match={withCompetition(match)}
                        decorative={index > 0}
                      />
                    </div>
                  ))}
                </div>
              ))}
            </div>
            {repeatCount > 0 && (
              <div
                className="trending-ticker-duplicate flex shrink-0"
                aria-hidden="true"
                data-testid="live-ticker-copy"
              >
                {repeats.map((index) => (
                  <div key={index} className="flex shrink-0 gap-2.5 pr-2.5">
                    {live.map((match) => (
                      <div key={liveBroadcastKey(match)} className="w-[210px] shrink-0">
                        <PlayCard match={withCompetition(match)} decorative />
                      </div>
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
