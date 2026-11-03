import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { CalendarClock, ChevronRight, Clock, Radio, RefreshCw } from 'lucide-react';
import type { LiveMatch, MatchStatus, Sport } from '@/app/data/sportsData';
import { matchPath } from '@/app/data/sportsData';
import { formatKickoffTime, formatMatchDay } from '@/app/services/matchTime';
import { relativeUpdated } from '@/app/services/freshness';
import { flagUrl, getLeagueMeta } from '@/app/services/leagueMeta';
import { useMatchOdds, type ResolvedOdds } from '@/app/hooks/useMatchOdds';
import { matchJoinKey } from '@/app/hooks/useSportPageMatches';
import type { LeagueTest, SportPageSource } from '@/app/hooks/useSportPageMatches';
import { formatPoint, formatLine } from '@/app/services/oddsFormat';
import { Crest } from '@/app/components/ui/Crest';
import { filterMatchesBySearch } from '@/app/utils/matchSearch';

type BrowserTab = 'all' | 'live' | 'halftime' | 'final' | 'scheduled' | 'schedule';

const TABS: { key: BrowserTab; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'live', label: 'Live' },
  { key: 'halftime', label: 'Half-time' },
  { key: 'final', label: 'Finished' },
  { key: 'scheduled', label: 'Upcoming' },
  { key: 'schedule', label: 'Schedule' },
];

const TAB_STATUS: Partial<Record<BrowserTab, MatchStatus>> = {
  live: 'live',
  halftime: 'halftime',
  final: 'final',
  scheduled: 'scheduled',
};

const SPORT_LABELS: Record<Exclude<Sport, 'all'>, string> = {
  football: 'Football',
  basketball: 'Basketball',
  soccer: 'Soccer',
  baseball: 'Baseball',
  tennis: 'Tennis',
  hockey: 'Hockey',
  golf: 'Golf',
  mma: 'MMA',
  motorsport: 'Formula 1',
};

/**
 * First-load placeholder for the match list: the real rows' shape (status
 * column, crest + team, score) painted in the list container so the page height
 * does not jump when the feed resolves. Purely decorative — the status text
 * above carries the accessible announcement.
 */
function MatchListSkeleton() {
  return (
    <div
      data-testid="match-list-skeleton"
      aria-hidden="true"
      className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface"
    >
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="flex animate-pulse items-center gap-3 px-3 py-3 sm:gap-4 sm:px-4">
          <span className="h-3 w-14 shrink-0 rounded bg-white/10 sm:w-[72px]" />
          <span className="flex min-w-0 flex-1 flex-col gap-2">
            <span className="flex items-center gap-2.5">
              <span className="h-[26px] w-[26px] shrink-0 rounded-full bg-white/10" />
              <span className="h-3 w-2/5 rounded bg-white/10" />
              <span className="ml-auto h-3 w-6 rounded bg-white/10" />
            </span>
            <span className="flex items-center gap-2.5">
              <span className="h-[26px] w-[26px] shrink-0 rounded-full bg-white/10" />
              <span className="h-3 w-1/3 rounded bg-white/10" />
              <span className="ml-auto h-3 w-6 rounded bg-white/10" />
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * Quarter label for a linescore entry: Q1–Q4, then overtime. Basketball games
 * cannot end tied, so anything past the fourth period is an OT session.
 */
export function periodLabel(index: number): string {
  if (index < 4) return `Q${index + 1}`;
  return index === 4 ? 'OT' : `OT${index - 3}`;
}

// The freshness strip and the news rail share one formatter.
export { relativeUpdated } from '@/app/services/freshness';

function statusLabel(status: MatchStatus): string {
  switch (status) {
    case 'live':
      return 'Live';
    case 'halftime':
      return 'Half-time';
    case 'final':
      return 'Final';
    case 'scheduled':
      return 'Upcoming';
  }
}

/** Day label for grouping: kickoff-derived when known, else the fixture's date. */
function scheduleDay(match: LiveMatch): string {
  return formatMatchDay(match.kickoffAt) ?? match.scheduleDate ?? 'Date TBD';
}

function kickoffMs(match: LiveMatch): number {
  const ms = match.kickoffAt ? new Date(match.kickoffAt).getTime() : NaN;
  return Number.isNaN(ms) ? Number.POSITIVE_INFINITY : ms;
}

const STATUS_RANK: Record<MatchStatus, number> = {
  live: 0,
  halftime: 1,
  scheduled: 2,
  final: 3,
};

/** Live-first within a competition; fixtures by kickoff, finals most-recent. */
function compareForLeague(a: LiveMatch, b: LiveMatch): number {
  const rank = STATUS_RANK[a.status] - STATUS_RANK[b.status];
  if (rank !== 0) return rank;
  if (a.status === 'scheduled') return kickoffMs(a) - kickoffMs(b);
  if (a.status === 'final') return kickoffMs(b) - kickoffMs(a);
  return 0;
}

function groupBy<T>(items: T[], keyOf: (item: T) => string): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const bucket = groups.get(key);
    if (bucket) bucket.push(item);
    else groups.set(key, [item]);
  }
  return Array.from(groups.entries());
}

