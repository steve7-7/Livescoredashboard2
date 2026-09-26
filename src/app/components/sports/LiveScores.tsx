import React, { useState, useEffect, useMemo } from 'react';
import { Activity, Check, ChevronDown, ChevronsUpDown, Clock3, Filter, ArrowUpDown, Pause, Radio, Star, WifiOff } from 'lucide-react';
import { LiveMatch, Sport } from '@/app/data/sportsData';
import { WORLD_COUNTRIES } from '@/app/data/worldCountries';
import LiveScoreCard from './LiveScoreCard';
import { useFavoriteTeams } from '@/app/hooks/useFavoriteTeams';
import { usePinnedLeagues } from '@/app/hooks/usePinnedLeagues';
import { matchInvolvesFavorite, nextFavoritesForMatch } from '@/app/services/matchAlerts';
import { flagUrl, getLeagueMeta } from '@/app/services/leagueMeta';
import { formatKickoffTime, formatMatchDay } from '@/app/services/matchTime';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/app/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/app/components/ui/popover';

/** Phones see this many compact rows before the list caps to a "Show all". */
const MOBILE_VISIBLE_COUNT = 6;
const ALL_COUNTRIES_FILTER_VALUE = '__all_countries__';

interface LiveScoresProps {
  matches: LiveMatch[];
  activeSport: Sport;
  searchQuery: string;
  onMatchClick: (match: LiveMatch) => void;
  /**
   * Where these matches came from (`useScoreSimulator().source`). Shown as a
   * badge whenever the feed is *not* the primary live API, so a rate-limited
   * primary that fell back to the stream listing — or to demo data — is visible
   * rather than silently passed off as live scores.
   */
  source?: string;
  /** The reason the current source was reached, when it is not the primary API. */
  sourceError?: string | null;
  /** Dashboard mode: a full-width Live → Upcoming → Finished list grouped by country. */
  presentation?: 'standard' | 'homepage';
}

/** Badge copy for each non-primary source. `api-live` shows nothing. */
const SOURCE_NOTES: Record<string, { label: string; tone: string }> = {
  loading: {
    label: 'Checking live scores…',
    tone: 'border-border bg-surface text-text-secondary',
  },
  'espn-live': {
    label: 'Live via ESPN',
    tone: 'border-accent/30 bg-accent/10 text-accent',
  },
  'espn-day': {
    label: 'Viewing one day — auto-refresh off, use the day bar to step or go live',
    tone: 'border-white/10 bg-white/5 text-text-secondary',
  },
  'live-streams': {
    label: 'Live scores unavailable — showing matches from the live stream listing',
    tone: 'border-accent/30 bg-accent/10 text-accent',
  },
  'allsports-api': {
    label: 'Live via backup provider',
    tone: 'border-accent/30 bg-accent/10 text-accent',
  },
  cache: {
    label: 'Cached data — live feed unreachable',
    tone: 'border-white/10 bg-white/5 text-text-secondary',
  },
  'fallback-demo': {
    label: 'Demo data — no live source available',
    tone: 'border-yellow-500/30 bg-yellow-500/10 text-yellow-400',
  },
};

type SortOption = 'default' | 'league' | 'status';
type StatusFilter = 'all' | 'live' | 'halftime' | 'final' | 'scheduled';
type HomeSectionKey = 'live' | 'upcoming' | 'finished';

interface CountryMatchGroup {
  country: string;
  matches: LiveMatch[];
  countryLogo?: string;
  flagCodes: string[];
}

interface HomeMatchSection {
  key: HomeSectionKey;
  title: string;
  matches: LiveMatch[];
  countries: CountryMatchGroup[];
}

interface CountryFilterOption {
  name: string;
  flagCodes: string[];
  countryLogo?: string;
  count: number;
}

const COUNTRY_COLLATOR = new Intl.Collator(undefined, { sensitivity: 'base' });
const HOME_STATUS_ORDER: Record<LiveMatch['status'], number> = {
  live: 0,
  halftime: 0,
  scheduled: 1,
  final: 2,
};

function countryKey(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase();
}

const WORLD_COUNTRY_BY_KEY = new Map(WORLD_COUNTRIES.map((country) => [countryKey(country.name), country.name]));
const COUNTRY_NAME_ALIASES = new Map<string, string>(
  [
    ['USA', 'United States'],
    ['United States of America', 'United States'],
    ['UK', 'United Kingdom'],
    ['Great Britain', 'United Kingdom'],
    ['Turkey', 'Türkiye'],
    ['Czech Republic', 'Czechia'],
    ['Ivory Coast', 'Côte d’Ivoire'],
    ['Republic of Korea', 'South Korea'],
    ['Korea, Republic of', 'South Korea'],
    ['Democratic People’s Republic of Korea', 'North Korea'],
    ['Korea, Democratic People’s Republic of', 'North Korea'],
    ['DR Congo', 'Congo - Kinshasa'],
    ['Democratic Republic of the Congo', 'Congo - Kinshasa'],
    ['Republic of the Congo', 'Congo - Brazzaville'],
    ['UAE', 'United Arab Emirates'],
    ['Palestine', 'Palestinian Territories'],
  ].map(([alias, canonical]) => [countryKey(alias), canonical]),
);

