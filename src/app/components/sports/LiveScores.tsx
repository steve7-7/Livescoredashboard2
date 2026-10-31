import { filterMatchesBySearch } from '@/app/utils/matchSearch';
import React, { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react';
import { Check, ChevronDown, ChevronsUpDown, Filter, ArrowUpDown, Radio, Star } from 'lucide-react';
import { LiveMatch, Sport } from '@/app/data/sportsData';
import { WORLD_COUNTRIES } from '@/app/data/worldCountries';
import LiveScoreCard from './LiveScoreCard';
import { ScoreGroupNavigation } from './ScoreGroupNavigation';
import { MobileScoreFilters } from './MobileScoreFilters';
import { MatchdayMode } from './MatchdayMode';
import { ScoreActivityPanel } from './ScoreActivityPanel';
import { ScoreFeedStatus } from './ScoreFeedStatus';
import { PinnedMatchesTray } from './PinnedMatchesTray';
import { usePinnedMatches, pinnedMatchKey, MAX_PINNED_MATCHES } from '@/app/hooks/usePinnedMatches';
import { useScoreboardGrouping, type ScoreboardGrouping } from '@/app/hooks/useScoreboardGrouping';
import { useScoreboardInsights, type ScoreboardInsights } from '@/app/hooks/useScoreboardInsights';
import { useScoreboardDensity } from '@/app/hooks/useScoreboardDensity';
import { useDesktopScoreboard } from '@/app/hooks/useDesktopScoreboard';
const ScoreboardMatchDetail = lazy(() => import('./ScoreboardMatchDetail'));

const matchKey = (match: LiveMatch) => `${match.sport}:${match.league}:${match.id}`;
import { CompactScoreRow } from './CompactScoreRow';

import { PredictionPulseRail } from './PredictionPulseRail';
import { TopHeadlinesRail } from './TopHeadlinesRail';
import { StandingsSnapshotRail } from './StandingsSnapshotRail';
import { TopScorersSnapshotRail } from './TopScorersSnapshotRail';
import { UpcomingKickoffsRail } from './UpcomingKickoffsRail';
import { FavoriteTeamsSnapshotRail } from './FavoriteTeamsSnapshotRail';
import { TransfersTeamNewsRail } from './TransfersTeamNewsRail';
import { useFavoriteTeams } from '@/app/hooks/useFavoriteTeams';
import { usePinnedLeagues } from '@/app/hooks/usePinnedLeagues';
import { useIsPhone } from '@/app/hooks/useIsPhone';
import { matchInvolvesFavorite, nextFavoritesForMatch } from '@/app/services/matchAlerts';
import { flagUrl, getLeagueMeta } from '@/app/services/leagueMeta';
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
/** Rows each homepage lifecycle panel shows before its phone "Show all". */
const PANEL_VISIBLE_COUNT = 6;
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
  /** Last successful client feed load, not last score change. */
  lastChecked?: number | null;
  feedLoading?: boolean;
  /**
   * Dashboard mode: the app-dashboard layout — a Popular Leagues rail, the
   * Live | Upcoming | Finished feed of country-grouped match rows in the
   * center, and Prediction Pulse + Top Headlines widgets on the right.
   */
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

interface ScoreboardMatchGroup {
  key: string;
  label: string;
  matches: LiveMatch[];
  countryLogo?: string;
  flagCodes: string[];
}

interface HomeMatchSection {
  key: HomeSectionKey;
  title: string;
  matches: LiveMatch[];
  groups: ScoreboardMatchGroup[];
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

function groupByCountry(matches: LiveMatch[]): ScoreboardMatchGroup[] {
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

      return { key: country.toLocaleLowerCase(), label: country, matches: countryMatches, countryLogo, flagCodes };
    })
    .sort((a, b) => compareCountries(a.label, b.label));
}