/**
 * The competitions a chip list can actually offer.
 *
 * Only competitions present in the board get a chip — a chip that can only
 * lead to an empty view is worse than no chip. Exported because the basketball
 * pages render the same list a second time, in the left rail, and the two must
 * never disagree about what is on the board.
 */
export function visibleLeagueChips(chips: LeagueChip[] | undefined, matches: LiveMatch[]): LeagueChip[] {
  return (chips ?? []).filter((chip) => matches.some((match) => chip.test(match.league)));
}

function initialsOf(league: string): string {
  const initials = league
    .split(/\s+/)
    .map((word) => word[0])
    .filter(Boolean)
    .slice(0, 3)
    .join('')
    .toUpperCase();
  return initials || '•';
}

function Flag({ code, country, small }: { code: string; country: string; small?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <img decoding="async"
      src={flagUrl(code)}
      alt={`${country} flag`}
      title={country}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-[3px] object-cover ring-1 ring-border ${
        small ? 'h-3 w-4' : 'h-4 w-6'
      }`}
    />
  );
}

function LeagueMark({ src, league, small }: { src?: string; league: string; small?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (src && !failed) {
    return (
      <img decoding="async"
        src={src}
        alt=""
        aria-hidden="true"
        loading="lazy"
        onError={() => setFailed(true)}
        className={`shrink-0 object-contain ${small ? 'h-4 w-4' : 'h-6 w-6'}`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-md bg-accent/15 font-black text-accent ${
        small ? 'h-4 w-4 text-[7px]' : 'h-6 w-6 text-[9px]'
      }`}
    >
      {initialsOf(league)}
    </span>
  );
}

function StatusCell({ match }: { match: LiveMatch }) {
  if (match.status === 'live') {
    return (
      <span className="flex shrink-0 items-center gap-1.5 text-xs font-bold text-accent-success">
        <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-accent-success" />
        <span className="tabular-nums">{match.minute ?? match.time}</span>
      </span>
    );
  }
  if (match.status === 'halftime') {
    return (
      <span className="inline-flex shrink-0 items-center rounded-full border border-yellow-500/30 bg-yellow-500/10 px-2 py-0.5 text-[10px] font-bold uppercase text-yellow-300">
        HT
      </span>
    );
  }
  if (match.status === 'final') {
    return (
      <span className="shrink-0 text-xs font-bold uppercase text-text-tertiary">FT</span>
    );
  }
  const kickoff = formatKickoffTime(match.kickoffAt) ?? match.time;
  return (
    <span className="flex shrink-0 flex-col leading-tight">
      <span className="text-xs font-bold tabular-nums text-foreground">{kickoff}</span>
      <span className="mt-0.5 text-[11px] text-text-tertiary">{scheduleDay(match)}</span>
    </span>
  );
}

