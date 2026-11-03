import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { ArrowRight, BarChart3, CalendarDays, ShieldCheck } from 'lucide-react';
import { PageContainer } from '../components/ui/PageContainer';
import SportMatchBrowser, {
  visibleLeagueChips,
  type LeagueChip,
} from '../components/sports/SportMatchBrowser';
import LeagueDirectory from '../components/sports/LeagueDirectory';
import PlayerSpotlight from '../components/sports/PlayerSpotlight';
import SportNewsSection from '../components/sports/SportNewsSection';
import LeagueLeaders from '../components/sports/LeagueLeaders';
import { LEAGUE_NAMES } from '../hooks/useLeagueLeaders';
import LeagueTableSection, { type TableKind } from '../components/sports/LeagueTableSection';
import SectionJumpBar, { type JumpTarget } from '../components/sports/SectionJumpBar';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { useSportPageMatches, type LeagueTest } from '@/app/hooks/useSportPageMatches';
import type { EspnMatchLeague } from '@/app/services/espnMatches';
import type { EspnLeagueRef } from '@/app/services/espnLeagueMeta';
import { useSportFilter } from '@/app/hooks/useSportFilter';
import type { Sport } from '../data/sportsData';
import { premierLeagueStandings } from '../data/mockData';
import { getSeoPageDefinition, type SeoPageDefinition } from '@/utils/seoPages';
import { setPageMeta, seoMetaData, type PageMetaOverrides } from '@/utils/seoMeta';
import { SITE_URL } from '@/utils/siteUrl';
import { nflSlateStructuredData, slateGameFromMatch } from '@/utils/nflStructuredData';

/** Module-level predicates stay referentially stable for the matches hook. */
const isPremierLeague: LeagueTest = (league) => league.toLowerCase().includes('premier league');
/**
 * NFL rows arrive under two labels: the live feed stamps ESPN's full league
 * name ("National Football League" — scoreboard leagues[0].name) while seed
 * rows and news carry the short "NFL". The strict `=== 'NFL'` test this used
 * to have silently excluded every live row and left the page stuck on its
 * demo fallback even during NFL games. Accept both labels — and still never
 * match college football.
 */
const isNfl: LeagueTest = (league) => {
  const label = (league || '').trim().toLowerCase();
  return label === 'nfl' || label.includes('national football league');
};

/**
 * The NFL's own board, for the surrounding-days read on `/nfl-scores`.
 *
 * Deliberately one league: the window costs one request per day, so it must
 * never fan out over every league the app serves.
 */
const NFL_SLATE_LEAGUES: EspnMatchLeague[] = [
  { slug: 'football/nfl', sport: 'football', label: 'NFL' },
];

/**
 * Basketball covers every ESPN basketball league the scoreboard proxy serves
 * (NBA, WNBA, G League, NCAA men/women, NBA Summer Leagues, NBL, FIBA,
 * Olympics). Each chip predicate matches the feed's league-name label — which
 * is what the normalizer stashes on `match.league`. Regexes are anchored so
 * `\bnba\b` doesn't accidentally match WNBA/G League rows.
 */