/** Preserve lifecycle sections while changing how their rows are organized. */
function groupMatches(matches: LiveMatch[], grouping: ScoreboardGrouping, pinnedLeagues: string[]): ScoreboardMatchGroup[] {
  if (grouping === 'country') return groupByCountry(matches);
  if (grouping === 'flat') return [{ key: 'flat', label: '', flagCodes: [],
    matches: [...matches].sort((a, b) => compareKickoff(a, b) || COUNTRY_COLLATOR.compare(a.homeTeam, b.homeTeam)) }];
  const groups = new Map<string, ScoreboardMatchGroup>();
  const pinned = new Set(pinnedLeagues.map((league) => league.toLocaleLowerCase()));
  for (const match of matches) {
    const country = countryForMatch(match);
    // League names can collide across countries and sports.
    const key = JSON.stringify([match.sport, country.toLocaleLowerCase(), match.league.toLocaleLowerCase()]);
    const group = groups.get(key) ?? { key, label: `${match.league} · ${country} · ${match.sport}`,
      countryLogo: match.leagueLogo, flagCodes: [], matches: [] };
    group.matches.push(match);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => {
    const aPinned = pinned.has(a.matches[0].league.toLocaleLowerCase());
    const bPinned = pinned.has(b.matches[0].league.toLocaleLowerCase());
    return Number(bPinned) - Number(aPinned) || COUNTRY_COLLATOR.compare(a.label, b.label);
  });
}

/**
 * Trim a panel's match groups to a row budget, walking groups in order and
 * slicing the last one — the phone feed cap. Group chrome (header, collapse
 * toggle, counts) stays for every group with a visible row.
 */