function TeamsCell({ match, showLeague }: { match: LiveMatch; showLeague?: boolean }) {
  const showScore = match.status !== 'scheduled';
  const meta = showLeague ? getLeagueMeta(match.league) : null;
  const rows = [
    {
      name: match.homeTeam,
      abbr: match.homeAbbr,
      logo: match.homeLogo,
      color: match.homeColor,
      score: match.homeScore,
      won: showScore && match.homeScore > match.awayScore,
      record: match.homeRecord,
      periods: match.homePeriods,
      form: match.homeForm,
    },
    {
      name: match.awayTeam,
      abbr: match.awayAbbr,
      logo: match.awayLogo,
      color: match.awayColor,
      score: match.awayScore,
      won: showScore && match.awayScore > match.homeScore,
      record: match.awayRecord,
      periods: match.awayPeriods,
      form: match.awayForm,
    },
  ];
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1.5">
      {showLeague && (
        <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-text-tertiary">
          {meta?.flagCodes.map((code) => (
            <Flag key={code} code={code} country={meta.country ?? match.league} small />
          ))}
          <LeagueMark
            src={match.leagueLogo}
            league={match.league}
            small
          />
          <span className="truncate">{match.league}</span>
        </span>
      )}
      {rows.map((row) => (
        <span key={row.abbr} className="flex min-w-0 flex-col">
          <span className="flex min-w-0 items-center gap-2.5">
            <Crest src={row.logo} alt={row.name} fallback={row.abbr} bgColor={row.color} size={26} />
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
              {row.name}
            </span>
            {/* Pro records (MMA fighters, NBA season records) ride next to the
                name when the feed ships them. */}
            {row.record && (
              <span className="shrink-0 text-[10px] tabular-nums text-text-tertiary">
                {row.record}
              </span>
            )}
            <span
              className={`shrink-0 text-base font-bold tabular-nums ${
                !showScore ? 'text-text-tertiary' : row.won ? 'text-foreground' : 'text-text-secondary'
              }`}
            >
              {showScore ? row.score : '–'}
            </span>
          </span>
          {/* Second line, basketball only: the quarter linescore and the
              last-five run. Both fields are set by the basketball board mapper
              and by nothing else, so no other sport can grow an extra line
              here — and a row without either renders nothing, as before. */}
          {(showScore && row.periods?.length) || row.form ? (
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-[36px] text-[10px] tabular-nums text-text-tertiary">
              {showScore && row.periods?.length ? (
                <>
                  <span className="sr-only">Quarter scores: </span>
                  {row.periods.map((value, index) => (
                    <span key={index} className="whitespace-nowrap">
                      <span className="font-semibold">{periodLabel(index)}</span> {value}
                    </span>
                  ))}
                </>
              ) : null}
              {row.form ? (
                <span className="flex items-center gap-0.5">
                  {/* "W W L W W" for screen readers; the pills are decoration. */}
                  <span className="sr-only">Last five: {row.form.split('').join(' ')}</span>
                  {row.form.split('').map((result, index) => (
                    <span
                      key={index}
                      aria-hidden="true"
                      className={`flex h-3.5 w-3.5 items-center justify-center rounded-[3px] text-[9px] font-bold ${
                        result === 'W'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-rose-500/15 text-rose-400'
                      }`}
                    >
                      {result}
                    </span>
                  ))}
                </span>
              ) : null}
            </span>
          ) : null}
        </span>
      ))}
      {match.note && (
        <span className="text-[10px] font-semibold uppercase tracking-wide text-text-tertiary">
          {match.note}
        </span>
      )}
    </span>
  );
}

/**
 * Prices for one fixture. `twoWay` sports (basketball) never show a draw box:
 * an NBA game cannot end level, so a draw price reaching the row from a
 * three-way feed would be a lie. `markets` adds the point markets those
 * readers actually use — the spread and the over/under total — when the feed
 * carries them.
 */