const isNbaOnly: LeagueTest = (league) => /\bnba\b/i.test(league) && !/wnba|g league|development|summer/i.test(league);
const isWnba: LeagueTest = (league) => /\bwnba\b/i.test(league);
const isGLg: LeagueTest = (league) => /g league|development/i.test(league);
const isMensCollege: LeagueTest = (league) => /ncaa men|men['’]s college|mens-college/i.test(league);
const isWomensCollege: LeagueTest = (league) => /ncaa wom|women['’]s college|womens-college/i.test(league);
const isSummerLeague: LeagueTest = (league) => /summer league|california classic|salt lake/i.test(league);
const isNbl: LeagueTest = (league) => /\bnbl\b/i.test(league);
const isFiba: LeagueTest = (league) => /fiba/i.test(league);
const isOlympics: LeagueTest = (league) => /olympic/i.test(league);
// The dedicated `/college-basketball-scores` landing page shows *any* college
// board — NCAAM, NCAAW, and (for backwards compatibility with demo/seed rows
// that predate the split) the generic "College Basketball" label.
const isCollegeBasketball: LeagueTest = (league) =>
  isMensCollege(league) || isWomensCollege(league) || /college basketball/i.test(league);

/**
 * Per-competition SEO overrides applied on the NBA hub when a visitor picks a
 * chip. Each object is merged on top of the base `nbaScores` meta so the page
 * title, description and keywords sharpen to the selected competition without
 * losing the canonical / social-card defaults.
 */
interface ChipSeo {
  title: string;
  description: string;
  keywords: string;
}
const BASKETBALL_CHIP_SEO: Record<string, ChipSeo> = {
  nba: {
    title: 'NBA Scores, Fixtures & Results | ScoreHub',
    description: 'Follow NBA scores, game times, live quarter-by-quarter updates, linescores and recent results with ScoreHub basketball coverage.',
    keywords: 'NBA scores, NBA results, NBA fixtures, live NBA scores, NBA games tonight, NBA standings, NBA schedule',
  },
  'g-league': {
    title: 'NBA G League Scores, Fixtures & Results | ScoreHub',
    description: 'Follow NBA G League scores, tip-off times, live updates and recent results with ScoreHub basketball coverage.',
    keywords: 'NBA G League scores, G League results, G League fixtures, G League Ignite, G League basketball',
  },
  summer: {
    title: 'NBA Summer League Scores & Results | ScoreHub',
    description: 'Follow NBA Summer League scores from Las Vegas, California Classic, Salt Lake City, Sacramento, Orlando and Golden State with ScoreHub.',
    keywords: 'NBA Summer League scores, Las Vegas Summer League, California Classic, Salt Lake Summer League, NBA summer basketball',
  },
  wnba: {
    title: 'WNBA Scores, Fixtures & Results | ScoreHub',
    description: 'Follow WNBA scores, tip-off times, live quarter updates and recent results with ScoreHub women’s basketball coverage.',
    keywords: 'WNBA scores, WNBA results, WNBA fixtures, live WNBA scores, WNBA games, women’s basketball',
  },
  ncaam: {
    title: 'NCAA Men’s College Basketball Scores, Fixtures & Results | ScoreHub',
    description: 'Follow NCAA men’s college basketball scores, tip-off times, live updates, March Madness brackets and recent results with ScoreHub.',
    keywords: 'NCAA men’s basketball scores, college basketball scores, NCAAM scores, March Madness scores, college hoops',
  },
  ncaaw: {
    title: 'NCAA Women’s College Basketball Scores, Fixtures & Results | ScoreHub',
    description: 'Follow NCAA women’s college basketball scores, tip-off times, live updates, March Madness brackets and recent results with ScoreHub.',
    keywords: 'NCAA women’s basketball scores, NCAAW scores, women’s college basketball, March Madness women’s, college hoops',
  },
  nbl: {
    title: 'NBL Scores, Fixtures & Results (Australia/New Zealand) | ScoreHub',
    description: 'Follow NBL (Australia/New Zealand) scores, tip-off times, live updates and recent results with ScoreHub international basketball coverage.',
    keywords: 'NBL scores, Australian NBL, New Zealand NBL, NBL fixtures, NBL results, Australian basketball',
  },
  intl: {
    title: 'FIBA & Olympic Basketball Scores, Fixtures & Results | ScoreHub',
    description: 'Follow FIBA World Cup and Olympic basketball scores for men’s and women’s national-team competition with ScoreHub international coverage.',
    keywords: 'FIBA World Cup scores, Olympic basketball, FIBA scores, international basketball, national-team basketball',
  },
};
/**
 * Which leaders table a selected chip asks for.
 *
 * Only the four leagues with a leaders feed are mapped; the rest (G League,
 * Summer League, NBL, FIBA) leave the page's default table in place rather
 * than blanking the section.
 */
const CHIP_LEADERS: Record<string, string> = {
  nba: 'nba',
  wnba: 'wnba',
  ncaam: 'mens-college-basketball',
  ncaaw: 'womens-college-basketball',
};

/** The competitions whose standings the app has a real table for. */
const NBA_REF: EspnLeagueRef = { sportPath: 'basketball', slug: 'nba', label: 'NBA' };
const WNBA_REF: EspnLeagueRef = { sportPath: 'basketball', slug: 'wnba', label: 'WNBA' };
const NFL_REF: EspnLeagueRef = { sportPath: 'football', slug: 'nfl', label: 'NFL' };

/**
 * Which table a selected chip asks for — the same rule the leaders table
 * follows, so the two sections below the board agree with each other: mapped
 * chips swap the competition, unmapped ones leave the page's own league in
 * place rather than blanking a section the jump bar still points at.
 */
const CHIP_STANDINGS: Record<string, { league: EspnLeagueRef; kind: TableKind; title: string }> = {
  nba: { league: NBA_REF, kind: 'basketball', title: 'NBA standings' },
  wnba: { league: WNBA_REF, kind: 'basketball', title: 'WNBA standings' },
};

/**
 * The reverse of `CHIP_LEADERS`: which chip a page opens on, so the directory can
 * mark the page's own competition before anything has been selected. Derived
 * rather than written out a second time, so the two can never disagree.
 */
const CHIP_LEADERS_HOME: Record<string, string> = Object.fromEntries(
  Object.entries(CHIP_LEADERS).map(([chipKey, league]) => [league, chipKey]),
);

const BASKETBALL_CHIPS: LeagueChip[] = [
  { key: 'nba', label: 'NBA', test: isNbaOnly },
  { key: 'g-league', label: 'G League', test: isGLg },
  { key: 'summer', label: 'Summer League', test: isSummerLeague },
  { key: 'wnba', label: 'WNBA', test: isWnba },
  { key: 'ncaam', label: "Men’s College", test: isMensCollege },
  { key: 'ncaaw', label: "Women’s College", test: isWomensCollege },
  { key: 'nbl', label: 'NBL', test: isNbl },
  { key: 'intl', label: 'Intl / FIBA / Olympics', test: (league) => isFiba(league) || isOlympics(league) },
];

interface LandingFilter {
  sport: Exclude<Sport, 'all'>;
  leagueTest?: LeagueTest;
  newsTitle: string;
  /**
   * Stories must match this test even when the sport feed is thin, so the
   * section heading can never describe another competition's news.
   */
  newsLeagueTest?: LeagueTest;
  /** Competition chips inside the sport (basketball: NBA / WNBA / College). */
  chips?: LeagueChip[];
  /**
   * The competition's own table, shown beneath its board.
   *
   * The landing pages describe a competition — "every team's record across the
   * full schedule" — but the record lived on `/matches`, which is a navigation
   * away from the page a search visit lands on. Only the competitions whose
   * feed actually publishes a table get one; college basketball is left out on
   * purpose, because ESPN splits it into roughly thirty conference tables of
   * 350+ teams and a picker that long is worse than no picker.
   */
  standings?: { league: EspnLeagueRef; kind: TableKind; title: string };
  /**
   * Render the three-column league layout: competition directory on the left,
   * the board in the middle, a player rail on the right.
   *
   * Layout only. Every section keeps its data, its headings and its place in
   * the document order; what changes is how the top of the page is arranged.
   * Pages without the flag render exactly the markup they rendered before.
   */
  leagueRail?: boolean;
  /**
   * Basketball league key for the stat-leaders table, so every basketball
   * landing page carries the same section. When the visitor picks a chip the
   * table follows the competition it selected (see `CHIP_LEADERS`).
   */
  leaders?: string;
  /**
   * Primary search landing surface: list an empty board honestly instead of
   * seeding scores, show the feed freshness, and add the mobile section jump
   * bar. Everything it turns on is crawler-invisible — the prerendered
   * document never changes (see BASKETBALL_PAGE_UPGRADE_ROADMAP.md §3).
   */
  enhance?: boolean;
  /**
   * Days either side of today to read as well, for competitions that play on
   * fixed days (the NFL on Thursday, Sunday and Monday). Without it the board
   * holds only the current slate, so mid-week "Finished" is empty and in the
   * off-season everything is — leaving the page to render its own copy.
   */
  slateWindow?: { leagues: EspnMatchLeague[]; pastDays?: number; futureDays?: number };
  /**
   * Keep the match list on screen when a keyword matches nothing here.
   *
   * `/nfl-scores` exists to show NFL games; a search for a word that is not in
   * this competition must not replace the whole board with empty-state copy.
   * The list stays and a note explains the query found nothing in it.
   */
  keepMatchesOnSearch?: boolean;
  /**
   * Emit schema.org `SportsEvent` markup for the games this board renders.
   *
   * The build writes the same node from its snapshot; the page rebuilds it from
   * live rows once they arrive, using the same builder and the same `@id`s, so
   * the markup describes what is on screen and survives hydration instead of
   * being deleted by `setPageMeta`.
   */
  slateStructuredData?: boolean;
}

/**
 * Which slice of the feed each landing page shows. Competition pages narrow
 * to their league (the NFL page excludes college football; the Premier League
 * page excludes the rest of soccer); sport pages take the whole sport. Each
 * page also gets a matching news section below its matches.
 */
const LANDING_FILTERS: Record<string, LandingFilter> = {
  footballScores: { sport: 'soccer', newsTitle: 'Football News' },
  premierLeagueScores: { sport: 'soccer', leagueTest: isPremierLeague, newsTitle: 'Premier League News' },
  nbaScores: {
    sport: 'basketball',
    newsTitle: 'NBA News',
    // The heading promises NBA news; the sport feed also carries WNBA and
    // college stories (they have their own chips above the list).
    newsLeagueTest: isNbaOnly,
    chips: BASKETBALL_CHIPS,
    leaders: 'nba',
    standings: { league: NBA_REF, kind: 'basketball', title: 'NBA standings' },
    leagueRail: true,
    enhance: true,
  },
  // The two league pages are the same page as `/nba-scores` with a narrower
  // board: same jump bar, same competition chips, same stat-leaders table and
  // the same news section, so a visitor moving between NBA, WNBA and college
  // coverage is not moving between three different layouts. What differs is
  // scope — `leagueTest` keeps each page to its own competition (the chips
  // self-filter to the competitions actually on the board) and `leaders` picks
  // the table's default league.
  wnbaScores: {
    sport: 'basketball',
    leagueTest: isWnba,
    newsTitle: 'WNBA News',
    newsLeagueTest: isWnba,
    chips: BASKETBALL_CHIPS,
    leaders: 'wnba',
    standings: { league: WNBA_REF, kind: 'basketball', title: 'WNBA standings' },
    leagueRail: true,
    enhance: true,
  },
  collegeBasketballScores: {
    sport: 'basketball',
    leagueTest: isCollegeBasketball,
    newsTitle: 'College Basketball News',
    newsLeagueTest: isCollegeBasketball,
    chips: BASKETBALL_CHIPS,
    leaders: 'mens-college-basketball',
    enhance: true,
  },
  mlbScores: { sport: 'baseball', newsTitle: 'MLB News' },
  tennisScores: { sport: 'tennis', newsTitle: 'Tennis News' },
  nhlScores: { sport: 'hockey', newsTitle: 'NHL News' },
  golfScores: { sport: 'golf', newsTitle: 'Golf News' },
  mmaScores: { sport: 'mma', newsTitle: 'MMA News' },
  f1Scores: { sport: 'motorsport', newsTitle: 'Racing News' },
  nflScores: {
    sport: 'football',
    leagueTest: isNfl,
    newsTitle: 'NFL News',
    // Three days back for finals, three days ahead for the next kickoffs.
    // Between them the page always has live, finished and upcoming games to
    // show instead of falling back to its own description.
    slateWindow: { leagues: NFL_SLATE_LEAGUES, pastDays: 3, futureDays: 3 },
    keepMatchesOnSearch: true,
    slateStructuredData: true,
    standings: { league: NFL_REF, kind: 'football', title: 'NFL standings' },
    // The league leaders table: passing, rushing and receiving yards, from the
    // same `/api/leaders` function the basketball pages use. The football stats
    // are volume totals, which is how the NFL's own leaderboards read.
    leaders: 'nfl',
    // Search-landing treatment, matching the basketball page: the phone jump
    // bar, the feed-freshness line and — the important one — an honest empty
    // board. This page earns the most impressions on the site, which means a
    // lot of its visits arrive from Google; a demo slate dressed as live
    // scores is the worst possible thing to show them. Everything it turns on
    // is crawler-invisible: the prerendered document is unchanged.
    enhance: true,
  },
};

/** Anchor ids the mobile jump bar targets (only rendered on enhanced pages). */
const MATCHES_SECTION_ID = 'landing-matches';
const NEWS_SECTION_ID = 'landing-news';
const STANDINGS_SECTION_ID = 'landing-standings';
const LEADERS_SECTION_ID = 'landing-leaders';
const EXPLORE_SECTION_ID = 'landing-links';
const FAQ_SECTION_ID = 'landing-faq';

function FilteredBrowser({
  filter,
  pageKey,
  onSlateChange,
  onChipChange,
}: {
  filter: LandingFilter;
  /** SEO key of the page this board belongs to (for `setPageMeta`). */
  pageKey?: string;
  /** Reports the markup for the games this board renders, or null for none. */
  onSlateChange?: (slate: Record<string, unknown> | null) => void;
  onChipChange?: (chip: LeagueChip | null) => void;
}) {
  const { matches, source, updatedAt } = useSportPageMatches(filter.sport, filter.leagueTest, {
    honestEmpty: Boolean(filter.enhance),
    slateWindow: filter.slateWindow,
  });
  const { searchQuery } = useSportFilter();

  /**
   * Selected competition, owned here rather than inside the browser.
   *
   * The basketball pages render the competition list twice — as the chips above
   * the board and as the directory in the left rail — so one of them has to own
   * the value. Both then move together, and the browser's `onChipChange` still
   * reports upward, which is what keeps the leaders table and the standings
   * following the same competition.
   */
  const [chipKey, setChipKey] = useState<string | null>(null);
  const railChips = useMemo(
    () => visibleLeagueChips(filter.chips, matches),
    [filter.chips, matches],
  );
  const railLeague = (chipKey ? CHIP_LEADERS[chipKey] : undefined) ?? filter.leaders ?? null;
  // The directory can only describe competitions that are on the board. With an
  // empty feed it has nothing to say, so the column is dropped rather than left
  // standing empty beside the board.
  const hasDirectory = railChips.length > 0;

  /**
   * Keep the slate markup in step with the slate on screen.
   *
   * The board inside `#root` is replaced the moment React renders, so markup
   * written only at build time would describe a list that no longer exists.
   * The page re-emits it from the games actually rendered — and re-emits it
   * empty when there are none, rather than leaving a stale list behind. The
   * report goes up rather than straight into the head so it is written by the
   * same effect as the rest of the page's meta: `setPageMeta` rebuilds the
   * graph from scratch, and two writers would delete each other's nodes.
   */
  useEffect(() => {
    if (!onSlateChange) return;
    if (!filter.slateStructuredData || !pageKey) return;
    const meta = seoMetaData[pageKey];
    if (!meta?.canonicalUrl) return;
    onSlateChange(
      nflSlateStructuredData(matches.map(slateGameFromMatch), {
        canonicalUrl: meta.canonicalUrl || `${SITE_URL}/nfl-scores`,
        name: 'NFL games',
      }),
    );
  }, [filter.slateStructuredData, pageKey, matches, onSlateChange]);

  const browser = (
    <SportMatchBrowser
      sport={filter.sport}
      matches={matches}
      source={source}
      searchQuery={searchQuery}
      id={filter.enhance ? MATCHES_SECTION_ID : undefined}
      updatedAt={filter.enhance ? updatedAt : undefined}
      showEmptyNotice={Boolean(filter.enhance)}
      leagueChips={filter.chips}
      onChipChange={onChipChange}
      keepListOnUnmatchedSearch={Boolean(filter.keepMatchesOnSearch)}
      chipKey={filter.leagueRail ? chipKey : undefined}
      onChipSelect={filter.leagueRail ? setChipKey : undefined}
    />
  );

  if (!filter.leagueRail) return browser;

  return (
    <div
      data-testid="league-layout"
      className={
        hasDirectory
          ? 'grid gap-6 lg:grid-cols-[212px_minmax(0,1fr)] xl:grid-cols-[212px_minmax(0,1fr)_236px]'
          : 'grid gap-6 xl:grid-cols-[minmax(0,1fr)_236px]'
      }
    >
      {/* Left: the competition directory. A column from lg up; below that the
          same element becomes a strip above the board (its own responsive
          classes), so the page has one navigation landmark, not two. */}
      {hasDirectory && (
        <div className="min-w-0">
          <div className="lg:sticky lg:top-4">
            <LeagueDirectory
              chips={railChips}
              matches={matches}
              chipKey={chipKey}
              onSelect={setChipKey}
              homeKey={CHIP_LEADERS_HOME[filter.leaders ?? ''] ?? undefined}
            />
          </div>
        </div>
      )}

      <div className="min-w-0 space-y-3">
        {browser}
      </div>

      {/* Right: the player rail, from the same leaders request as the table
          below. Kept to the widest breakpoint so the board stays the widest
          thing on a laptop. */}
      {railLeague && (
        <div className="hidden xl:block">
          <div className="sticky top-4">
            <PlayerSpotlight
              league={railLeague}
              leagueLabel={LEAGUE_NAMES[railLeague] ?? 'League'}
            />
          </div>
        </div>
      )}
    </div>
  );
}

/** Jump targets for the sections that exist on this page instance. */
function jumpTargets(page: SeoPageDefinition): JumpTarget[] {
  const targets: JumpTarget[] = [
    { id: MATCHES_SECTION_ID, label: 'Matches' },
  ];
  if (LANDING_FILTERS[page.key]?.standings) {
    targets.push({ id: STANDINGS_SECTION_ID, label: 'Standings' });
  }
  if (LANDING_FILTERS[page.key]?.leaders) {
    targets.push({ id: LEADERS_SECTION_ID, label: 'Leaders' });
  }
  targets.push({ id: NEWS_SECTION_ID, label: 'News' });
  if (page.faqs?.length) targets.push({ id: FAQ_SECTION_ID, label: 'FAQs' });
  targets.push({ id: EXPLORE_SECTION_ID, label: 'More' });
  return targets;
}

function DataSnapshot({
  page,
  onSlateChange,
  onChipChange,
}: {
  page: SeoPageDefinition;
  onSlateChange?: (slate: Record<string, unknown> | null) => void;
  /** Selected league chip (basketball), or null when cleared. */
  onChipChange?: (chip: LeagueChip | null) => void;
}) {
  const filter = LANDING_FILTERS[page.key];

  /**
   * The stat-leaders table follows the selected competition, so it answers the
   * same question the list above it does. Null means "no chip picked": the
   * page's own league applies, which is what every basketball page opens on.
   */
  const [leadersLeague, setLeadersLeague] = useState<string | null>(null);
  const [chipKey, setChipKey] = useState<string | null>(null);
  const handleChipChange = useCallback(
    (chip: LeagueChip | null) => {
      setLeadersLeague(chip ? CHIP_LEADERS[chip.key] ?? null : null);
      setChipKey(chip?.key ?? null);
      onChipChange?.(chip);
    },
    [onChipChange],
  );

  /**
   * The table under the board answers the same question the board does: pick
   * the WNBA chip on the NBA page and the standings follow. A chip with no
   * table of its own (G League, Summer League, college) leaves the page's own
   * league in place, exactly as the leaders table does — the heading names the
   * competition either way, so the section is never mislabelled, and the jump
   * bar's Standings target is never dead.
   */
  const standings = filter?.standings
    ? (chipKey ? CHIP_STANDINGS[chipKey] ?? filter.standings : filter.standings)
    : undefined;

  if (page.key === 'premierLeagueTable') {
    return (
      <div className="space-y-10">
        <section aria-labelledby="landing-table-heading" className="space-y-4">
          <div>
            <p className="section-title text-xs text-accent">Competition snapshot</p>
            <h2 id="landing-table-heading" className="mt-1 text-2xl font-semibold text-foreground">
              Premier League standings
            </h2>
            <p className="mt-2 text-sm text-text-secondary">
              Compare position, points, results and goal difference. Always check the live feed for the latest update.
            </p>
          </div>
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[620px] text-left text-sm">
              <caption className="sr-only">Premier League standings snapshot</caption>
              <thead className="border-b border-border bg-surface text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Pos</th>
                  <th className="px-4 py-3">Team</th>
                  <th className="px-4 py-3 text-center">P</th>
                  <th className="px-4 py-3 text-center">W</th>
                  <th className="px-4 py-3 text-center">D</th>
                  <th className="px-4 py-3 text-center">L</th>
                  <th className="px-4 py-3 text-center">GD</th>
                  <th className="px-4 py-3 text-center">Pts</th>
                </tr>
              </thead>
              <tbody>
                {premierLeagueStandings.map((standing) => (
                  <tr key={standing.team} className="border-b border-border/60 last:border-0 hover:bg-surface-raised">
                    <td className="px-4 py-3 font-semibold text-accent">{standing.position}</td>
                    <td className="px-4 py-3 font-semibold text-foreground">{standing.team}</td>
                    <td className="px-4 py-3 text-center text-text-secondary">{standing.played}</td>
                    <td className="px-4 py-3 text-center text-text-secondary">{standing.won}</td>
                    <td className="px-4 py-3 text-center text-text-secondary">{standing.drawn}</td>
                    <td className="px-4 py-3 text-center text-text-secondary">{standing.lost}</td>
                    <td className="px-4 py-3 text-center text-text-secondary">
                      {standing.goalDifference > 0 ? '+' : ''}{standing.goalDifference}
                    </td>
                    <td className="px-4 py-3 text-center font-bold text-foreground">{standing.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <ErrorBoundary compact label="soccer scores">
          <FilteredBrowser
            filter={{ sport: 'soccer', leagueTest: isPremierLeague, newsTitle: 'Premier League News' }}
          />
        </ErrorBoundary>
        <ErrorBoundary compact label="soccer news">
          <SportNewsSection
            sport="soccer"
            leagueTest={isPremierLeague}
            title="Premier League News"
          />
        </ErrorBoundary>
      </div>
    );
  }

  if (!filter) return null;

  return (
    <div className="space-y-10">
      {/* Jump chips are phone-only and purely additive; the enhanced (search
          landing) pages get them so the H1 and list are not a scroll away. */}
      {filter.enhance && <SectionJumpBar targets={jumpTargets(page)} />}
      {/* One failing feed must never take the heading, the jump nav and the
          rest of the page down with it — each block fails on its own. */}
      <ErrorBoundary compact label={`${filter.sport} scores`}>
        <FilteredBrowser
          filter={filter}
          pageKey={page.key}
          onSlateChange={onSlateChange}
          onChipChange={handleChipChange}
        />
      </ErrorBoundary>
      {standings && (
        <ErrorBoundary compact label={`${filter.sport} standings`}>
          <LeagueTableSection
            league={standings.league}
            kind={standings.kind}
            title={standings.title}
            id={filter.enhance ? STANDINGS_SECTION_ID : undefined}
          />
        </ErrorBoundary>
      )}
      {filter.leaders && (
        <ErrorBoundary compact label={`${filter.sport} league leaders`}>
          <LeagueLeaders
            league={leadersLeague ?? filter.leaders}
            limit={8}
            id={LEADERS_SECTION_ID}
          />
        </ErrorBoundary>
      )}
      <ErrorBoundary compact label={`${filter.sport} news`}>
        <SportNewsSection
          sport={filter.sport}
          leagueTest={filter.newsLeagueTest ?? filter.leagueTest}
          strictLeague={Boolean(filter.newsLeagueTest)}
          title={filter.newsTitle}
          id={filter.enhance ? NEWS_SECTION_ID : undefined}
        />
      </ErrorBoundary>
    </div>
  );
}

export function SportsLandingPage() {
  const location = useLocation();
  const page = getSeoPageDefinition(location.pathname) || getSeoPageDefinition('/');
  // Enhanced pages (the basketball landing page) get anchor ids for the mobile
  // jump bar. Every other page keeps exactly the DOM it had.
  const enhanced = Boolean(page && LANDING_FILTERS[page.key]?.enhance);

  // Everything that edits the head goes through one effect: `setPageMeta`
  // rewrites the whole JSON-LD graph, so a second writer would drop the first
  // writer's nodes — which is exactly how build-time markup used to vanish on
  // hydration.
  const [slate, setSlate] = useState<Record<string, unknown> | null>(null);
  const [chipOverride, setChipOverride] = useState<PageMetaOverrides | null>(null);

  // Selected basketball chip drives dynamic SEO. It is state rather than an
  // immediate `setPageMeta` call so the head is written in one place: a chip
  // change and a slate change must not fight over the JSON-LD graph.
  const handleBasketballChip = useCallback(
    (chip: LeagueChip | null) => {
      if (!page || page.key !== 'nbaScores') return;
      const override = chip ? BASKETBALL_CHIP_SEO[chip.key] : undefined;
      setChipOverride(
        override
          ? {
              title: override.title,
              description: override.description,
              keywords: override.keywords,
            }
          : null,
      );
    },
    [page],
  );

  useEffect(() => {
    if (!page) return;
    setPageMeta(page.key as Parameters<typeof setPageMeta>[0], {
      ...(chipOverride ?? {}),
      ...(slate ? { structuredData: slate } : {}),
    });
  }, [page, chipOverride, slate]);

  if (!page) return null;

  return (
    <PageContainer>
      <article className="space-y-10">
        <header className="max-w-4xl">
          <p className="section-title text-xs text-accent">{page.eyebrow}</p>
          <h1 className="font-display mt-2 text-4xl font-semibold uppercase tracking-wide text-foreground sm:text-5xl">
            {page.heading}
          </h1>
          <p className="mt-4 max-w-3xl text-base leading-7 text-text-secondary sm:text-lg">{page.intro}</p>
          <div className="mt-5 flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5">
              <CalendarDays className="h-3.5 w-3.5 text-accent" /> Updated with connected data feeds
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-accent-success" /> Transparent coverage notes
            </span>
          </div>
        </header>

        <DataSnapshot
          page={page}
          onSlateChange={setSlate}
          onChipChange={page.key === 'nbaScores' ? handleBasketballChip : undefined}
        />

        <section
          id={enhanced ? EXPLORE_SECTION_ID : undefined}
          tabIndex={enhanced ? -1 : undefined}
          aria-labelledby="landing-links-heading"
          className="space-y-4"
        >
          <div>
            <p className="section-title text-xs text-accent">Keep exploring</p>
            <h2 id="landing-links-heading" className="mt-1 text-2xl font-semibold text-foreground">
              More from ScoreHub
            </h2>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {page.links.map((link) => (
              <Link
                key={`${link.href}-${link.label}`}
                to={link.href}
                className="group rounded-xl border border-border bg-card p-5 transition-all hover:-translate-y-0.5 hover:border-accent/50 hover:bg-surface-raised"
              >
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h3 className="font-semibold text-foreground">{link.label}</h3>
                  <ArrowRight className="h-4 w-4 text-accent transition-transform group-hover:translate-x-1" />
                </div>
                <p className="text-sm leading-6 text-text-secondary">{link.description}</p>
              </Link>
            ))}
          </div>
        </section>

        <section id="landing-methodology" aria-labelledby="landing-methodology-heading" className="rounded-xl border border-border bg-card p-6 sm:p-8">
          <div className="flex items-start gap-4">
            <div className="mt-1 rounded-lg bg-accent/15 p-2 text-accent">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <h2 id="landing-methodology-heading" className="text-xl font-semibold text-foreground">
                Useful context, not just a number
              </h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-text-secondary">
                ScoreHub pairs a score or fixture with competition, status, standings and available statistics. Coverage and timing depend on the data provider, so we show availability notes instead of pretending every feed is complete.
              </p>
            </div>
          </div>
        </section>

        {page.faqs?.length ? (
          <section
            id={enhanced ? FAQ_SECTION_ID : undefined}
            tabIndex={enhanced ? -1 : undefined}
            aria-labelledby="landing-faq-heading"
            className="space-y-4"
          >
            <h2 id="landing-faq-heading" className="text-2xl font-semibold text-foreground">
              Frequently asked questions
            </h2>
            <div className="space-y-3">
              {page.faqs.map((faq) => (
                <details key={faq.question} className="rounded-xl border border-border bg-card p-4">
                  <summary className="cursor-pointer font-semibold text-foreground">{faq.question}</summary>
                  <p className="mt-3 max-w-3xl text-sm leading-6 text-text-secondary">{faq.answer}</p>
                </details>
              ))}
            </div>
          </section>
        ) : null}
      </article>
    </PageContainer>
  );
}

export default SportsLandingPage;
