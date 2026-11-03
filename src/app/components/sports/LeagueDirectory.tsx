import { useMemo } from 'react';
import { ChevronDown } from 'lucide-react';
import type { LeagueChip } from './SportMatchBrowser';
import type { LiveMatch } from '@/app/data/sportsData';

/**
 * Where each basketball competition belongs, for the league directory.
 *
 * A classification of the competitions themselves — the NBA, WNBA, G League,
 * Summer League and NCAA are North American; the NBL is Australia/New Zealand;
 * FIBA and the Olympics are international — not a claim about the feed. It is
 * the same grouping the reference design uses, and it is what lets the rail
 * say "United States" over six competitions without inventing a country per
 * fixture.
 */
const REGIONS: Record<string, string> = {
  nba: 'United States',
  'g-league': 'United States',
  summer: 'United States',
  wnba: 'United States',
  ncaam: 'United States',
  ncaaw: 'United States',
  nbl: 'Oceania',
  intl: 'International',
};

/** Order the groups the way a basketball fan reads them. */
const REGION_ORDER = ['United States', 'Oceania', 'International'];

interface LeagueDirectoryProps {
  /** The page's own competition chips — the same objects the board filters by. */
  chips: LeagueChip[];
  /** Rows on the board right now, for the per-competition counts. */
  matches: LiveMatch[];
  /** Selected competition, or null for "all competitions". */
  chipKey: string | null;
  onSelect: (key: string | null) => void;
  /** Competition the page is about, highlighted even when nothing is on. */
  homeKey?: string;
}

/**
 * The competition directory the basketball pages stand on.
 *
 * The reference layout puts a league list down the left of the board; this is
 * that column, built from the page's own competition chips and the rows the
 * board is actually holding. Two rules keep it honest:
 *
 *   • it only lists competitions present in the feed — the same rule the chips
 *     already follow — so a tap can never lead to a competition the board has
 *     no games for;
 *   • the count is the live count of rows, so "NBA · 3" means three NBA games
 *     on this page right now, not a season total.
 */
export function LeagueDirectory({
  chips,
  matches,
  chipKey,
  onSelect,
  homeKey,
}: LeagueDirectoryProps) {
  /** Count per chip over the whole board (not the search-narrowed list). */
  const counts = useMemo(() => {
    const byChip = new Map<string, number>();
    for (const chip of chips) {
      byChip.set(chip.key, matches.filter((match) => chip.test(match.league)).length);
    }
    return byChip;
  }, [chips, matches]);

  const groups = useMemo(() => {
    const byRegion = new Map<string, LeagueChip[]>();
    for (const chip of chips) {
      const region = REGIONS[chip.key] ?? 'Other';
      const bucket = byRegion.get(region);
      if (bucket) bucket.push(chip);
      else byRegion.set(region, [chip]);
    }
    return [...byRegion.entries()].sort(
      ([a], [b]) =>
        (REGION_ORDER.indexOf(a) + 1 || REGION_ORDER.length + 1) -
        (REGION_ORDER.indexOf(b) + 1 || REGION_ORDER.length + 1),
    );
  }, [chips]);

  if (chips.length === 0) return null;

  return (
    <nav
      aria-label="Basketball competitions"
      data-testid="league-directory"
      // One node, two shapes: a sideways strip on phones so the rail never
      // pushes the board down, and the column the reference layout shows from
      // `lg` up. Rendering it twice would put two identical navigation
      // landmarks in the document.
      className="flex gap-2 overflow-x-auto pb-2 lg:block lg:space-y-5 lg:overflow-visible lg:rounded-xl lg:border lg:border-border lg:bg-card lg:p-3"
    >
      <div className="hidden items-center justify-between gap-2 px-1 lg:flex">
        <h2 className="text-xs font-bold uppercase tracking-widest text-text-tertiary">
          Popular Leagues
        </h2>
        <span className="text-[11px] text-text-tertiary">{matches.length} on the board</span>
      </div>

      {groups.map(([region, regionChips]) => (
        <div key={region} className="contents lg:block">
          {/* The group heading is for the column; on phones the strip is a
              single row of competitions and a heading per region would only
              push the board further down. */}
          <p className="mb-1.5 hidden items-center gap-1 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground lg:flex">
            <ChevronDown className="h-3 w-3 text-text-tertiary" aria-hidden="true" />
            {region}
          </p>
          <ul className="contents lg:block lg:space-y-1">
            {regionChips.map((chip) => {
              const count = counts.get(chip.key) ?? 0;
              const selected = chipKey === chip.key;
              const home = !selected && homeKey === chip.key;
              return (
                <li key={chip.key} className="shrink-0 lg:shrink">
                  <button
                    type="button"
                    onClick={() => onSelect(selected ? null : chip.key)}
                    aria-pressed={selected}
                    aria-label={`${chip.label} — ${count} ${count === 1 ? 'game' : 'games'} on the board`}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
                      selected
                        ? 'bg-accent/15 font-semibold text-accent'
                        : home
                          ? 'bg-surface-raised font-medium text-foreground'
                          : 'text-text-secondary hover:bg-surface-raised hover:text-foreground'
                    } whitespace-nowrap lg:whitespace-normal`}
                  >
                    <span
                      aria-hidden="true"
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-md text-[9px] font-black uppercase ${
                        selected ? 'bg-accent text-background' : 'bg-surface-raised text-text-secondary'
                      }`}
                    >
                      {chip.label.replace(/[^A-Za-z]/g, '').slice(0, 3) || '•'}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{chip.label}</span>
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                        count > 0
                          ? 'bg-accent/15 text-accent'
                          : 'bg-surface-raised text-text-tertiary'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      {chipKey !== null && (
        <button
          type="button"
          onClick={() => onSelect(null)}
          className="shrink-0 whitespace-nowrap rounded-lg border border-border bg-card px-3 py-2 text-xs font-semibold text-text-secondary transition-colors hover:bg-surface-raised hover:text-foreground lg:w-full lg:whitespace-normal lg:px-2 lg:py-1.5"
        >
          All competitions
        </button>
      )}
    </nav>
  );
}

export default LeagueDirectory;
