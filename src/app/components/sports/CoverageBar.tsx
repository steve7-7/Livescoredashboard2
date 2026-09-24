import React, { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ChevronDown, Globe2, Info, X } from 'lucide-react';
import { LiveMatch, SPORT_LANDINGS, Sport } from '@/app/data/sportsData';
import { ESPN_MATCH_LEAGUES } from '@/app/services/espnMatches';

/**
 * The dashboard's coverage band — the one place the app plainly states what
 * it follows, in numbers it can back up. Everything is derived, never typed:
 * the live total counts the feed, the board total comes from the ESPN
 * registry itself, and the "all competitions" directory is the registry
 * grouped by sport. Wiring a new sport (boards + landing route) makes it
 * appear here with no edits to this file.
 *
 * Sits under the SportTiles grid (which owns the per-sport chips now); this
 * band keeps the summary line, the active-filter readout, the directory and
 * the first-visit ribbon explaining the model in one breath — dismissing it
 * persists.
 */

interface CoverageBarProps {
  matches: LiveMatch[];
  sport: Sport;
  onSportChange: (sport: Sport) => void;
}

const RIBBON_KEY = 'scorehub.coverage-ribbon-dismissed';

function readRibbonDismissed(): boolean {
  try {
    return window.localStorage.getItem(RIBBON_KEY) === '1';
  } catch {
    return true; // No storage (SSR/prerender): skip the ribbon rather than flicker it.
  }
}

export function CoverageBar({ matches, sport, onSportChange }: CoverageBarProps) {
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [ribbonDismissed, setRibbonDismissed] = useState(readRibbonDismissed);

  // Registry grouped once per mount — it's static config, not user data.
  const boardsBySport = useMemo(() => {
    const map = new Map<Exclude<Sport, 'all'>, string[]>();
    for (const board of ESPN_MATCH_LEAGUES) {
      const list = map.get(board.sport);
      if (list) list.push(board.label);
      else map.set(board.sport, [board.label]);
    }
    return map;
  }, []);

  const totalLive = matches.reduce(
    (n, m) => n + (m.status === 'live' || m.status === 'halftime' ? 1 : 0),
    0,
  );

  const dismissRibbon = () => {
    setRibbonDismissed(true);
    try {
      window.localStorage.setItem(RIBBON_KEY, '1');
    } catch {
      /* storage may be unavailable (private mode); the ribbon just returns later */
    }
  };

  return (
    <section
      aria-label="Competition coverage"
      className="mx-auto max-w-7xl px-4 pt-6 sm:px-6"
      data-testid="coverage-bar"
    >
      {!ribbonDismissed && (
        <div className="mb-3 flex items-start gap-3 rounded-xl border border-accent/30 bg-accent/5 px-4 py-3 text-sm">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          <p className="text-text-secondary">
            <span className="font-semibold text-foreground">
              {ESPN_MATCH_LEAGUES.length} scoreboard feeds across {SPORT_LANDINGS.length} sports.
            </span>{' '}
            Scores refresh automatically, every competition on this page is polled — and ★ on
            any match card follows its teams for goal alerts.
          </p>
          <button
            type="button"
            onClick={dismissRibbon}
            aria-label="Dismiss coverage note"
            className="ml-auto shrink-0 rounded p-1 text-text-tertiary transition-colors hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="rounded-xl border border-border bg-card px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-sm text-text-secondary">
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <span
                className={`h-2 w-2 rounded-full ${
                  totalLive > 0 ? 'animate-pulse bg-accent-success' : 'bg-text-tertiary/50'
                }`}
                aria-hidden
              />
              {totalLive > 0 ? `${totalLive} live right now` : 'Nothing in play'}
            </span>
            {' · '}
            {SPORT_LANDINGS.length} sports · {ESPN_MATCH_LEAGUES.length} competitions tracked
          </p>

          <button
            type="button"
            onClick={() => setDirectoryOpen((v) => !v)}
            aria-expanded={directoryOpen}
            aria-controls="coverage-directory"
            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:border-accent/50 hover:text-accent"
          >
            <Globe2 className="h-3.5 w-3.5" />
            What we cover
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${directoryOpen ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        {sport !== 'all' && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-text-secondary">
              Board filtered to{' '}
              <span className="font-semibold text-foreground">
                {SPORT_LANDINGS.find((e) => e.key === sport)?.label ?? sport}
              </span>
            </span>
            <button
              type="button"
              onClick={() => onSportChange('all')}
              className="rounded-lg border border-border bg-surface px-2.5 py-1 font-semibold text-text-secondary transition-colors hover:border-accent/50 hover:text-accent"
            >
              Show all sports
            </button>
          </div>
        )}

        {directoryOpen && (
          <div id="coverage-directory" className="mt-4 border-t border-border pt-4">
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {SPORT_LANDINGS.map((entry) => {
                const labels = boardsBySport.get(entry.key) ?? [];
                const shown = labels.slice(0, 6);
                const rest = labels.length - shown.length;
                return (
                  <li key={entry.key} className="rounded-lg border border-border bg-surface p-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <Link to={entry.href} className="text-sm font-semibold text-foreground hover:text-accent">
                        {entry.label}
                      </Link>
                      <span className="text-[11px] tabular-nums text-text-tertiary">
                        {labels.length} {labels.length === 1 ? 'board' : 'boards'}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-5 text-text-secondary">
                      {shown.join(' · ')}
                      {rest > 0 && <span className="text-text-tertiary"> · +{rest} more</span>}
                    </p>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-[11px] leading-4 text-text-tertiary">
              Off-season boards list nothing — fixtures and results appear on competition days.
              News desks run for every sport above (see{' '}
              <Link to="/sports-news" className="text-accent hover:underline">
                sports news
              </Link>
              ).
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

export default CoverageBar;
