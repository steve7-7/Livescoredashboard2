import React, { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Pin } from 'lucide-react';
import { LiveMatch, SPORT_LANDINGS, Sport } from '@/app/data/sportsData';
import { orderSportsWithPins, usePinnedSports } from '@/app/hooks/usePinnedSports';
import { crestImageUrl } from '@/app/services/teamCrest';

/**
 * The "today in sport" tiles — the dashboard's front door for people who
 * don't yet know the app follows nine sports. One entry per SPORT_LANDINGS
 * member (so new sports join automatically), each carrying what its slice of
 * the live feed holds right now: a live/on-board count and up to two real
 * scorelines (in-play first, then the next to start, then the latest
 * results). A quiet slate says so plainly instead of faking numbers.
 *
 * Two renderings of the same data: full horizontally scrollable cards from
 * `sm` up, and a compact chip strip on phones so nine sports never push the
 * match board multiple screens down. Same actions everywhere: the body filters the
 * scoreboard below (again to clear), the sport name opens its hub page, and
 * the pin keeps that sport at the front of the grid — and of the news rail —
 * across visits (shared pin store, see usePinnedSports).
 */

interface SportTilesProps {
  matches: LiveMatch[];
  sport: Sport;
  onSportChange: (sport: Sport) => void;
}

const isLive = (m: LiveMatch) => m.status === 'live' || m.status === 'halftime';

/** Short crest-less badge lettering for a landing label. */
function initialsOf(label: string): string {
  return label.replace(/[^A-Za-z ]/g, '').split(' ')[0].slice(0, 3).toUpperCase();
}

/** In-play results lead; else what's starting next; else what just finished. */
function previewRows(rows: LiveMatch[]): LiveMatch[] {
  const live = rows.filter(isLive);
  if (live.length > 0) return live.slice(0, 2);
  const upcoming = rows.filter((m) => m.status === 'scheduled');
  if (upcoming.length > 0) return upcoming.slice(0, 2);
  return rows.filter((m) => m.status === 'final').slice(0, 2);
}

function PreviewRow({ match }: { match: LiveMatch }) {
  const hasScore = match.status !== 'scheduled';
  return (
    <div
      className="flex items-baseline justify-between gap-2 text-xs leading-5"
      title={`${match.homeTeam} v ${match.awayTeam} · ${match.league}`}
    >
      <span className="truncate text-foreground">
        <b className="font-bold tabular-nums">{match.homeAbbr}</b>{' '}
        {hasScore ? (
          <span className="tabular-nums">
            {match.homeScore}–{match.awayScore}
          </span>
        ) : (
          <span className="text-text-tertiary">v</span>
        )}{' '}
        <b className="font-bold tabular-nums">{match.awayAbbr}</b>
      </span>
      <span
        className={`shrink-0 tabular-nums ${
          isLive(match) ? 'font-semibold text-accent-success' : 'text-text-tertiary'
        }`}
      >
        {match.time || '—'}
      </span>
    </div>
  );
}