const SPECIAL_COUNTRY_FILTERS: Array<Pick<CountryFilterOption, 'name' | 'flagCodes'>> = [
  { name: 'England', flagCodes: ['gb-eng'] },
  { name: 'Scotland', flagCodes: ['gb-sct'] },
  { name: 'Wales', flagCodes: ['gb-wls'] },
  { name: 'Northern Ireland', flagCodes: ['gb-nir'] },
  { name: 'USA & Canada', flagCodes: ['us', 'ca'] },
  { name: 'Africa', flagCodes: [] },
  { name: 'Asia', flagCodes: [] },
  { name: 'Europe', flagCodes: ['eu'] },
  { name: 'International', flagCodes: [] },
  { name: 'North & Central America', flagCodes: [] },
  { name: 'South America', flagCodes: [] },
  { name: 'Other', flagCodes: [] },
];

function canonicalCountryName(value: string): string {
  const clean = value.trim().replace(/\s+/g, ' ');
  const key = countryKey(clean);
  return COUNTRY_NAME_ALIASES.get(key) ?? WORLD_COUNTRY_BY_KEY.get(key) ?? clean;
}

function countryForMatch(match: LiveMatch): string {
  const sourceCountry = match.country?.trim() || getLeagueMeta(match.league).country || 'Other';
  return canonicalCountryName(sourceCountry);
}

function compareCountries(a: string, b: string): number {
  if (a === 'Other' && b !== 'Other') return 1;
  if (b === 'Other' && a !== 'Other') return -1;
  return COUNTRY_COLLATOR.compare(a, b);
}

function compareKickoff(a: LiveMatch, b: LiveMatch): number {
  const aTime = a.kickoffAt ? new Date(a.kickoffAt).getTime() : NaN;
  const bTime = b.kickoffAt ? new Date(b.kickoffAt).getTime() : NaN;
  if (Number.isNaN(aTime) && Number.isNaN(bTime)) return 0;
  if (Number.isNaN(aTime)) return 1;
  if (Number.isNaN(bTime)) return -1;
  return a.status === 'final' ? bTime - aTime : aTime - bTime;
}

function groupByCountry(matches: LiveMatch[]): CountryMatchGroup[] {
  const byCountry = new Map<string, { country: string; matches: LiveMatch[] }>();
  for (const match of matches) {
    const country = countryForMatch(match);
    const key = country.toLocaleLowerCase();
    const group = byCountry.get(key) ?? { country, matches: [] };
    group.matches.push(match);
    byCountry.set(key, group);
  }

  return [...byCountry.values()]
    .map(({ country, matches: countryMatches }) => {
      const countryLogo = countryMatches.find((match) => match.countryLogo)?.countryLogo;
      const flagCodes = [...new Set(countryMatches.flatMap((match) => {
        const meta = getLeagueMeta(match.league);
        // Don't put a league flag on a provider-supplied country that conflicts
        // with the static league lookup.
        if (
          match.country?.trim() &&
          meta.country &&
          COUNTRY_COLLATOR.compare(match.country.trim(), meta.country) !== 0
        ) {
          return [];
        }
        return meta.flagCodes;
      }))];

      return { country, matches: countryMatches, countryLogo, flagCodes };
    })
    .sort((a, b) => compareCountries(a.country, b.country));
}

const CountryFlagImages: React.FC<Pick<CountryFilterOption, 'countryLogo' | 'flagCodes'> & { className?: string }> = ({
  countryLogo,
  flagCodes,
  className = '',
}) => (
  <span aria-hidden="true" className={`inline-flex shrink-0 items-center gap-1 ${className}`}>
    {countryLogo ? (
      <img loading="lazy" decoding="async" src={countryLogo} alt="" className="h-4 w-5 rounded-sm object-cover" />
    ) : (
      flagCodes.map((code) => (
        <img key={code} loading="lazy" decoding="async" src={flagUrl(code, 20)} alt="" className="h-3 w-4 rounded-sm object-cover" />
      ))
    )}
  </span>
);

function scrollToHomeSection(section: HomeSectionKey): void {
  if (typeof document === 'undefined') return;
  const target = document.getElementById(`live-scores-${section}`);
  if (!target || typeof target.scrollIntoView !== 'function') return;

  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
}

/**
 * Small team badge for score-list rows. The provider logo rides on top of a
 * colored initials chip (team color + abbreviation), so rows missing a crest
 * — or linking to a dead one — still read like the cards: an onError on the
 * img just reveals the chip underneath, no swap logic needed.
 */
