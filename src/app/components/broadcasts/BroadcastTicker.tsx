// The sport-aware ticker for the basketball pages.
//
// The global strip used to be a football predictions marquee on every route,
// which is wrong twice on an NBA page: it is the wrong sport, and nothing on it
// is watchable. This reads the same keyless catalogue as /broadcasts — V1 is the
// intended source for basketball, because V2 serves football only — so every
// tile is a match that actually has a feed attached.
//
// The tiles are `PlayCard` itself, not a lookalike: the same composed artwork,
// the same per-team tints (see teamTint.ts), the same score rules — a scheduled
// fixture shows `vs`, never an invented 0 - 0. That means the ticker and the
// broadcasts page can never drift apart visually.
//
// Live matches lead; upcoming ones follow, so the band is useful even when
// nothing is on right now.

import { useEffect, useState } from 'react';
import { loadBroadcastListing, type SportSrcMatch } from '@/app/services/sportSrcStreams';
import { PlayCard } from './PlayCard';

/**
 * How often the strip refreshes.
 *
 * One minute, matching the cache window it asks for: a live score that lags two
 * refreshes is worse than no ticker, and V1 is keyless so this spends no part of
 * the metered V2 allowance.
 */
export const TICKER_REFRESH_MS = 60_000;

/** Enough to fill a wide screen without turning the band into a carousel. */
export const TICKER_LIVE_LIMIT = 6;
export const TICKER_UPCOMING_LIMIT = 6;

/**
 * Fewer cards than this and a marquee is the wrong shape.
 *
 * The track is drawn twice to loop seamlessly, so four cards put eight tiles on
 * it — roughly 1,750 px, enough to fill a desktop band. Under that the strip is
 * a slow drift across mostly empty gradient, which reads as a broken marquee
 * rather than as thin coverage. Thin coverage is real: the baseball catalogue
 * carried one scheduled game and tennis one 24/7 channel when this was wired.
 */
export const TICKER_SPARSE_LIMIT = 4;

/**
 * Fixtures first, then anything else (a 24/7 channel has no teams but is still
 * broadcast), deduplicated across the two lists and capped.
 */
export function pickTickerMatches(
  live: SportSrcMatch[],
  upcoming: SportSrcMatch[],
): SportSrcMatch[] {
  const fixturesFirst = (rows: SportSrcMatch[]) =>
    [...rows].sort((a, b) =>
      a.kind === b.kind ? 0 : a.kind === 'fixture' ? -1 : 1,
    );

  const liveRows = fixturesFirst(live).slice(0, TICKER_LIVE_LIMIT);

  // V1's "upcoming" filter is `status !== finished`, so it also returns what is
  // live right now. Those must not eat the upcoming slots — the live ones are
  // already leading the strip.
  const listed = new Set(liveRows.map((match) => match.id));
  const upcomingRows = fixturesFirst(upcoming)
    .filter((match) => !listed.has(match.id))
    .slice(0, TICKER_UPCOMING_LIMIT);

  return [...liveRows, ...upcomingRows];
}

const TICKER_CSS = `
.broadcast-ticker {
  position: relative;
  z-index: 10;
  width: 100%;
  padding: 10px 0;
  overflow: hidden;
  background: linear-gradient(90deg, #0d1117 0%, #1a1f26 50%, #0d1117 100%);
  border-bottom: 1px solid rgba(74, 74, 74, 0.3);
}

.broadcast-ticker-track {
  display: flex;
  width: max-content;
  animation: broadcast-ticker-scroll 80s linear infinite;
  will-change: transform;
}

.broadcast-ticker-row {
  display: flex;
  gap: 12px;
  padding-right: 12px;
}

/* Reading a card should not be a race. */
.broadcast-ticker:hover .broadcast-ticker-track,
.broadcast-ticker:focus-within .broadcast-ticker-track {
  animation-play-state: paused;
}

/*
 * Too few cards to fill the band: centre them and hold still. The duplicate
 * pass is what the -50% loop needs, so it goes with the animation.
 */
.broadcast-ticker[data-sparse] {
  overflow-x: auto;
}

.broadcast-ticker[data-sparse] .broadcast-ticker-track {
  width: 100%;
  justify-content: center;
  animation: none;
}

.broadcast-ticker[data-sparse] .broadcast-ticker-row:last-child {
  display: none;
}

@keyframes broadcast-ticker-scroll {
  from { transform: translateX(0); }
  to { transform: translateX(-50%); }
}

@media (prefers-reduced-motion: reduce) {
  /* No loop, so the duplicated pass would just be the same cards again. */
  .broadcast-ticker { overflow-x: auto; }
  .broadcast-ticker-track { animation: none; }
  .broadcast-ticker-row:last-child { display: none; }
}
`;

export interface BroadcastTickerProps {
  /** Provider category, e.g. `basketball`. */
  sport?: string;
}

export function BroadcastTicker({ sport = 'basketball' }: BroadcastTickerProps) {
  const [rows, setRows] = useState<SportSrcMatch[]>([]);

  useEffect(() => {
    let cancelled = false;
    setRows([]);

    const load = async () => {
      // One failing half must not blank the other: showing tonight's games when
      // the live lookup failed is better than showing nothing at all.
      const [live, upcoming] = await Promise.allSettled([
        loadBroadcastListing(sport, 'inprogress', { maxAgeMs: TICKER_REFRESH_MS }),
        loadBroadcastListing(sport, 'upcoming', { maxAgeMs: TICKER_REFRESH_MS }),
      ]);

      if (cancelled) return;

      const next = pickTickerMatches(
        live.status === 'fulfilled' ? live.value.matches : [],
        upcoming.status === 'fulfilled' ? upcoming.value.matches : [],
      );

      // A ticker is decoration above someone else's page: a refresh that fails
      // outright keeps what is already on screen rather than blanking the band.
      // A refresh that succeeds with nothing on the card, though, must clear it
      // — otherwise the last game would wear a live badge until the tab closed.
      const failed = live.status === 'rejected' || upcoming.status === 'rejected';
      if (next.length > 0 || !failed) setRows(next);
    };

    void load();
    const timer = setInterval(load, TICKER_REFRESH_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [sport]);

  if (rows.length === 0) return null;

  const label = sport.replace(/-/g, ' ');
  const sparse = rows.length < TICKER_SPARSE_LIMIT;

  return (
    <section
      aria-label={`Live and upcoming ${label} broadcasts`}
      className="broadcast-ticker"
      data-sparse={sparse ? '' : undefined}
    >
      <div className="broadcast-ticker-track">
        <div className="broadcast-ticker-row">
          {rows.map((match) => (
            <div key={match.id} className="w-[210px] shrink-0">
              <PlayCard match={match} showLeague={false} />
            </div>
          ))}
        </div>
        {/*
          The second pass makes the loop seamless. It is decoration, so it is
          inert and hidden from assistive tech — otherwise every broadcast would
          appear twice in the tab order with the same name.
        */}
        <div className="broadcast-ticker-row">
          {rows.map((match) => (
            <div key={`copy-${match.id}`} className="w-[210px] shrink-0">
              <PlayCard match={match} showLeague={false} decorative />
            </div>
          ))}
        </div>
      </div>

      <style>{TICKER_CSS}</style>
    </section>
  );
}

export default BroadcastTicker;