function OddsCell({
  odds,
  twoWay = false,
  markets = false,
}: {
  odds?: ResolvedOdds;
  twoWay?: boolean;
  markets?: boolean;
}) {
  if (!odds) {
    return (
      <span className="hidden shrink-0 text-[11px] text-text-tertiary sm:block">Odds soon</span>
    );
  }
  const boxes = [
    { label: '1', value: odds.home },
    ...(odds.draw != null && !twoWay ? [{ label: 'X', value: odds.draw }] : []),
    { label: '2', value: odds.away },
  ];
  const spreadLine = markets && odds.spread?.line != null ? formatPoint(odds.spread.line) : null;
  const totalLine = markets && odds.total?.line != null ? `O/U ${formatLine(odds.total.line)}` : null;
  const pointLabel = [
    spreadLine ? `spread ${spreadLine}` : null,
    totalLine ? `total ${totalLine.replace('O/U ', '')}` : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <span className="flex shrink-0 flex-col items-end gap-1">
      <span
        className="flex shrink-0 items-center gap-1"
        aria-label={`Odds: ${boxes.map((b) => `${b.label} ${b.value}`).join(', ')}${
          pointLabel ? `. ${pointLabel}` : ''
        }`}
      >
        {boxes.map((box) => (
          <span
            key={box.label}
            className="flex min-w-9 flex-col items-center rounded-md border border-border bg-surface-raised px-1.5 py-1"
          >
            <span className="text-[9px] font-bold uppercase text-text-tertiary">{box.label}</span>
            <span className="text-xs font-bold tabular-nums text-foreground">{box.value}</span>
          </span>
        ))}
      </span>
      {spreadLine || totalLine ? (
        <span
          aria-hidden="true"
          className="hidden shrink-0 items-center gap-1 text-[10px] tabular-nums text-text-tertiary sm:flex"
        >
          {spreadLine && <span>{spreadLine}</span>}
          {spreadLine && totalLine && <span>·</span>}
          {totalLine && <span>{totalLine}</span>}
        </span>
      ) : null}
    </span>
  );
}

/**
 * One match row. A real link to the Match Centre page (`/match/:id`) with
 * the "View match centre for X versus Y" accessible name.
 */
function MatchRow({
  match,
  odds,
  showLeague,
  demo,
  sport,
}: {
  match: LiveMatch;
  odds?: ResolvedOdds;
  showLeague?: boolean;
  demo?: boolean;
  sport: Exclude<Sport, 'all'>;
}) {
  return (
    <Link
      to={matchPath(match.id)}
      state={{ selectedMatch: match, demo: Boolean(demo) }}
      aria-label={`View match centre for ${match.homeTeam} versus ${match.awayTeam}`}
      className="group flex w-full items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-surface-raised sm:gap-4 sm:px-4"
    >
      <span className="sr-only">{statusLabel(match.status)}</span>
      <span className="w-14 shrink-0 sm:w-[72px]">
        <StatusCell match={match} />
      </span>
      <TeamsCell match={match} showLeague={showLeague} />
      {match.status === 'scheduled' && (
        <OddsCell odds={odds} twoWay={sport === 'basketball'} markets={sport === 'basketball'} />
      )}
      <ChevronRight className="hidden h-4 w-4 shrink-0 text-text-tertiary transition-all group-hover:translate-x-0.5 group-hover:text-accent sm:block" />
    </Link>
  );
}

function CompetitionGroup({
  league,
  matches,
  oddsByKey,
  demo,
  sport,
}: {
  league: string;
  matches: LiveMatch[];
  oddsByKey: Map<string, ResolvedOdds>;
  demo?: boolean;
  sport: Exclude<Sport, 'all'>;
}) {
  const meta = getLeagueMeta(league);
  const logo = matches.find((m) => m.leagueLogo)?.leagueLogo;
  const countryLogo = matches.find((m) => m.countryLogo)?.countryLogo;
  return (
    <div>
      <div className="mb-2 flex items-center gap-2 px-1">
        {meta.flagCodes.map((code) => (
          <Flag key={code} code={code} country={meta.country ?? league} />
        ))}
        {meta.flagCodes.length === 0 && countryLogo && (
          <img decoding="async"
            src={countryLogo}
            alt=""
            aria-hidden="true"
            loading="lazy"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="h-4 w-6 shrink-0 rounded-[3px] object-cover ring-1 ring-border"
          />
        )}
        <LeagueMark src={logo} league={league} />
        <h3 className="truncate text-sm font-bold text-foreground">{league}</h3>
        {meta.country && (
          <span className="hidden shrink-0 text-xs text-text-tertiary sm:inline">{meta.country}</span>
        )}
        <span className="ml-auto shrink-0 text-xs text-text-tertiary">
          {matches.length} {matches.length === 1 ? 'match' : 'matches'}
        </span>
      </div>
      <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
        {matches.map((match) => (
          <MatchRow
            key={match.id}
            match={match}
            demo={demo}
            sport={sport}
            odds={oddsByKey.get(matchJoinKey(match.homeTeam, match.awayTeam))}
          />
        ))}
      </div>
    </div>
  );
}