const MiniLogo: React.FC<{
  src?: string;
  color?: string;
  fallback: string;
}> = ({ src, color, fallback }) => (
  <span
    className="relative flex h-[18px] w-[18px] shrink-0 items-center justify-center overflow-hidden rounded-full sm:h-5 sm:w-5"
    style={{ backgroundColor: color || '#64748B' }}
    aria-hidden="true"
  >
    <span className="text-[7px] font-black text-white">{fallback.slice(0, 3).toUpperCase()}</span>
    {src && (
      <img
        loading="lazy"
        decoding="async"
        src={src}
        alt=""
        className="absolute inset-0 h-full w-full rounded-full bg-white/95 object-contain p-px"
        onError={(e) => {
          e.currentTarget.style.display = 'none';
        }}
      />
    )}
  </span>
);

/**
 * Responsive one-line score row for dense match lists. Status rides on the
 * left, teams and league context in the middle, and favoriting stays reachable
 * — tapping anywhere else opens the same match modal the cards do.
 */
const CompactScoreRow: React.FC<{
  match: LiveMatch;
  isFavorite: boolean;
  onToggleFavorite: (match: LiveMatch) => void;
  onClick: (match: LiveMatch) => void;
  testId?: string;
  homepage?: boolean;
}> = ({ match, isFavorite, onToggleFavorite, onClick, testId, homepage = false }) => {
  const showScore = match.status !== 'scheduled';
  const statusCopy =
    match.status === 'live'
      ? 'Live'
      : match.status === 'halftime'
        ? 'Half time'
        : match.status === 'final'
          ? 'Finished'
          : 'Upcoming';
  const StatusIcon =
    match.status === 'live'
      ? Activity
      : match.status === 'halftime'
        ? Pause
        : match.status === 'final'
          ? Check
          : Clock3;
  const statusTone =
    match.status === 'live'
      ? 'text-accent-success'
      : match.status === 'halftime'
        ? 'text-amber-300'
        : match.status === 'scheduled'
          ? 'text-accent'
          : 'text-text-tertiary';
  const kickoffDateLabel = match.status === 'scheduled'
    ? (match.kickoffAt ? formatMatchDay(match.kickoffAt) : match.scheduleDate)
    : undefined;
  const fallbackKickoffTime = match.scheduleDate && match.time.toLocaleLowerCase().startsWith(match.scheduleDate.toLocaleLowerCase())
    ? match.time.slice(match.scheduleDate.length).replace(/^[,·\\s—-]+/, '')
    : match.time;
  const statusDetail = match.status === 'live'
    ? match.minute ?? match.time
    : match.status === 'scheduled'
      ? (match.kickoffAt ? formatKickoffTime(match.kickoffAt) : fallbackKickoffTime) || 'Time TBD'
      : match.time;
  const compactStatusLabel =
    match.status === 'live'
      ? match.minute ?? match.time
      : match.status === 'halftime'
        ? 'HT'
        : match.status === 'final'
          ? 'FT'
          : match.time;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onClick(match)}
      onKeyDown={(e) => {
        // A keypress on the nested Favorite button must not open the match.
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onClick(match);
        }
      }}
      data-testid={testId}
      className="flex w-full items-center gap-2.5 rounded-lg border border-border bg-surface px-3 py-2.5 text-left transition-colors hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent active:bg-surface-raised sm:gap-4 sm:px-4 sm:py-3"
    >
      {homepage ? (
        <span className="w-20 shrink-0">
          <span className={`flex items-center gap-1 text-[10px] font-bold leading-tight ${statusTone}`}>
            <StatusIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="truncate">{statusCopy}</span>
          </span>
          {statusDetail && (
            match.status === 'scheduled' && match.kickoffAt ? (
              <time
                dateTime={match.kickoffAt}
                title="Kickoff shown in your local time"
                className="mt-0.5 block truncate text-[10px] font-semibold tabular-nums text-text-secondary"
              >
                {statusDetail}
              </time>
            ) : (
              <span className="mt-0.5 block truncate text-[10px] font-semibold tabular-nums text-text-secondary">
                {statusDetail}
              </span>
            )
          )}
          {kickoffDateLabel && (
            <span
              title={kickoffDateLabel}
              className="block truncate text-[9px] leading-tight text-text-tertiary"
            >
              {kickoffDateLabel}
            </span>
          )}
        </span>
      ) : (
        <span
          className={`w-14 shrink-0 text-[11px] font-bold tabular-nums ${
            match.status === 'live' ? 'text-accent-success' : 'text-text-tertiary'
          }`}
        >
          {compactStatusLabel || '—'}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground sm:text-sm">
          <MiniLogo src={match.homeLogo} color={match.homeColor} fallback={match.homeAbbr} />
          <span className="min-w-0 truncate">{match.homeTeam}</span>
          {showScore ? (
            <span className="shrink-0 tabular-nums text-accent">
              {match.homeScore}-{match.awayScore}
            </span>
          ) : (
            <span className="shrink-0 text-text-tertiary">v</span>
          )}
          <span className="min-w-0 truncate text-right">{match.awayTeam}</span>
          <MiniLogo src={match.awayLogo} color={match.awayColor} fallback={match.awayAbbr} />
        </span>
        <span className="mt-0.5 block truncate text-[10px] uppercase tracking-wide text-text-tertiary">
          {match.league}
          {match.note ? ` · ${match.note}` : ''}
        </span>
      </span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleFavorite(match);
        }}
        aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
        aria-pressed={isFavorite}
        className={`shrink-0 rounded-md transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent active:bg-white/10 ${
          homepage ? 'grid min-h-11 min-w-11 place-items-center' : 'p-1.5'
        }`}
      >
        <Star
          className={`h-4 w-4 ${
            isFavorite ? 'fill-yellow-400 text-yellow-400' : 'text-text-tertiary'
          }`}
        />
      </button>
    </div>
  );
};