const SportTiles: React.FC<SportTilesProps> = ({ matches, sport, onSportChange }) => {
  const [pinned, togglePin] = usePinnedSports();
  // League logos come from the live feed; a stale CDN path must not render a
  // broken image — failed URLs fall back to the sport-tint initials badge.
  const [failedLogos, setFailedLogos] = useState<ReadonlySet<string>>(new Set());
  const markLogoFailed = (url: string) =>
    setFailedLogos((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });

  const bySport = useMemo(() => {
    const map = new Map<Exclude<Sport, 'all'>, LiveMatch[]>();
    for (const m of matches) {
      if (m.sport === 'all') continue;
      const list = map.get(m.sport);
      if (list) list.push(m);
      else map.set(m.sport, [m]);
    }
    return map;
  }, [matches]);

  const ordered = useMemo(() => orderSportsWithPins(pinned), [pinned]);

  const select = (key: Exclude<Sport, 'all'>) => {
    onSportChange(sport === key ? 'all' : key);
    document.getElementById('live-scores')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // One derivation, both renderings: the card grid (sm+) and the phone chip
  // strip stay in lockstep — counts, previews, pin state and order alike.
  const tiles = ordered.map((entry) => {
    const rows = bySport.get(entry.key) ?? [];
    return {
      entry,
      rowCount: rows.length,
      liveCount: rows.filter(isLive).length,
      preview: previewRows(rows),
      logo: rows.find((r) => r.leagueLogo)?.leagueLogo,
      active: sport === entry.key,
      isPinned: pinned.includes(entry.key),
    };
  });

  return (
    <section aria-labelledby="sport-tiles-heading" className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="mb-4">
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-accent">Find your game</p>
        <h2 id="sport-tiles-heading" className="font-display mt-1 text-2xl font-semibold uppercase tracking-wide text-foreground">
          Today&apos;s sports
        </h2>
        <p className="mt-1 text-sm text-text-secondary">
          Explore every sport we cover. Filter the board, open a sport hub, or pin your favorites.
        </p>
      </div>

      {/* Phones get a single swipeable row; nine stacked cards was three
          screens of scroll before any score showed. */}
      <div
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] sm:hidden"
        data-testid="sport-tiles-strip"
      >
        {tiles.map((t) => (
          <div
            key={t.entry.key}
            data-testid={`sport-chip-${t.entry.key}`}
            className={`group relative flex shrink-0 snap-start items-center gap-2 rounded-full border py-1.5 pl-2 pr-2.5 ${
              t.active
                ? 'border-accent/60 bg-accent/10'
                : t.isPinned
                  ? 'border-accent/30 bg-card'
                  : 'border-border bg-card'
            }`}
          >
            <button
              type="button"
              onClick={() => select(t.entry.key)}
              aria-pressed={t.active}
              aria-label={`Filter the board to ${t.entry.label}`}
              className="absolute inset-0 rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
            />
            <div className="pointer-events-none relative flex items-center gap-1.5">
              {t.logo && !failedLogos.has(t.logo) ? (
                <img
                  src={crestImageUrl(t.logo, 20)}
                  alt=""
                  className="h-5 w-5 shrink-0 rounded-full bg-background object-contain p-0.5"
                  onError={() => t.logo && markLogoFailed(t.logo)}
                />
              ) : (
                <span
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[8px] font-black text-white"
                  style={{ backgroundColor: t.entry.color }}
                  aria-hidden
                >
                  {initialsOf(t.entry.label)}
                </span>
              )}
              <Link
                to={t.entry.href}
                title={`Open the ${t.entry.label} hub`}
                className="pointer-events-auto whitespace-nowrap text-xs font-semibold text-foreground hover:text-accent hover:underline"
              >
                {t.entry.label}
              </Link>
              {t.liveCount > 0 ? (
                <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold text-accent-success">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent-success" aria-hidden />
                  {t.liveCount} live
                </span>
              ) : t.rowCount > 0 ? (
                <span className="shrink-0 text-[10px] tabular-nums text-text-secondary">
                  {t.rowCount} on board
                </span>
              ) : null}
              <button
                type="button"
                onClick={() => togglePin(t.entry.key)}
                aria-pressed={t.isPinned}
                aria-label={`${t.isPinned ? 'Unpin' : 'Pin'} ${t.entry.label} ${t.isPinned ? 'from' : 'to'} top`}
                title={t.isPinned ? 'Unpin — back to default order' : 'Pin — keep first on every visit'}
                className={`pointer-events-auto rounded-full p-1 transition-colors ${
                  t.isPinned ? 'text-accent' : 'text-text-tertiary hover:text-accent'
                }`}
              >
                <Pin className={`h-3 w-3 ${t.isPinned ? 'fill-current' : ''}`} />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div role="region" aria-label="Today's sports cards" tabIndex={0} className="hidden snap-x gap-3 overflow-x-auto pb-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent sm:flex" data-testid="sport-tiles-grid">
        {tiles.map((t) => {
          const { entry } = t;
          return (
            <article
              key={entry.key}
              data-testid={`sport-tile-${entry.key}`}
              className={`group relative w-56 shrink-0 snap-start rounded-xl border p-3 transition-all hover:-translate-y-0.5 ${
                t.active
                  ? 'border-accent/60 bg-accent/10'
                  : t.isPinned
                    ? 'border-accent/30 bg-card'
                    : 'border-border bg-card hover:border-accent/40'
              }`}
            >
              {/* Stretched filter action: the whole tile is the target… */}
              <button
                type="button"
                onClick={() => select(entry.key)}
                aria-pressed={t.active}
                aria-label={`Show ${entry.label} matches on the board`}
                className="absolute inset-0 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
              />
              {/* …while the chrome stays interactive on top of it. */}
              <div className="pointer-events-none relative flex items-center gap-3">
                {t.logo && !failedLogos.has(t.logo) ? (
                  <img
                    src={crestImageUrl(t.logo, 32)}
                    alt=""
                    className="h-8 w-8 shrink-0 rounded-lg bg-background object-contain p-1"
                    onError={() => t.logo && markLogoFailed(t.logo)}
                  />
                ) : (
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[10px] font-black text-white"
                    style={{ backgroundColor: entry.color }}
                    aria-hidden
                  >
                    {initialsOf(entry.label)}
                  </span>
                )}
                <Link
                  to={entry.href}
                  title={`Open the ${entry.label} hub`}
                  className="pointer-events-auto font-semibold text-foreground hover:text-accent hover:underline"
                >
                  {entry.label}
                </Link>
                <span className="ml-auto shrink-0 text-[11px] font-semibold">
                  {t.liveCount > 0 ? (
                    <span className="inline-flex items-center gap-1.5 text-accent-success">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent-success" aria-hidden />
                      {t.liveCount} live
                    </span>
                  ) : t.rowCount > 0 ? (
                    <span className="tabular-nums text-text-secondary">{t.rowCount} on the board</span>
                  ) : (
                    <span className="text-text-tertiary">Match day</span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => togglePin(entry.key)}
                  aria-pressed={t.isPinned}
                  aria-label={`${t.isPinned ? 'Unpin' : 'Pin'} ${entry.label} ${t.isPinned ? 'from' : 'to'} top`}
                  title={t.isPinned ? 'Unpin — back to default order' : 'Pin — keep first on every visit'}
                  className={`pointer-events-auto rounded-md p-1.5 transition-colors ${
                    t.isPinned ? 'text-accent' : 'text-text-tertiary hover:text-accent'
                  }`}
                >
                  <Pin className={`h-3.5 w-3.5 ${t.isPinned ? 'fill-current' : ''}`} />
                </button>
              </div>

              <div className="pointer-events-none relative mt-3 min-h-[2.5rem] space-y-1">
                {t.preview.length > 0 ? (
                  t.preview.map((match) => <PreviewRow key={match.id} match={match} />)
                ) : (
                  <p className="text-xs leading-5 text-text-tertiary">
                    No games on the current slate — fixtures appear here on competition days.
                  </p>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};

export default SportTiles;