function capMatchGroups(groups: ScoreboardMatchGroup[], budget: number): ScoreboardMatchGroup[] {
  const capped: ScoreboardMatchGroup[] = [];
  let remaining = budget;
  for (const group of groups) {
    if (remaining <= 0) break;
    const matches = group.matches.slice(0, remaining);
    capped.push({ ...group, matches });
    remaining -= matches.length;
  }
  return capped;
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

function matchGroupId(grouping: ScoreboardGrouping, section: HomeSectionKey, key: string) {
  return `live-scores-${grouping}-${section}-${encodeURIComponent(key)}`;
}

function scrollToHomeSection(section: HomeSectionKey): void {
  if (typeof document === 'undefined') return;
  const target = document.getElementById(`live-scores-${section}`);
  if (!target || typeof target.scrollIntoView !== 'function') return;

  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
}

const LiveScores: React.FC<LiveScoresProps> = ({
  matches,
  activeSport,
  searchQuery,
  onMatchClick,
  source,
  sourceError,
  lastChecked,
  feedLoading,
  presentation = 'standard',
}) => {
  const isHomepage = presentation === 'homepage';
  const desktop = useDesktopScoreboard();
  const [insights, setInsights] = useScoreboardInsights();
  const visibleInsights = desktop ? insights : 'both';
  const [density, setDensity] = useScoreboardDensity();
  const [grouping, setGrouping] = useScoreboardGrouping();
  const matchPins = usePinnedMatches();
  const pinnedKeys = new Set(matchPins.pins.map((pin) => pin.key));
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selectedRow = useRef<HTMLElement | null>(null);
  const closePreview = () => {
    setSelectedKey(null);
    if (selectedRow.current?.isConnected) selectedRow.current.focus({ preventScroll: true });
  };
  const openMatch = (match: LiveMatch) => {
    if (!isHomepage || !desktop) { onMatchClick(match); return; }
    selectedRow.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelectedKey(matchKey(match));
  };
  useEffect(() => { if (!desktop) setSelectedKey(null); }, [desktop]);
  useEffect(() => { setSelectedKey(null); }, [source]);
  const [focusMode, setFocusMode] = useState(() => {
    try { return localStorage.getItem('scorehub.scoreboard.focus') === 'true'; }
    catch { return false; }
  });
  const toggleFocusMode = () => {
    setFocusMode((previous) => {
      const next = !previous;
      try { localStorage.setItem('scorehub.scoreboard.focus', String(next)); }
      catch { /* Layout still works when browser storage is unavailable. */ }
      return next;
    });
  };
  const [sortBy, setSortBy] = useState<SortOption>('default');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [countryFilter, setCountryFilter] = useState('');
  const [countryPickerOpen, setCountryPickerOpen] = useState(false);
  const [leagueFilter, setLeagueFilter] = useState('');
  const [pendingGroupJump, setPendingGroupJump] = useState<string | null>(null);
  const [collapsedMatchGroups, setCollapsedMatchGroups] = useState<Set<string>>(() => new Set());
  // The phone list caps itself by default; any filter/sort change collapses
  // it again so the top of the new result set is what you land on.
  const [mobileShowAll, setMobileShowAll] = useState(false);
  // The homepage lifecycle panels cap the same way on phones — one "Show all"
  // per panel keeps the stacked board scrollable.
  const [homePanelsExpanded, setHomePanelsExpanded] = useState<Set<HomeSectionKey>>(() => new Set());
  const isPhone = useIsPhone();
  const toggleHomePanelExpanded = (key: HomeSectionKey) => {
    setHomePanelsExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  useEffect(() => {
    setMobileShowAll(false);
    setHomePanelsExpanded(new Set());
  }, [activeSport, searchQuery, statusFilter, showFavoritesOnly, sortBy, countryFilter, leagueFilter]);
  // Status/favorite changes compose with location filters. Only a new sport
  // or search scope resets those selections.
  useEffect(() => {
    setCountryFilter('');
    setLeagueFilter('');
  }, [activeSport, searchQuery]);
  const activeFilterCount = Number(statusFilter !== 'all') + Number(showFavoritesOnly)
    + Number(Boolean(countryFilter)) + Number(Boolean(leagueFilter));
  const clearScoreFilters = () => {
    setCountryFilter(''); setLeagueFilter(''); setShowFavoritesOnly(false); setStatusFilter('all');
  };
  const { favorites, replaceFavorites } = useFavoriteTeams();
  const [pinnedLeagues, togglePinnedLeague] = usePinnedLeagues();
  const selectedLeagueIsPinned = Boolean(
    leagueFilter && pinnedLeagues.some((league) => league.toLocaleLowerCase() === leagueFilter.toLocaleLowerCase()),
  );

  const isFavoriteMatch = (match: LiveMatch) => matchInvolvesFavorite(match, favorites);

  const toggleMatchGroup = (groupId: string) => {
    setCollapsedMatchGroups((current) => {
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
      // Competition short names and team abbreviations count as matches: the
      // feed publishes "National Football League", so a plain substring test
      // never found it when a visitor typed `nfl`.
      result = filterMatchesBySearch(result, searchQuery);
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

  const selectedMatch = isHomepage && desktop
    ? (filteredMatches.find((match) => matchKey(match) === selectedKey)
      ?? matches.find((match) => matchKey(match) === selectedKey && pinnedKeys.has(pinnedMatchKey(match, source)))) ?? null
    : null;
  // A removed/filtered fixture must not reappear as a stale selection later.
  useEffect(() => {
    if (selectedKey && !selectedMatch) setSelectedKey(null);
  }, [selectedKey, selectedMatch]);

  const feedColumnClass = focusMode
    ? selectedMatch ? 'lg:col-span-10' : 'lg:col-span-12'
    : selectedMatch ? 'lg:col-span-10 xl:col-span-8'
      : visibleInsights === 'none' ? 'lg:col-span-12'
        : visibleInsights === 'both' ? 'lg:order-2 lg:col-span-6'
          : visibleInsights === 'predictions' ? 'lg:order-2 lg:col-span-9' : 'lg:col-span-9';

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
      .map((section) => ({ ...section, groups: groupMatches(section.matches, grouping, pinnedLeagues) }));
  }, [filteredMatches, isHomepage, grouping, pinnedLeagues]);

  const groupTargets = grouping === 'flat' ? [] : homepageSections.flatMap((section) =>
    section.groups.map((group) => ({ id: matchGroupId(grouping, section.key, group.key),
      sectionKey: section.key, section: section.title, label: group.label, count: group.matches.length })));
  const allGroupsCollapsed = groupTargets.length > 0 && groupTargets.every((group) => collapsedMatchGroups.has(group.id));
  const allGroupsExpanded = groupTargets.every((group) => !collapsedMatchGroups.has(group.id))
    && (!isPhone || homepageSections.every((section) => section.matches.length <= PANEL_VISIBLE_COUNT || homePanelsExpanded.has(section.key)));
  const setAllGroupsExpanded = (expanded: boolean) => {
    setCollapsedMatchGroups((current) => {
      const next = new Set(current);
      groupTargets.forEach((group) => { if (expanded) next.delete(group.id); else next.add(group.id); });
      return next;
    });
    // Show every group header on phones, including those beyond the row cap.
    setHomePanelsExpanded(new Set(homepageSections.map((section) => section.key)));
  };
  const jumpToGroup = (id: string) => {
    const target = groupTargets.find((group) => group.id === id);
    if (!target) return;
    setHomePanelsExpanded((current) => new Set([...current, target.sectionKey]));
    setCollapsedMatchGroups((current) => { const next = new Set(current); next.delete(id); return next; });
    setPendingGroupJump(id);
  };
  useEffect(() => {
    if (!pendingGroupJump) return;
    const target = document.getElementById(pendingGroupJump);
    if (target) {
      // Account for both status buttons and wrapped filter chips in the sticky bar.
      const toolbar = document.getElementById('scoreboard-status-navigation');
      target.style.scrollMarginTop = `${64 + (toolbar?.getBoundingClientRect().height ?? 64) + 16}px`;
      target.focus({ preventScroll: true });
      const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    }
    setPendingGroupJump(null);
  }, [pendingGroupJump]);

  const filterControls = (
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
                            className="min-h-11 cursor-pointer"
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
                              className="min-h-11 cursor-pointer"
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
  );

  const board = (
    <>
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
            {isHomepage && <ScoreFeedStatus source={source} lastChecked={lastChecked} loading={feedLoading} error={sourceError} />}
            {sourceNote && (
              <p
                role="status"
                className={`mt-2 inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-semibold ${sourceNote.tone}`}
              >
                <Radio className="h-3 w-3 shrink-0" />
                {sourceNote.label}
              </p>
            )}
            {source === 'fallback-demo' && sourceError && (
              <p className="mt-1 text-xs text-text-tertiary">{sourceError}</p>
            )}
          </div>

          {(!isHomepage || !isPhone) && filterControls}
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

        {isHomepage && (
              <nav
                id="scoreboard-status-navigation"
                aria-label="Jump to match status"
                className="sticky top-16 z-40 -mx-4 mb-4 border-y border-border/70 bg-background/95 px-4 py-2.5 backdrop-blur-xl sm:-mx-6 sm:px-6"
              >
                <div className="flex items-start gap-2">
                  {isPhone && <MobileScoreFilters activeCount={activeFilterCount} matchCount={filteredMatches.length} onClear={clearScoreFilters}>
                    {filterControls}
                  </MobileScoreFilters>}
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
                </div>
                {(countryFilter || leagueFilter || showFavoritesOnly || statusFilter !== 'all') && (
                  <div aria-label="Active score filters" className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    {[
                      { label: countryFilter, clear: () => setCountryFilter('') },
                      { label: leagueFilter, clear: () => setLeagueFilter('') },
                      { label: showFavoritesOnly ? 'Favorites' : '', clear: () => setShowFavoritesOnly(false) },
                      { label: statusFilter !== 'all' ? ({ scheduled: 'Upcoming', final: 'Finished', halftime: 'Half time', live: 'Live' }[statusFilter]) : '', clear: () => setStatusFilter('all') },
                    ].filter((filter) => filter.label).map((filter) => (
                      <button key={filter.label} type="button" onClick={filter.clear}
                        aria-label={`Remove ${filter.label} filter`}
                        className="min-h-11 max-w-full rounded-lg border border-accent/25 bg-accent/10 px-3 text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
                        {filter.label} <span aria-hidden="true">×</span>
                      </button>
                    ))}
                    <button type="button" className="min-h-11 px-2 text-text-secondary underline"
                      onClick={clearScoreFilters}>
                      Clear filters
                    </button>
                  </div>
                )}
              </nav>
        )}

        {isHomepage && grouping !== 'flat' && <ScoreGroupNavigation groups={groupTargets}
          allCollapsed={allGroupsCollapsed} allExpanded={allGroupsExpanded}
          onJump={jumpToGroup} onExpandAll={() => setAllGroupsExpanded(true)} onCollapseAll={() => setAllGroupsExpanded(false)} />}

        {/* Homepage is a Live | Upcoming | Finished dashboard — three panels of
            country-grouped rows side by side on desktop, stacked on phones.
            Match Center keeps its responsive card grid and phone compact-list
            behavior. */}
        {source === 'loading' && filteredMatches.length === 0 ? (
          <div className="space-y-3" aria-label="Loading live scores" role="status">
            <div className="h-20 animate-pulse rounded-xl border border-border bg-surface" />
            <div className="h-20 animate-pulse rounded-xl border border-border bg-surface" />
          </div>
        ) : filteredMatches.length > 0 ? (
          isHomepage ? (
            <div data-testid="board-home-country-list" data-grouping={grouping}>

              {/* Lifecycle panels stack in the dashboard's feed column so the
                  home | score | away match cards always keep their width. */}
              <div className="space-y-4">
                {homepageSections.map((section) => {
                  const panelExpanded = homePanelsExpanded.has(section.key);
                  const panelCapped = isPhone && !panelExpanded;
                  const visibleGroups = panelCapped
                    ? capMatchGroups(section.groups, PANEL_VISIBLE_COUNT)
                    : section.groups;
                  return (
                  <section
                    key={section.key}
                    id={`live-scores-${section.key}`}
                    aria-labelledby={`live-scores-${section.key}-heading`}
                    data-testid={`home-section-${section.key}`}
                    className="scroll-mt-32 rounded-xl border border-border/60 bg-surface/30 p-3 sm:p-4"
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
                      {visibleGroups.map((group) => {
                        const groupId = matchGroupId(grouping, section.key, group.key);
                        const matchesId = `${groupId}-matches`;
                        const isCollapsed = grouping !== 'flat' && collapsedMatchGroups.has(groupId);
                        const countLabel = `${group.matches.length} ${group.matches.length === 1 ? 'match' : 'matches'}`;
                        return (
                          <div
                            key={group.key}
                            data-testid={`home-${grouping}-group`}
                            data-country={grouping === 'country' ? group.label : undefined}
                            data-group-label={group.label}
                          >
                            {grouping !== 'flat' && <h4 className="m-0">
                              <button
                                type="button"
                                aria-expanded={!isCollapsed}
                                aria-controls={matchesId}
                                aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${group.label} matches in ${section.title}, ${countLabel}`}
                                id={groupId}
                                data-testid={`home-${grouping}-toggle`}
                                onClick={() => toggleMatchGroup(groupId)}
                                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-transparent px-2 text-left text-[11px] font-semibold uppercase tracking-wider text-text-secondary transition-colors hover:border-border hover:bg-surface/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                              >
                                <span className="flex min-w-0 items-center gap-2">
                                  {group.countryLogo ? (
                                    <img
                                      loading="lazy"
                                      decoding="async"
                                      src={group.countryLogo}
                                      alt=""
                                      className={`h-4 w-5 shrink-0 rounded-sm ${grouping === 'league' ? 'object-contain' : 'object-cover'}`}
                                    />
                                  ) : (
                                    group.flagCodes.map((code) => (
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
                                  <span className="truncate">{group.label}</span>
                                  <span className="shrink-0 rounded-full bg-white/5 px-1.5 py-0.5 text-[10px] tabular-nums text-text-tertiary">
                                    {group.matches.length}
                                  </span>
                                </span>
                                <ChevronDown
                                  className={`h-4 w-4 shrink-0 transition-transform ${isCollapsed ? '-rotate-90' : ''}`}
                                  aria-hidden="true"
                                />
                              </button>
                            </h4>}
                            <div id={matchesId} hidden={isCollapsed} className={`mt-1 flex flex-col ${density === 'comfortable' ? 'gap-3' : 'gap-1'}`}>
                              {group.matches.map((match) => (
                                <CompactScoreRow
                                  key={matchKey(match)}
                                  testId={`home-match-row-${match.id}`}
                                  match={match}
                                  isFavorite={isFavoriteMatch(match)}
                                  onToggleFavorite={toggleFavorite}
                                  onClick={openMatch}
                                  homepage
                                  density={density}
                                  isPinned={pinnedKeys.has(pinnedMatchKey(match, source))}
                                  onTogglePin={(match) => matchPins.toggle(match, source)}
                                  pinLimitReached={matchPins.pins.length >= MAX_PINNED_MATCHES}
                                  selected={selectedMatch != null && matchKey(match) === selectedKey}
                                />
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {isPhone && section.matches.length > PANEL_VISIBLE_COUNT && (
                      <button
                        type="button"
                        onClick={() => toggleHomePanelExpanded(section.key)}
                        aria-expanded={panelExpanded}
                        className="mt-2 w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-xs font-bold text-accent transition-colors active:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        {panelExpanded ? 'Show less' : `Show all ${section.matches.length} matches`}
                      </button>
                    )}
                  </section>
                  );
                })}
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
                      onClick={openMatch}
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
                    onClick={openMatch}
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
    </>
  );

  return (
    <section id="live-scores" className="py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        {isHomepage && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface/50 p-3">
            <div>
              <p className="text-sm font-semibold text-foreground">Your matchday workspace</p>
              <p className="mt-1 text-xs text-text-secondary">
                {focusMode ? 'Just the scores. Your filters stay in place.' : selectedMatch ? 'Match preview open. Close it to return to your chosen insights.' : visibleInsights === 'none' ? 'More room for scores. Desktop insights are hidden.' : 'Leagues, live scores and insights in one place.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <MatchdayMode matches={matches} filteredMatches={filteredMatches} pins={matchPins.pins}
                source={source} lastChecked={lastChecked} loading={feedLoading} error={sourceError} onOpenMatch={onMatchClick} />
              <ScoreActivityPanel matches={matches} source={source} scope={activeSport} paused={Boolean(sourceError) || feedLoading} />
              <label className="flex flex-col gap-1 text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
                Group matches
                <select aria-label="Group matches" value={grouping} onChange={(event) => setGrouping(event.target.value as ScoreboardGrouping)}
                  className="min-h-11 rounded-lg border border-border bg-background px-3 text-xs font-semibold normal-case tracking-normal text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
                  <option value="country">Country</option>
                  <option value="league">League — pinned first</option>
                  <option value="flat">Flat list</option>
                </select>
              </label>
              {desktop && <label className="flex flex-col gap-1 text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
                Desktop insights
                <select aria-label="Desktop insights" value={insights}
                  title="Choose what appears beside the feed. Focus mode and match previews temporarily hide these widgets."
                  onChange={(event) => setInsights(event.target.value as ScoreboardInsights)}
                  className="min-h-11 rounded-lg border border-border bg-background px-3 text-xs font-semibold normal-case tracking-normal text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
                  <option value="both">Headlines & predictions</option>
                  <option value="headlines">Headlines only</option>
                  <option value="predictions">Predictions only</option>
                  <option value="none">Hide insights</option>
                </select>
              </label>}
              <fieldset className="min-w-0">
                <legend className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-text-secondary">Row density</legend>
                <div className="flex rounded-lg border border-border bg-background p-1">
                  {(['compact', 'comfortable'] as const).map((option) => (
                    <label key={option} className="relative cursor-pointer">
                      <input type="radio" name="scoreboard-density" value={option} checked={density === option}
                        onChange={() => setDensity(option)} className="peer sr-only" />
                      <span className="flex min-h-11 items-center rounded-md px-3 text-xs font-semibold capitalize text-text-secondary transition-colors hover:bg-white/5 peer-checked:bg-accent/15 peer-checked:text-accent peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-accent">{option === 'compact' ? 'Compact' : 'Comfortable'}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            <button type="button" aria-pressed={focusMode} onClick={toggleFocusMode}
              className={`min-h-11 rounded-lg border px-4 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${focusMode ? 'border-accent/30 bg-accent/15 text-accent' : 'border-border bg-surface text-foreground hover:bg-white/5'}`}>
              Focus mode
            </button>
            </div>
          </div>
        )}
        {isHomepage && <PinnedMatchesTray pins={matchPins.pins} matches={matches} source={source}
          onOpen={openMatch} onRemove={matchPins.remove} onClear={matchPins.clear} />}
        {isHomepage ? (
          /* Desktop uses three columns: predictions | live scores | news.
             Tablets retain the two insight cards side-by-side below the feed;
             phones keep the feed first. */
          <div data-testid="live-scores-dashboard" data-density={density} data-layout={focusMode ? 'focus' : 'dashboard'} className="grid grid-cols-1 items-stretch gap-5 sm:grid-cols-2 lg:grid-cols-12">
            <div className={`order-1 min-w-0 space-y-4 sm:col-span-2 ${feedColumnClass}`}>{board}</div>
            {selectedMatch ? (
              <aside aria-label="Selected match details" className="order-3 min-w-0 sm:col-span-2 lg:col-span-2 xl:col-span-4">
                <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto overscroll-contain">
                  <Suspense fallback={<p role="status" className="p-4 text-sm text-text-secondary">Loading match preview…</p>}>
                    <ScoreboardMatchDetail key={`${selectedKey}:${source}`} match={selectedMatch} source={source}
                      isFavorite={isFavoriteMatch(selectedMatch)} onToggleFavorite={toggleFavorite}
                      onOpen={onMatchClick} onClose={closePreview} />
                  </Suspense>
                </div>
              </aside>
            ) : !focusMode && visibleInsights !== 'none' && <>
              {(visibleInsights === 'both' || visibleInsights === 'predictions') && (
                <aside aria-label="Predictions" className="order-2 min-w-0 lg:order-1 lg:col-span-3">
                  <div className="lg:sticky lg:top-20 lg:h-[calc(100vh-6rem)] lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto lg:overscroll-contain">
                    <div className="space-y-4">
                      <PredictionPulseRail />
                      <StandingsSnapshotRail />
                      <TopScorersSnapshotRail />
                      <FavoriteTeamsSnapshotRail matches={matches} activeSport={activeSport} />
                    </div>
                  </div>
                </aside>
              )}
              {(visibleInsights === 'both' || visibleInsights === 'headlines') && (
                <aside aria-label="News" className="order-3 min-w-0 lg:order-3 lg:col-span-3">
                  <div className="lg:sticky lg:top-20 lg:h-[calc(100vh-6rem)] lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto lg:overscroll-contain">
                    <div className="space-y-4">
                      <TopHeadlinesRail />
                      <TransfersTeamNewsRail />
                      <UpcomingKickoffsRail matches={matches} activeSport={activeSport} source={source} />
                    </div>
                  </div>
                </aside>
              )}
            </>}
          </div>
        ) : (
          board
        )}
      </div>
    </section>
  );
};

export default LiveScores;