const LiveScores: React.FC<LiveScoresProps> = ({
  matches,
  activeSport,
  searchQuery,
  onMatchClick,
  source,
  sourceError,
  presentation = 'standard',
}) => {
  const isHomepage = presentation === 'homepage';
  const [sortBy, setSortBy] = useState<SortOption>('default');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [countryFilter, setCountryFilter] = useState('');
  const [countryPickerOpen, setCountryPickerOpen] = useState(false);
  const [leagueFilter, setLeagueFilter] = useState('');
  const [collapsedCountryGroups, setCollapsedCountryGroups] = useState<Set<string>>(() => new Set());
  // The phone list caps itself by default; any filter/sort change collapses
  // it again so the top of the new result set is what you land on.
  const [mobileShowAll, setMobileShowAll] = useState(false);
  useEffect(() => {
    setMobileShowAll(false);
    setCountryFilter('');
    setLeagueFilter('');
  }, [activeSport, searchQuery, statusFilter, showFavoritesOnly, sortBy]);
  const { favorites, replaceFavorites } = useFavoriteTeams();
  const [pinnedLeagues, togglePinnedLeague] = usePinnedLeagues();
  const selectedLeagueIsPinned = Boolean(
    leagueFilter && pinnedLeagues.some((league) => league.toLocaleLowerCase() === leagueFilter.toLocaleLowerCase()),
  );

  const isFavoriteMatch = (match: LiveMatch) => matchInvolvesFavorite(match, favorites);

  const toggleCountryGroup = (groupId: string) => {
    setCollapsedCountryGroups((current) => {
      const next = new Set(current);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  /** Starring a card follows/unfollows both teams of the match. */
  const toggleFavorite = (match: LiveMatch) => {
    replaceFavorites(nextFavoritesForMatch(favorites, match));
  };

  const sourceNote = source && source !== 'api-live' ? SOURCE_NOTES[source] : undefined;

  const candidateMatches = useMemo(() => {
    let result = [...matches];

    if (activeSport !== 'all') {
      result = result.filter((match) => match.sport === activeSport);
    }

    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      result = result.filter(
        (match) =>
          match.homeTeam.toLowerCase().includes(query) ||
          match.awayTeam.toLowerCase().includes(query) ||
          match.league.toLowerCase().includes(query) ||
          match.sport.toLowerCase().includes(query)
      );
    }

    if (statusFilter !== 'all') {
      result = result.filter((match) => match.status === statusFilter);
    }

    if (showFavoritesOnly) {
      result = result.filter((match) => matchInvolvesFavorite(match, favorites));
    }

    return result;
  }, [matches, activeSport, searchQuery, statusFilter, showFavoritesOnly, favorites]);

  const countryOptions = useMemo<CountryFilterOption[]>(() => {
    const byCountry = new Map<string, CountryFilterOption>();
    for (const country of WORLD_COUNTRIES) {
      byCountry.set(countryKey(country.name), {
        name: country.name,
        flagCodes: [country.flagCode],
        count: 0,
      });
    }
    for (const special of SPECIAL_COUNTRY_FILTERS) {
      byCountry.set(countryKey(special.name), { ...special, count: 0 });
    }

    candidateMatches.forEach((match) => {
      const name = countryForMatch(match);
      const key = countryKey(name);
      const option = byCountry.get(key) ?? {
        name,
        flagCodes: [],
        count: 0,
      };
      option.count += 1;
      option.countryLogo ??= match.countryLogo;
      for (const code of getLeagueMeta(match.league).flagCodes) {
        if (!option.flagCodes.includes(code)) option.flagCodes.push(code);
      }
      byCountry.set(key, option);
    });

    if (countryFilter && !byCountry.has(countryKey(countryFilter))) {
      byCountry.set(countryKey(countryFilter), { name: countryFilter, flagCodes: [], count: 0 });
    }

    return [...byCountry.values()].sort((a, b) => compareCountries(a.name, b.name));
  }, [candidateMatches, countryFilter]);

  const selectedCountryOption = countryOptions.find((country) => country.name === countryFilter);

  const leagueOptions = useMemo(() => {
    const scopedMatches = countryFilter
      ? candidateMatches.filter((match) => COUNTRY_COLLATOR.compare(countryForMatch(match), countryFilter) === 0)
      : candidateMatches;
    const leagues = new Set(scopedMatches.map((match) => match.league));
    if (leagueFilter) leagues.add(leagueFilter);
    return [...leagues].sort((a, b) => COUNTRY_COLLATOR.compare(a, b));
  }, [candidateMatches, countryFilter, leagueFilter]);

  const filteredMatches = useMemo(() => {
    let result = [...candidateMatches];

    if (isHomepage && countryFilter) {
      result = result.filter((match) => COUNTRY_COLLATOR.compare(countryForMatch(match), countryFilter) === 0);
    }
    if (isHomepage && leagueFilter) {
      result = result.filter((match) => match.league === leagueFilter);
    }

    // Dashboard ordering is fixed: in-play first, then upcoming, then finished;
    // within each lifecycle group the competition country is alphabetical.
    if (isHomepage) {
      result.sort((a, b) => {
        const statusOrder = HOME_STATUS_ORDER[a.status] - HOME_STATUS_ORDER[b.status];
        if (statusOrder !== 0) return statusOrder;

        const countryOrder = compareCountries(countryForMatch(a), countryForMatch(b));
        if (countryOrder !== 0) return countryOrder;

        // Keep live matches ahead of half-time rows inside a country group.
        if (a.status !== b.status) return a.status === 'live' ? -1 : 1;
        const kickoffOrder = compareKickoff(a, b);
        if (kickoffOrder !== 0) return kickoffOrder;
        return COUNTRY_COLLATOR.compare(a.league, b.league) || COUNTRY_COLLATOR.compare(a.homeTeam, b.homeTeam);
      });
    } else if (sortBy === 'league') {
      result.sort((a, b) => a.league.localeCompare(b.league));
    } else if (sortBy === 'status') {
      const order = { live: 0, halftime: 1, scheduled: 2, final: 3 };
      result.sort((a, b) => order[a.status] - order[b.status]);
    } else {
      // Default: followed teams' matches first (stable sort keeps rest in order)
      result.sort((a, b) => Number(matchInvolvesFavorite(b, favorites)) - Number(matchInvolvesFavorite(a, favorites)));
    }

    return result;
  }, [candidateMatches, countryFilter, leagueFilter, sortBy, favorites, isHomepage]);

  const homepageSections = useMemo<HomeMatchSection[]>(() => {
    if (!isHomepage) return [];
    const definitions: Array<{ key: HomeSectionKey; title: string; matches: LiveMatch[] }> = [
      {
        key: 'live',
        title: 'Live Now',
        matches: filteredMatches.filter((match) => match.status === 'live' || match.status === 'halftime'),
      },
      {
        key: 'upcoming',
        title: 'Upcoming',
        matches: filteredMatches.filter((match) => match.status === 'scheduled'),
      },
      {
        key: 'finished',
        title: 'Finished',
        matches: filteredMatches.filter((match) => match.status === 'final'),
      },
    ];

    return definitions
      .filter((section) => section.matches.length > 0)
      .map((section) => ({ ...section, countries: groupByCountry(section.matches) }));
  }, [filteredMatches, isHomepage]);

  return (
    <section id="live-scores" className="py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        {/* Section header */}
        <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="section-title flex items-center gap-3 text-2xl text-foreground">
              <span className="h-8 w-1.5 rounded-full bg-accent" />
              Live Scores
            </h2>
            <p className="mt-1 text-sm text-text-secondary">
              {source === 'loading' && filteredMatches.length === 0 ? 'Loading match feed…' : `${filteredMatches.length} matches found`}
            </p>
            {sourceNote && (
              <p
                role="status"
                className={`mt-2 inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-semibold ${sourceNote.tone}`}
              >
                <Radio className="h-3 w-3 shrink-0" />
                {sourceNote.label}
              </p>
            )}
            {isHomepage && sourceError && /showing the last loaded feed/i.test(sourceError) && matches.length > 0 && (
              <p
                role="status"
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs font-semibold text-amber-200"
              >
                <WifiOff className="h-3 w-3 shrink-0" aria-hidden="true" />
                Live refresh delayed — showing the last loaded scores.
              </p>
            )}
            {source === 'fallback-demo' && sourceError && (
              <p className="mt-1 text-xs text-text-tertiary">{sourceError}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Status filters */}
            {(['all', 'live', 'halftime', 'scheduled', 'final'] as StatusFilter[]).map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={statusFilter === status}
                onClick={() => setStatusFilter(status)}
                className={`${isHomepage ? 'min-h-11' : ''} px-3 py-1.5 text-xs font-semibold rounded-lg transition-all capitalize focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  statusFilter === status
                    ? 'bg-accent/20 text-accent border border-accent/30'
                    : 'bg-white/5 text-white border border-transparent hover:bg-white/10'
                }`}
              >
                {status === 'all'
                  ? 'All'
                  : status === 'halftime'
                    ? 'Half Time'
                    : isHomepage && status === 'scheduled'
                      ? 'Upcoming'
                      : isHomepage && status === 'final'
                        ? 'Finished'
                        : status}
              </button>
            ))}

            <div className="w-px h-6 bg-white/10 mx-1" />

            {/* Favorites toggle */}
            <button
              type="button"
              aria-pressed={showFavoritesOnly}
              onClick={() => setShowFavoritesOnly(!showFavoritesOnly)}
              className={`${isHomepage ? 'min-h-11' : ''} px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                showFavoritesOnly
                  ? 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/30'
                  : 'bg-white/5 text-white border border-transparent hover:bg-white/10'
              }`}
            >
              <Filter className="w-3 h-3" />
              Favorites
            </button>

            {isHomepage && (
              <div className="flex flex-wrap items-center gap-2">
                <Popover open={countryPickerOpen} onOpenChange={setCountryPickerOpen}>
                  <PopoverTrigger asChild>
                    <button
                      id="live-scores-country-filter"
                      type="button"
                      role="combobox"
                      aria-label="Filter by country"
                      aria-expanded={countryPickerOpen}
                      className="inline-flex h-11 w-44 min-w-0 items-center justify-between gap-2 rounded-lg border border-white/10 bg-surface px-3 text-xs font-semibold text-foreground transition-colors hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {selectedCountryOption ? (
                          <>
                            <CountryFlagImages
                              countryLogo={selectedCountryOption.countryLogo}
                              flagCodes={selectedCountryOption.flagCodes}
                            />
                            <span className="truncate">{selectedCountryOption.name}</span>
                          </>
                        ) : (
                          <span className="truncate">All countries</span>
                        )}
                      </span>
                      <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    className="w-72 max-w-[calc(100vw-2rem)] border-border bg-card p-0 sm:w-80"
                  >
                    <Command>
                      <CommandInput placeholder="Search countries and regions…" aria-label="Search countries" />
                      <CommandList className="max-h-80">
                        <CommandEmpty>No country or region found.</CommandEmpty>
                        <CommandGroup>
                          <CommandItem
                            value="All countries"
                            onSelect={() => {
                              setCountryFilter('');
                              setLeagueFilter('');
                              setCountryPickerOpen(false);
                            }}
                            className="cursor-pointer"
                          >
                            <Check
                              className={`h-4 w-4 ${countryFilter ? 'opacity-0' : 'opacity-100'}`}
                              aria-hidden="true"
                            />
                            <span className="flex-1">All countries</span>
                            <span className="text-xs tabular-nums text-text-tertiary">{candidateMatches.length}</span>
                          </CommandItem>
                          {countryOptions.map((country) => (
                            <CommandItem
                              key={countryKey(country.name)}
                              value={country.name}
                              onSelect={() => {
                                setCountryFilter(country.name);
                                setLeagueFilter('');
                                setCountryPickerOpen(false);
                              }}
                              className="cursor-pointer"
                            >
                              <Check
                                className={`h-4 w-4 ${countryFilter === country.name ? 'opacity-100' : 'opacity-0'}`}
                                aria-hidden="true"
                              />
                              <CountryFlagImages countryLogo={country.countryLogo} flagCodes={country.flagCodes} />
                              <span className="min-w-0 flex-1 truncate">{country.name}</span>
                              <span className="shrink-0 text-xs tabular-nums text-text-tertiary">{country.count}</span>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>

                <label className="sr-only" htmlFor="live-scores-league-filter">Filter matches by league</label>
                <select
                  id="live-scores-league-filter"
                  value={leagueFilter}
                  onChange={(event) => setLeagueFilter(event.target.value)}
                  aria-label="Filter by league"
                  disabled={leagueOptions.length === 0}
                  className="min-h-11 w-40 rounded-lg border border-white/10 bg-surface px-3 py-2 text-xs font-semibold text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 sm:w-52"
                  style={{ colorScheme: 'dark' }}
                >
                  <option value="">All leagues</option>
                  {leagueOptions.map((league) => <option key={league} value={league}>{league}</option>)}
                </select>

                <button
                  type="button"
                  disabled={!leagueFilter}
                  aria-pressed={selectedLeagueIsPinned}
                  aria-label={leagueFilter ? `${selectedLeagueIsPinned ? 'Unpin' : 'Pin'} ${leagueFilter}` : 'Choose a league to pin'}
                  onClick={() => leagueFilter && togglePinnedLeague(leagueFilter)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-white/10 bg-surface px-3 py-2 text-xs font-semibold text-text-secondary transition-colors hover:border-yellow-400/40 hover:text-yellow-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Star className={`h-3.5 w-3.5 ${selectedLeagueIsPinned ? 'fill-yellow-400 text-yellow-400' : ''}`} aria-hidden="true" />
                  {selectedLeagueIsPinned ? 'Pinned' : 'Pin league'}
                </button>

                {(countryFilter || leagueFilter) && (
                  <button
                    type="button"
                    onClick={() => {
                      setCountryFilter('');
                      setLeagueFilter('');
                    }}
                    aria-label="Clear country and league filters"
                    className="min-h-11 rounded-lg px-2 py-2 text-xs font-semibold text-text-tertiary underline decoration-dotted underline-offset-2 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    Clear country/league
                  </button>
                )}
              </div>
            )}

            {/* Dashboard ordering is fixed to status → country A–Z. */}
            {!isHomepage && (
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-surface text-white border border-white/10 focus:outline-none focus:border-accent/30 cursor-pointer"
                style={{ colorScheme: 'dark' }}
              >
                <option value="default">Default</option>
                <option value="league">By League</option>
                <option value="status">By Status</option>
              </select>
            )}

          </div>
        </div>

        {isHomepage && pinnedLeagues.length > 0 && (
          <div
            role="group"
            aria-label="Pinned league quick filters"
            data-testid="pinned-league-filters"
            className="mb-4 flex flex-wrap items-center gap-2"
          >
            <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-text-tertiary">Pinned leagues</span>
            {pinnedLeagues.map((league) => {
              const selected = leagueFilter === league;
              return (
                <span key={league} className="inline-flex items-center overflow-hidden rounded-lg border border-border bg-surface">
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setCountryFilter('');
                      setLeagueFilter(selected ? '' : league);
                    }}
                    className={`min-h-10 px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${selected ? 'bg-accent/15 text-accent' : 'text-foreground hover:bg-white/5'}`}
                  >
                    {league}
                  </button>
                  <button
                    type="button"
                    aria-label={`Unpin ${league}`}
                    onClick={() => togglePinnedLeague(league)}
                    className="grid h-10 w-10 place-items-center border-l border-border text-yellow-400 transition-colors hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  </button>
                </span>
              );
            })}
          </div>
        )}

        {/* Homepage is always a full-width lifecycle/country list. Match Center
            keeps its responsive card grid and phone compact-list behavior. */}
        {source === 'loading' && filteredMatches.length === 0 ? (
          <div className="space-y-3" aria-label="Loading live scores" role="status">
            <div className="h-20 animate-pulse rounded-xl border border-border bg-surface" />
            <div className="h-20 animate-pulse rounded-xl border border-border bg-surface" />
          </div>
        ) : filteredMatches.length > 0 ? (
          isHomepage ? (
            <div data-testid="board-home-country-list">
              <nav
                aria-label="Jump to match status"
                className="sticky top-16 z-40 -mx-4 mb-4 border-y border-border/70 bg-background/95 px-4 py-2.5 backdrop-blur-xl sm:-mx-6 sm:px-6"
              >
                <div className="flex gap-2 overflow-x-auto overscroll-x-contain">
                  {([
                    { key: 'live', label: 'Live Now' },
                    { key: 'upcoming', label: 'Upcoming' },
                    { key: 'finished', label: 'Finished' },
                  ] as const).map(({ key, label }) => {
                    const count = homepageSections.find((section) => section.key === key)?.matches.length ?? 0;
                    const tone = key === 'live'
                      ? 'border-accent-success/30 bg-accent-success/10 text-accent-success'
                      : key === 'upcoming'
                        ? 'border-accent/30 bg-accent/10 text-accent'
                        : 'border-border bg-surface text-text-secondary';
                    return (
                      <button
                        key={key}
                        type="button"
                        disabled={count === 0}
                        aria-label={`Jump to ${label} section, ${count} ${count === 1 ? 'match' : 'matches'}`}
                        onClick={() => scrollToHomeSection(key)}
                        className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40 ${tone}`}
                      >
                        <span>{label}</span>
                        <span aria-hidden="true" className="rounded-full bg-black/15 px-1.5 py-0.5 tabular-nums">
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </nav>
              <div className="space-y-6">
                {homepageSections.map((section) => (
                  <section
                    key={section.key}
                    id={`live-scores-${section.key}`}
                    aria-labelledby={`live-scores-${section.key}-heading`}
                    data-testid={`home-section-${section.key}`}
                    className="scroll-mt-32"
                  >
                    <div className="mb-2 flex items-center gap-2">
                      {section.key === 'live' && (
                        <span className="h-2 w-2 animate-pulse rounded-full bg-accent-success" aria-hidden="true" />
                      )}
                      <h3
                        id={`live-scores-${section.key}-heading`}
                        className="text-sm font-bold uppercase tracking-wider text-foreground"
                      >
                        {section.title}
                      </h3>
                      <span className="text-xs tabular-nums text-text-tertiary">
                        {section.matches.length} {section.matches.length === 1 ? 'match' : 'matches'}
                      </span>
                    </div>
                    <div className="space-y-3">
                      {section.countries.map((country) => {
                        const groupId = `live-scores-country-${section.key}-${encodeURIComponent(country.country.toLocaleLowerCase())}`;
                        const matchesId = `${groupId}-matches`;
                        const isCollapsed = collapsedCountryGroups.has(groupId);
                        const countLabel = `${country.matches.length} ${country.matches.length === 1 ? 'match' : 'matches'}`;
                        return (
                          <div
                            key={country.country.toLocaleLowerCase()}
                            data-testid="home-country-group"
                            data-country={country.country}
                          >
                            <h4 className="m-0">
                              <button
                                type="button"
                                aria-expanded={!isCollapsed}
                                aria-controls={matchesId}
                                aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${country.country} matches in ${section.title}, ${countLabel}`}
                                data-testid="home-country-toggle"
                                onClick={() => toggleCountryGroup(groupId)}
                                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-transparent px-2 text-left text-[11px] font-semibold uppercase tracking-wider text-text-secondary transition-colors hover:border-border hover:bg-surface/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                              >
                                <span className="flex min-w-0 items-center gap-2">
                                  {country.countryLogo ? (
                                    <img
                                      loading="lazy"
                                      decoding="async"
                                      src={country.countryLogo}
                                      alt=""
                                      className="h-4 w-5 shrink-0 rounded-sm object-cover"
                                    />
                                  ) : (
                                    country.flagCodes.map((code) => (
                                      <img
                                        key={code}
                                        loading="lazy"
                                        decoding="async"
                                        src={flagUrl(code, 20)}
                                        alt=""
                                        className="h-3 w-4 shrink-0 rounded-sm object-cover"
                                      />
                                    ))
                                  )}
                                  <span className="truncate">{country.country}</span>
                                  <span className="shrink-0 rounded-full bg-white/5 px-1.5 py-0.5 text-[10px] tabular-nums text-text-tertiary">
                                    {country.matches.length}
                                  </span>
                                </span>
                                <ChevronDown
                                  className={`h-4 w-4 shrink-0 transition-transform ${isCollapsed ? '-rotate-90' : ''}`}
                                  aria-hidden="true"
                                />
                              </button>
                            </h4>
                            <div id={matchesId} hidden={isCollapsed} className="mt-1 flex flex-col gap-1">
                              {country.matches.map((match) => (
                                <CompactScoreRow
                                  key={match.id}
                                  testId={`home-match-row-${match.id}`}
                                  match={match}
                                  isFavorite={isFavoriteMatch(match)}
                                  onToggleFavorite={toggleFavorite}
                                  onClick={onMatchClick}
                                  homepage
                                />
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-1.5 sm:hidden" data-testid="board-compact-list">
                {(mobileShowAll ? filteredMatches : filteredMatches.slice(0, MOBILE_VISIBLE_COUNT)).map(
                  (match) => (
                    <CompactScoreRow
                      key={match.id}
                      match={match}
                      isFavorite={isFavoriteMatch(match)}
                      onToggleFavorite={toggleFavorite}
                      onClick={onMatchClick}
                    />
                  )
                )}
                {filteredMatches.length > MOBILE_VISIBLE_COUNT && (
                  <button
                    type="button"
                    onClick={() => setMobileShowAll((prev) => !prev)}
                    className="mt-1 rounded-lg border border-border bg-surface px-3 py-2.5 text-xs font-bold text-accent active:bg-surface-raised"
                  >
                    {mobileShowAll
                      ? 'Show less'
                      : `Show all ${filteredMatches.length} matches`}
                  </button>
                )}
              </div>
              <div
                className="hidden grid-cols-1 gap-4 sm:grid sm:grid-cols-2 lg:grid-cols-3"
                data-testid="board-cards"
              >
                {filteredMatches.map((match) => (
                  <LiveScoreCard
                    key={match.id}
                    match={match}
                    isFavorite={isFavoriteMatch(match)}
                    onToggleFavorite={toggleFavorite}
                    onClick={onMatchClick}
                  />
                ))}
              </div>
            </>
          )
        ) : (
          <div className="text-center py-16">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-white/5 flex items-center justify-center mb-4">
              <ArrowUpDown className="w-8 h-8 text-white" />
            </div>
            <p className="text-gray-200 font-medium">No matches found</p>
            <p className="text-white text-sm mt-1">Try adjusting your filters or search query</p>
          </div>
        )}
      </div>
    </section>
  );
};

export default LiveScores;
