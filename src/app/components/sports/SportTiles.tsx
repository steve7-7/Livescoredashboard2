import React, { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Pin } from 'lucide-react';
import { LiveMatch, SPORT_LANDINGS, Sport } from '@/app/data/sportsData';

/**
 * The "today in sport" tile grid — the dashboard's front door for people who
 * don't yet know the app follows nine sports. One tile per entry in
 * SPORT_LANDINGS (so new sports join the grid automatically), each carrying
 * what its slice of the live feed holds right now: a live/on-board count and
 * up to two real scorelines (in-play first, then the next to start, then the
 * latest results). A quiet slate says so plainly instead of faking numbers.
 *
 * Three deliberate interactions per tile: clicking the tile anywhere but the
 * chrome filters the scoreboard below (again to clear), the sport name opens
 * its hub page, and the pin keeps that sport at the front of the grid across
 * visits (localStorage).
 */

interface SportTilesProps {
  matches: LiveMatch[];
  sport: Sport;
  onSportChange: (sport: Sport) => void;
}

const PIN_KEY = 'scorehub.pinned-sports';

/** Stored pin order, pruned of anything no longer in the landing config. */
function readPins(): string[] {
  try {
    const raw = window.localStorage.getItem(PIN_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = new Set<string>(SPORT_LANDINGS.map((e) => e.key));
    return parsed.filter((k): k is string => typeof k === 'string' && valid.has(k));
  } catch {
    return [];
  }
}

function writePins(next: string[]): void {
  try {
    window.localStorage.setItem(PIN_KEY, JSON.stringify(next));
  } catch {
    /* storage may be unavailable (private mode); pins just don't persist */
  }
}

const isLive = (m: LiveMatch) => m.status === 'live' || m.status === 'halftime';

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
  const [pinned, setPinned] = useState<string[]>(readPins);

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

  const ordered = useMemo(() => {
    if (pinned.length === 0) return SPORT_LANDINGS;
    const front = SPORT_LANDINGS.filter((e) => pinned.includes(e.key)).sort(
      (a, b) => pinned.indexOf(a.key) - pinned.indexOf(b.key),
    );
    return [...front, ...SPORT_LANDINGS.filter((e) => !pinned.includes(e.key))];
  }, [pinned]);

  const togglePin = (key: Exclude<Sport, 'all'>) => {
    const next = pinned.includes(key) ? pinned.filter((k) => k !== key) : [key, ...pinned];
    setPinned(next);
    writePins(next);
  };

  const select = (key: Exclude<Sport, 'all'>) => {
    onSportChange(sport === key ? 'all' : key);
    document.getElementById('live-scores')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section aria-labelledby="sport-tiles-heading" className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
      <div className="mb-3">
        <h2 id="sport-tiles-heading" className="text-lg font-semibold text-foreground">
          Today&apos;s sports
        </h2>
        <p className="text-xs text-text-tertiary">
          Tap a card to filter the scoreboard — pin the sports you follow, click the name to
          open its hub.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="sport-tiles-grid">
        {ordered.map((entry) => {
          const rows = bySport.get(entry.key) ?? [];
          const liveCount = rows.filter(isLive).length;
          const preview = previewRows(rows);
          const logo = rows.find((r) => r.leagueLogo)?.leagueLogo;
          const active = sport === entry.key;
          const isPinned = pinned.includes(entry.key);
          return (
            <article
              key={entry.key}
              data-testid={`sport-tile-${entry.key}`}
              className={`group relative rounded-xl border p-4 transition-all hover:-translate-y-0.5 ${
                active
                  ? 'border-accent/60 bg-accent/10'
                  : isPinned
                    ? 'border-accent/30 bg-card'
                    : 'border-border bg-card hover:border-accent/40'
              }`}
            >
              {/* Stretched filter action: the whole tile is the target… */}
              <button
                type="button"
                onClick={() => select(entry.key)}
                aria-pressed={active}
                aria-label={`Show ${entry.label} matches on the board`}
                className="absolute inset-0 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
              />
              {/* …while the chrome stays interactive on top of it. */}
              <div className="pointer-events-none relative flex items-center gap-3">
                {logo ? (
                  <img src={logo} alt="" className="h-8 w-8 shrink-0 rounded-lg bg-background object-contain p-1" />
                ) : (
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[10px] font-black text-white"
                    style={{ backgroundColor: entry.color }}
                    aria-hidden
                  >
                    {entry.label.replace(/[^A-Za-z ]/g, '').split(' ')[0].slice(0, 3).toUpperCase()}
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
                  {liveCount > 0 ? (
                    <span className="inline-flex items-center gap-1.5 text-accent-success">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent-success" aria-hidden />
                      {liveCount} live
                    </span>
                  ) : rows.length > 0 ? (
                    <span className="tabular-nums text-text-secondary">{rows.length} on the board</span>
                  ) : (
                    <span className="text-text-tertiary">Match day</span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => togglePin(entry.key)}
                  aria-pressed={isPinned}
                  aria-label={`${isPinned ? 'Unpin' : 'Pin'} ${entry.label} ${isPinned ? 'from' : 'to'} top`}
                  title={isPinned ? 'Unpin — back to default order' : 'Pin — keep first on every visit'}
                  className={`pointer-events-auto rounded-md p-1.5 transition-colors ${
                    isPinned ? 'text-accent' : 'text-text-tertiary hover:text-accent'
                  }`}
                >
                  <Pin className={`h-3.5 w-3.5 ${isPinned ? 'fill-current' : ''}`} />
                </button>
              </div>

              <div className="pointer-events-none relative mt-3 min-h-[2.5rem] space-y-1">
                {preview.length > 0 ? (
                  preview.map((match) => <PreviewRow key={match.id} match={match} />)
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