function ScheduleGroup({
  day,
  matches,
  oddsByKey,
  demo,
  sport,
}: {
  day: string;
  matches: LiveMatch[];
  oddsByKey: Map<string, ResolvedOdds>;
  demo?: boolean;
  sport: Exclude<Sport, 'all'>;
}) {
  return (
    <div>
      <div className="mb-2 flex items-center gap-2 px-1">
        <CalendarClock className="h-4 w-4 shrink-0 text-accent" />
        <h3 className="text-sm font-bold uppercase tracking-wide text-foreground">{day}</h3>
        <span className="ml-auto shrink-0 text-xs text-text-tertiary">
          {matches.length} {matches.length === 1 ? 'match' : 'matches'}
        </span>
      </div>
      <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
        {matches.map((match) => (
          <MatchRow
            key={match.id}
            match={match}
            demo={demo}
            showLeague
            sport={sport}
            odds={oddsByKey.get(matchJoinKey(match.homeTeam, match.awayTeam))}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * One competition chip inside a sport that spans several competitions — the
 * basketball page's NBA / WNBA / College split. Purely a client-side view: no
 * new URLs, no server round-trips.
 */
export interface LeagueChip {
  key: string;
  label: string;
  /** True when this chip covers the league label the feed stamped on a row. */
  test: LeagueTest;
}

export interface SportMatchBrowserProps {
  sport: Exclude<Sport, 'all'>;
  matches: LiveMatch[];
  source: SportPageSource;
  /** Global search query (?q=) — narrows the browser like the dashboard. */
  searchQuery?: string;
  /** Anchor id so a page-level jump nav can land on the match list. */
  id?: string;
  /** Freshness timestamp from the feed hook, shown as “Updated …”. */
  updatedAt?: number | null;
  /**
   * Competition pages list a board that is simply empty honestly; this is only
   * passed by pages whose hook was called with `honestEmpty`.
   */
  showEmptyNotice?: boolean;
  /**
   * Optional competition chips (basketball: NBA / WNBA / College). Only chips
   * whose competition is actually in the list are offered, so an off-season
   * board never shows a chip that can only lead to an empty view.
   */
  leagueChips?: LeagueChip[];
  /** Fires whenever the visitor picks a chip (or clears back to "All"). */
  onChipChange?: (chip: LeagueChip | null) => void;
  /**
   * Selected competition, when the page owns it.
   *
   * The basketball landing pages put the same competition list in a left rail,
   * so two controls now drive one filter. Passing the value in keeps the rail
   * and the chips in step; left undefined, the browser keeps its own state and
   * behaves exactly as before.
   */
  chipKey?: string | null;
  /** Fires when a chip inside the browser is picked (controlled mode). */
  onChipSelect?: (key: string | null) => void;
  /**
   * Competition pages keep their list on screen when a search matches nothing.
   *
   * A dedicated page (`/nfl-scores`) exists to show that competition's games;
   * letting one unlucky keyword replace the whole board with empty-state copy
   * answers the wrong question. The list stays, and a note above it says the
   * query found nothing there. Off by default: on a mixed sport board an
   * unmatched query must still be able to say so.
   */
  keepListOnUnmatchedSearch?: boolean;
}

/**
 * Full match browser for a single sport: status tabs (live, half-time,
 * finished, upcoming) plus a date-grouped schedule. Competitions render with
 * their country flag and crest; fixtures carry kickoff date, time and odds.
 *
 * The status tabs implement the ARIA tab pattern (roving tabindex, arrow/Home/
 * End keys) and the list they control is a tabpanel, so keyboard and
 * screen-reader users can move between lifecycle states without a pointer.
 */
export function SportMatchBrowser({
  sport,
  matches,
  source,
  searchQuery = '',
  id,
  updatedAt = null,
  showEmptyNotice = false,
  leagueChips,
  onChipChange,
  chipKey: controlledChipKey,
  onChipSelect,
  keepListOnUnmatchedSearch = false,
}: SportMatchBrowserProps) {
  const [tab, setTab] = useState<BrowserTab>('all');
  const { oddsByKey, bookmaker, isDemoOdds } = useMatchOdds(matches, source !== 'espn-live');
  const uid = useId();
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const panelId = `${uid}-panel`;
  const tabId = (key: BrowserTab) => `${uid}-tab-${key}`;

  const [ownChipKey, setOwnChipKey] = useState<string | null>(null);
  // Controlled when the page passes a key (the basketball rail), local otherwise
  // — every other landing page keeps exactly the behaviour it had.
  const controlled = controlledChipKey !== undefined;
  const chipKey = controlled ? controlledChipKey : ownChipKey;
  const setChipKey = (key: string | null) => {
    if (!controlled) setOwnChipKey(key);
    onChipSelect?.(key);
  };

  // Only competitions present in the feed get a chip; a chip that could only
  // lead to an empty board is worse than no chip at all.
  const chips = useMemo(() => visibleLeagueChips(leagueChips, matches), [leagueChips, matches]);
  const activeChip = chips.find((chip) => chip.key === chipKey) ?? null;

  // Notify the parent whenever the active chip changes so it can swap page
  // title/description/keywords (SEO) and any other per-chip chrome.
  useEffect(() => {
    if (!onChipChange) return;
    const chip = chips.find((c) => c.key === chipKey) ?? null;
    onChipChange(chip);
  }, [chipKey, chips, onChipChange]);

  const scopedMatches = useMemo(
    () => (activeChip ? matches.filter((m) => activeChip.test(m.league)) : matches),
    [matches, activeChip],
  );

  /**
   * The search-narrowed list. `filterMatchesBySearch` also understands the
   * competition's short name and the teams' abbreviations, so `nfl` finds
   * "National Football League" rows instead of emptying the board.
   */
  const searchFiltered = useMemo(
    () => filterMatchesBySearch(scopedMatches, searchQuery),
    [scopedMatches, searchQuery],
  );

  /**
   * A competition page keeps its own list when the keyword matches nothing:
   * the page's job is to show that competition's games, so the fixture list
   * stays and the note below explains why the query returned none of them.
   */
  const searchMissed = Boolean(searchQuery.trim()) && searchFiltered.length === 0 && scopedMatches.length > 0;
  const keepList = keepListOnUnmatchedSearch && searchMissed;
  const filtered = keepList ? scopedMatches : searchFiltered;

  /** Per-chip counts and the unscoped total, over the search-narrowed list. */
  const chipCounts = useMemo(() => {
    const searchScoped = filterMatchesBySearch(matches, searchQuery);
    const perChip = new Map<string, number>();
    for (const chip of chips) {
      perChip.set(chip.key, searchScoped.filter((m) => chip.test(m.league)).length);
    }
    return { perChip, total: searchScoped.length };
  }, [chips, matches, searchQuery]);

  const counts = useMemo(() => {
    const by: Record<BrowserTab, number> = {
      all: filtered.length,
      live: 0,
      halftime: 0,
      final: 0,
      scheduled: 0,
      schedule: 0,
    };
    for (const m of filtered) {
      by[m.status] += 1;
    }
    by.schedule = by.scheduled;
    return by;
  }, [filtered]);

  const groups = useMemo(() => {
    if (tab === 'schedule') {
      const fixtures = filtered
        .filter((m) => m.status === 'scheduled')
        .sort((a, b) => kickoffMs(a) - kickoffMs(b) || a.league.localeCompare(b.league));
      return {
        kind: 'schedule' as const,
        groups: groupBy(fixtures, scheduleDay).sort(([dayA, a], [dayB, b]) => {
          const byKickoff =
            Math.min(...a.map(kickoffMs)) - Math.min(...b.map(kickoffMs));
          return byKickoff !== 0 ? byKickoff : dayA.localeCompare(dayB);
        }),
      };
    }
    const status = TAB_STATUS[tab];
    const visible = (status ? filtered.filter((m) => m.status === status) : [...filtered]).sort(
      compareForLeague,
    );
    return { kind: 'league' as const, groups: groupBy(visible, (m) => m.league) };
  }, [filtered, tab]);

  const activeLabel = TABS.find((t) => t.key === tab)?.label ?? 'All';
  const anyOdds = useMemo(() => {
    if (oddsByKey.size === 0) return false;
    return filtered.some(
      (m) => m.status === 'scheduled' && oddsByKey.has(matchJoinKey(m.homeTeam, m.awayTeam)),
    );
  }, [filtered, oddsByKey]);

  // Re-render the freshness strip as time passes, so "Updated 2 min ago" cannot
  // go stale while the 60s feed poll is between responses. Only armed when the
  // page asks for the strip.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (updatedAt == null) return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [updatedAt]);

  /** Arrow/Home/End movement across the status tabs (ARIA tabs pattern). */
  const onTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = TABS.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const nextKey = TABS[nextIndex].key;
    setTab(nextKey);
    tabRefs.current[nextKey]?.focus();
  };

  const freshness = updatedAt != null ? relativeUpdated(updatedAt, now) : null;
  const isHonestEmpty = showEmptyNotice && source === 'no-events';
  const isLoading = source === 'loading' && groups.groups.length === 0;

  return (
    <section
      id={id}
      tabIndex={id ? -1 : undefined}
      aria-label={`${SPORT_LABELS[sport]} matches`}
      className="space-y-6"
    >
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="section-title text-xs text-accent">Full coverage</p>
          <h2 className="mt-1 text-2xl font-semibold text-foreground">
            {SPORT_LABELS[sport]} matches
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            {filtered.length} {filtered.length === 1 ? 'match' : 'matches'} found
          </p>
          {source === 'espn-live' && (
            <p
              role="status"
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-semibold text-accent"
            >
              <Radio className="h-3 w-3 shrink-0" />
              Live via ESPN
            </p>
          )}
          {source === 'loading' && (
            <p
              role="status"
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1 text-xs font-semibold text-text-secondary"
            >
              <Radio className="h-3 w-3 shrink-0 animate-pulse" />
              Updating live data…
            </p>
          )}
          {source === 'fallback-demo' && (
            <p
              role="status"
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-yellow-500/30 bg-yellow-500/10 px-3 py-1 text-xs font-semibold text-yellow-400"
            >
              <Radio className="h-3 w-3 shrink-0" />
              Demo data — live feed unavailable
            </p>
          )}
          {source === 'no-events' && !showEmptyNotice && (
            <p
              role="status"
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1 text-xs font-semibold text-text-secondary"
            >
              <RefreshCw className="h-3 w-3 shrink-0" />
              No games listed right now
            </p>
          )}
          {freshness && (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-text-tertiary">
              <Clock className="h-3 w-3 shrink-0" />
              <span>Updated {freshness}</span>
              {counts.live > 0 && (
                <span>
                  · <span className="text-accent-success">{counts.live} live</span>
                </span>
              )}
              {counts.scheduled > 0 && <span>· {counts.scheduled} upcoming</span>}
            </p>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Filter by match status"
          className="flex flex-wrap items-center gap-2"
        >
          {TABS.map((t, index) => (
            <button
              key={t.key}
              ref={(element) => {
                tabRefs.current[t.key] = element;
              }}
              id={tabId(t.key)}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              aria-controls={panelId}
              tabIndex={tab === t.key ? 0 : -1}
              onKeyDown={(event) => onTabKeyDown(event, index)}
              onClick={() => setTab(t.key)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all ${
                tab === t.key
                  ? 'border-accent/30 bg-accent/20 text-accent'
                  : 'border-transparent bg-white/5 text-white hover:bg-white/10'
              }`}
            >
              {t.label} · {counts[t.key]}
            </button>
          ))}
        </div>
      </div>

      {chips.length > 0 && (
        <div
          role="group"
          aria-label={`Filter by ${SPORT_LABELS[sport]} competition`}
          className="flex flex-wrap items-center gap-2"
        >
          {chips.length > 1 && (
            <button
              type="button"
              onClick={() => setChipKey(null)}
              aria-pressed={activeChip === null}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition-all ${
                activeChip === null
                  ? 'border-accent/30 bg-accent/20 text-accent'
                  : 'border-border bg-card text-text-secondary hover:bg-surface-raised'
              }`}
            >
              All competitions · {chipCounts.total}
            </button>
          )}
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={() => setChipKey(chip.key)}
              aria-pressed={activeChip?.key === chip.key}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition-all ${
                activeChip?.key === chip.key
                  ? 'border-accent/30 bg-accent/20 text-accent'
                  : 'border-border bg-card text-text-secondary hover:bg-surface-raised'
              }`}
            >
              {chip.label} · {chipCounts.perChip.get(chip.key) ?? 0}
            </button>
          ))}
        </div>
      )}

      {keepList && (
        <p
          role="status"
          data-testid="search-missed-note"
          className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-text-secondary"
        >
          No {SPORT_LABELS[sport]} matches for “{searchQuery.trim()}” — showing every{' '}
          {SPORT_LABELS[sport]} match instead.
        </p>
      )}

      <div id={panelId} role="tabpanel" aria-labelledby={tabId(tab)} className="space-y-8">
        {isLoading ? (
          <div className="space-y-3">
            <p className="text-sm text-text-secondary">Checking the match feed…</p>
            <MatchListSkeleton />
          </div>
        ) : groups.groups.length > 0 ? (
          <div className="space-y-8">
            {groups.kind === 'league'
              ? groups.groups.map(([league, leagueMatches]) => (
                  <CompetitionGroup
                    key={league}
                    league={league}
                    matches={leagueMatches}
                    oddsByKey={oddsByKey}
                    demo={source === 'fallback-demo'}
                    sport={sport}
                  />
                ))
              : groups.groups.map(([day, dayMatches]) => (
                  <ScheduleGroup
                    key={day}
                    day={day}
                    matches={dayMatches}
                    oddsByKey={oddsByKey}
                    demo={source === 'fallback-demo'}
                    sport={sport}
                  />
                ))}
          </div>
        ) : isHonestEmpty ? (
          <div className="rounded-xl border border-border bg-surface px-4 py-16 text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/5">
              <CalendarClock className="h-8 w-8 text-text-tertiary" />
            </div>
            <p className="font-medium text-foreground">
              No {SPORT_LABELS[sport]} games right now
            </p>
            <p className="mx-auto mt-1 max-w-md text-sm text-text-tertiary">
              The live feed has no {SPORT_LABELS[sport]} fixtures listed at the moment. The list
              fills in as the next slate is published — nothing is guessed in the meantime.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-surface px-4 py-16 text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/5">
              <CalendarClock className="h-8 w-8 text-text-tertiary" />
            </div>
            <p className="font-medium text-foreground">No {activeLabel.toLowerCase()} matches</p>
            <p className="mt-1 text-sm text-text-tertiary">
              {searchQuery
                ? `Nothing on this page matches “${searchQuery.trim()}”. Try a team or competition name.`
                : 'Check another tab — coverage follows the competition calendar'}
            </p>
          </div>
        )}
      </div>

      {anyOdds && (
        <p className="text-[11px] leading-relaxed text-text-tertiary">
          {isDemoOdds ? (
            <>Odds shown are illustrative demo values, not live prices.</>
          ) : (
            <>Odds via {bookmaker ?? 'our odds feed'} and may shift before kick-off.</>
          )}{' '}
          18+. Please gamble responsibly.
        </p>
      )}
    </section>
  );
}

export default SportMatchBrowser;
