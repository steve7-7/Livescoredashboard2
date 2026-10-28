/**
 * Public SEO page definitions.
 *
 * These definitions are shared by the React landing pages and the Vite
 * prerender step. Keeping the copy, headings and internal links in one place
 * prevents the HTML Google receives before JavaScript runs from drifting away
 * from the page users see.
 */
import { ALL_CLUB_HUBS, NFL_CLUB_HUBS, teamNewsPath, type TeamHub } from '../app/data/teamHubs';
import { leagueMarkForPath } from '../app/data/leagueMarks';

/** Relative path of the basketball social card (see seoMeta.BASKETBALL_OG_IMAGE). */
export const BASKETBALL_OG_PATH = '/og-image-basketball.png';
/** Relative path of the NFL social card (see seoMeta.NFL_OG_IMAGE). */
export const NFL_OG_PATH = '/og-image-nfl.png';

export interface SeoLink {
  href: string;
  label: string;
  description: string;
}

export interface SeoFaq {
  question: string;
  answer: string;
}

export interface SeoPageDefinition {
  key: string;
  path: string;
  title: string;
  description: string;
  heading: string;
  eyebrow: string;
  intro: string;
  keywords: string;
  links: SeoLink[];
  faqs?: SeoFaq[];
  /** Account/developer pages are rendered with noindex and omitted from the sitemap. */
  indexable?: boolean;
  /**
   * Per-page social card. Either site-relative (e.g. '/og-image-basketball.png')
   * or an absolute URL — the league marks are served from the ESPN CDN, so they
   * arrive already absolute. Prerender defaults to '/og-image.png'.
   */
  ogImage?: string;
  /**
   * Shape of `ogImage`, which decides the Twitter card type.
   *
   * 'card' (default) is the 1200×630 branded card → `summary_large_image`.
   * 'mark' is a square league crest → `summary`, because a square in a 1.91:1
   * slot gets centre-cropped and would clip the crest's edges.
   */
  ogImageShape?: 'card' | 'mark';
}

const commonLinks: SeoLink[] = [
  {
    href: '/matches',
    label: 'Match center',
    description: 'Browse live, upcoming and completed matches in one place.',
  },
  {
    href: '/teams',
    label: 'All club news',
    description: 'Browse every club hub we cover, from the Premier League to the NBA.',
  },
  {
    href: '/results',
    label: 'Recent results',
    description: 'Review completed scores and recent match outcomes.',
  },
  {
    href: '/predictions',
    label: 'Predictions and analysis',
    description: 'Read match picks with confidence, odds and methodology notes.',
  },
];

/** Clubs a club page links to in its crawlable HTML. */
const SIBLING_CLUB_LINKS = 5;

/**
 * The clubs a club page links out to.
 *
 * Two problems are solved by the same list. The thirty club pages had **zero**
 * inbound internal links — they were reachable only through the sitemap, which
 * is the signature of "Discovered – currently not indexed". And they linked to
 * the same four generic cards as each other, so their link graphs were
 * byte-identical too.
 *
 * Walking *forward* through the league, wrapping at the end, spreads the links
 * evenly: every club is linked by the five that precede it, instead of the
 * first five clubs in the registry soaking up every link. A league smaller than
 * the list — La Liga and Ligue 1 cover three clubs each — is listed in full and
 * then topped up from the wider registry, so every club page carries the same
 * number of links.
 */
function siblingClubs(hub: TeamHub, limit: number = SIBLING_CLUB_LINKS): TeamHub[] {
  const indexable = ALL_CLUB_HUBS.filter((club) => club.indexable !== false);
  const peers = indexable.filter(
    (club) =>
      club.slug !== hub.slug &&
      club.sportPath === hub.sportPath &&
      club.leagueSlug === hub.leagueSlug,
  );
  const picked: TeamHub[] = [];

  if (peers.length <= limit) {
    // A league small enough to list in full is listed in full — those are the
    // clubs this club actually competes with.
    picked.push(...peers);
  } else {
    // Rotate through the league so coverage spreads. "Link to the first five"
    // would leave the tail of a fifteen-club league with no league-peer links.
    const league = indexable.filter(
      (club) => club.sportPath === hub.sportPath && club.leagueSlug === hub.leagueSlug,
    );
    const start = Math.max(0, league.findIndex((club) => club.slug === hub.slug));
    for (let step = 1; step <= league.length && picked.length < limit; step += 1) {
      const candidate = league[(start + step) % league.length];
      if (candidate.slug !== hub.slug) picked.push(candidate);
    }
  }

  // Top up from the wider registry so a one-club league still carries the same
  // number of links. Rotation continues from this club's own position rather
  // than from the top, or every small league would point at the same handful.
  if (picked.length < limit) {
    const start = Math.max(0, indexable.findIndex((club) => club.slug === hub.slug));
    for (let step = 1; step <= indexable.length && picked.length < limit; step += 1) {
      const candidate = indexable[(start + step) % indexable.length];
      if (candidate.slug === hub.slug || picked.includes(candidate)) continue;
      picked.push(candidate);
    }
  }

  return picked;
}

/** SEO definition for one club news page, generated from the team registry. */
function teamSeoDefinition(hub: TeamHub): SeoPageDefinition {
  return {
    key: `team-${hub.slug}`,
    path: teamNewsPath(hub.slug),
    // A club page is about a club, not a league, so it never gets a league
    // crest — it shares its sport's purpose-built wide card instead.
    ...(hub.sportPath === 'basketball' ? { ogImage: BASKETBALL_OG_PATH } : {}),
    ...(hub.sportPath === 'football' ? { ogImage: NFL_OG_PATH } : {}),
    title: `${hub.name} News — Latest Headlines & Updates | ScoreHub`,
    description: hub.blurb,
    heading: `${hub.name} News`,
    eyebrow: `${hub.leagueLabel} club news`,
    intro: hub.blurb,
    keywords: `${hub.name} news, ${hub.shortName} headlines, ${hub.name} transfers, ${hub.leagueLabel} news`,
    links: [
      {
        href: '/sports-news',
        label: 'All sports news',
        description: 'Browse the full multi-sport news hub.',
      },
      {
        href: '/transfers',
        label: 'Transfer coverage',
        description: 'Follow the latest transfer rumours and completed deals.',
      },
      ...commonLinks,
      // Club-specific links matter twice over: they are the only part of this
      // block that is not shared with every other club page, and they are what
      // gives the club pages inbound links from each other.
      ...siblingClubs(hub).map((other) => ({
        href: teamNewsPath(other.slug),
        label: `${other.name} news`,
        description: `${other.name} headlines, team news and recent results.`,
      })),
    ],
    // Kept deliberately, even though it is templated across all thirty clubs:
    // `TeamNewsPage.test.tsx` pins it as the page's FAQ structured data. The
    // shared wording it adds is small next to the club-specific results,
    // fixtures and headlines the build now injects, and adding real content is
    // a safer fix for the duplicate cluster than deleting what is already there.
    faqs: [
      {
        question: `Where can I read the latest ${hub.name} news?`,
        answer: `ScoreHub's ${hub.name} news page collects every ${hub.shortName} headline tracked from ESPN's public news feed — transfers, team news and match reaction — sorted with the newest stories first.`,
      },
    ],
  };
}

/**
 * The NFL clubs `/nfl-scores` links to.
 *
 * Not all thirty-two: the page's job is to score a week, and thirty-two exit
 * links would push the board off the screen before a reader saw a game. These
 * are the franchises with the largest search demand, so they are the pages a
 * reader arriving on "nfl scores" is most likely to want next. Every one of
 * them exists in the registry, so the link can never 404.
 */
const NFL_FEATURED_TEAMS = [
  'dallas-cowboys',
  'kansas-city-chiefs',
  'philadelphia-eagles',
  'san-francisco-49ers',
  'green-bay-packers',
  'pittsburgh-steelers',
  'buffalo-bills',
  'baltimore-ravens',
];

function nflTeamLinks(): SeoLink[] {
  const bySlug = new Map(NFL_CLUB_HUBS.map((club) => [club.slug, club]));
  return NFL_FEATURED_TEAMS.flatMap((slug) => {
    const club = bySlug.get(slug);
    return club
      ? [
          {
            href: teamNewsPath(club.slug),
            label: `${club.shortName} news`,
            description: `${club.name} headlines, recent results and next fixtures.`,
          },
        ]
      : [];
  });
}

const PAGE_DEFINITIONS: Record<string, SeoPageDefinition> = {
  '/': {
    key: 'home',
    path: '/',
    title: 'Live Sports Scores, Fixtures & Results | ScoreHub',
    description:
      'Follow live football, basketball, baseball and tennis scores, fixtures, results, standings and match updates on ScoreHub.',
    heading: 'Live Sports Scores',
    eyebrow: 'Real-time sports coverage',
    intro:
      'ScoreHub brings live scores, fixtures, results, standings and match context together so you can follow every important moment without refreshing several sites.',
    keywords: 'live sports scores, live football scores, basketball scores, sports fixtures, match results',
    links: [
      {
        href: '/football-live-scores',
        label: 'Football live scores',
        description: 'Follow football scores, fixtures and match events as they happen.',
      },
      {
        href: '/nba-scores',
        label: 'NBA scores',
        description: 'Check NBA scores, game times and recent results.',
      },
      {
        href: '/premier-league-live-scores',
        label: 'Premier League scores',
        description: 'Track Premier League live scores, fixtures and table context.',
      },
      {
        href: '/sports-news',
        label: 'Sports news and analysis',
        description: 'Read match context, previews and competition updates.',
      },
      ...commonLinks,
    ],
    faqs: [
      {
        question: 'How often are ScoreHub scores updated?',
        answer:
          'Live match data is refreshed by the connected sports feeds and the dashboard checks for updates automatically. Availability can vary by competition and provider.',
      },
      {
        question: 'Which sports does ScoreHub cover?',
        answer:
          'ScoreHub currently presents football, basketball, baseball and tennis coverage, with additional competitions depending on the live data feed.',
      },
    ],
  },
  '/matches': {
    key: 'matches',
    path: '/matches',
    title: 'Match Center: Live Scores, Fixtures & Results | ScoreHub',
    description:
      'Use the ScoreHub match center to browse live scores, upcoming fixtures, finished matches, statistics and league standings.',
    heading: 'Sports Match Center',
    eyebrow: 'Scores, fixtures and tables',
    intro:
      'Find the match you are looking for with live score updates, upcoming fixtures, finished results and league-table context in one searchable match center.',
    keywords: 'sports match center, live match scores, fixtures, sports results, league standings',
    links: [
      {
        href: '/football-live-scores',
        label: 'Football scores',
        description: 'See football matches and competitions covered by ScoreHub.',
      },
      {
        href: '/premier-league-table',
        label: 'Premier League table',
        description: 'Open the current Premier League standings and team records.',
      },
      ...commonLinks,
    ],
  },
  '/streams': {
    key: 'streams',
    path: '/streams',
    title: 'Live Sports Streams & Match Updates | ScoreHub',
    description:
      'Explore available live sports stream listings alongside real-time scores, match status and event updates on ScoreHub.',
    heading: 'Live Sports Streams',
    eyebrow: 'Watch and follow the action',
    intro:
      'See which ongoing matches have stream listings and keep the score, match status and key updates close while you watch.',
    keywords: 'live sports streams, live football streams, watch matches, sports match updates',
    links: [
      {
        href: '/matches',
        label: 'Live match center',
        description: 'Follow scores and match events even when a stream is unavailable.',
      },
      {
        href: '/football-live-scores',
        label: 'Football live scores',
        description: 'Open a focused football scores page with competition links.',
      },
      ...commonLinks,
    ],
  },
  '/predictions': {
    key: 'predictions',
    path: '/predictions',
    title: 'Sports Predictions & Match Analysis | ScoreHub',
    description:
      'Review ScoreHub sports predictions with confidence, odds, match context, published results and a transparent analysis approach.',
    heading: 'Sports Predictions & Analysis',
    eyebrow: 'Evidence-led match insights',
    intro:
      'Compare upcoming and completed picks with the match details, confidence and outcome information needed to make your own informed decision.',
    keywords: 'sports predictions, football predictions, match analysis, football picks, prediction results',
    links: [
      {
        href: '/sure-bets',
        label: 'Picks and analysis',
        description: 'Explore higher-confidence analysis with responsible-use guidance.',
      },
      {
        href: '/results',
        label: 'Prediction results',
        description: 'Review completed matches and published prediction outcomes.',
      },
      {
        href: '/predictions#prediction-methodology',
        label: 'Our methodology',
        description: 'Learn how ScoreHub presents prediction information and limitations.',
      },
    ],
    faqs: [
      {
        question: 'Are ScoreHub predictions guaranteed?',
        answer:
          'No. Predictions are estimates based on available data and can be wrong. They are provided for information and entertainment, not as a guarantee of profit or a substitute for independent research.',
      },
      {
        question: 'What information is shown with a prediction?',
        answer:
          'Where available, ScoreHub shows the fixture, competition, market, odds, confidence, rationale and eventual outcome so visitors can assess the pick in context.',
      },
    ],
  },
  '/results': {
    key: 'results',
    path: '/results',
    title: 'Sports Results, Recent Scores & Match Outcomes | ScoreHub',
    description:
      'Check recent football, basketball, baseball and tennis results with completed scores, prediction outcomes and match history on ScoreHub.',
    heading: 'Recent Sports Results',
    eyebrow: 'Completed matches and outcomes',
    intro:
      'Look back at recent scores and completed fixtures, then compare the result with the published match context and prediction record where available.',
    keywords: 'sports results, football results, recent match scores, completed fixtures, prediction results',
    links: [
      {
        href: '/matches',
        label: 'All matches',
        description: 'Switch back to live and upcoming fixtures.',
      },
      {
        href: '/predictions',
        label: 'Prediction feed',
        description: 'See upcoming picks and the filters available to visitors.',
      },
      {
        href: '/leaderboard',
        label: 'Leaderboard preview',
        description: 'View the labelled sample layout; verified rankings are not available yet.',
      },
    ],
  },
  '/sure-bets': {
    key: 'sureBets',
    path: '/sure-bets',
    title: 'Sports Picks & Betting Analysis | ScoreHub',
    description:
      'Explore ScoreHub sports picks with odds, probability context, completed results and clear responsible betting information. No result is guaranteed.',
    heading: 'Sports Picks & Betting Analysis',
    eyebrow: 'Research, not guarantees',
    intro:
      'Review high-confidence match analysis alongside published outcomes and the limitations of sports forecasting. Every pick remains uncertain.',
    keywords: 'sports picks, betting analysis, football tips, match odds, responsible betting',
    links: [
      {
        href: '/predictions',
        label: 'All predictions',
        description: 'Browse the main prediction feed and its filters.',
      },
      {
        href: '/results',
        label: 'Published results',
        description: 'Check completed match outcomes instead of relying on future claims.',
      },
      {
        href: '/predictions#responsible-use',
        label: 'Responsible use guidance',
        description: 'Read the limits and responsible-use notice before using picks.',
      },
    ],
    faqs: [
      {
        question: 'Does ScoreHub promise a winning bet?',
        answer:
          'No. ScoreHub does not promise a winning bet, guaranteed return or risk-free result. Sports outcomes are uncertain and users should never stake money they cannot afford to lose.',
      },
    ],
  },
  '/leaderboard': {
    key: 'leaderboard',
    path: '/leaderboard',
    title: 'Prediction Leaderboard Preview | ScoreHub',
    description:
      'Preview the ScoreHub leaderboard layout with clearly labelled sample profiles. Verified predictor rankings and accuracy figures are not available yet.',
    heading: 'Prediction Leaderboard Preview',
    eyebrow: 'Sample profiles only',
    intro:
      'There are no verified predictor rankings yet. You can preview fictional sample profiles to see how a future leaderboard might look.',
    keywords: 'prediction leaderboard preview, sample rankings, accuracy tracking',
    links: [
      {
        href: '/predictions',
        label: 'Browse predictions',
        description: 'Open the current prediction feed.',
      },
      {
        href: '/results',
        label: 'Review results',
        description: 'Inspect completed match outcomes when available.',
      },
      {
        href: '/predictions#prediction-methodology',
        label: 'Methodology',
        description: 'Understand how ScoreHub presents prediction information.',
      },
    ],
  },
  '/premium': {
    key: 'premium',
    path: '/premium',
    title: 'ScoreHub Premium 24-Hour Pass',
    description:
      'Review the one-time 24-hour ScoreHub Premium pass for pending prediction selections. Account-linked access starts after payment verification; no outcome is guaranteed.',
    heading: 'ScoreHub Premium',
    eyebrow: 'One-time 24-hour pass',
    intro:
      'A one-time premium pass unlocks pending prediction selections for your account after payment verification. It does not guarantee any result or renew automatically.',
    keywords: 'premium daily pass, sports predictions, pending picks, KSh 100',
    links: [
      {
        href: '/predictions',
        label: 'Free predictions',
        description: 'See the public prediction experience before upgrading.',
      },
      {
        href: '/help',
        label: 'Premium help',
        description: 'Find answers about access, billing and account features.',
      },
      {
        href: '/contact',
        label: 'Contact ScoreHub',
        description: 'Ask the team about plans or partnership opportunities.',
      },
    ],
  },
  '/football-live-scores': {
    key: 'footballScores',
    path: '/football-live-scores',
    title: 'Football Live Scores, Fixtures & Results | ScoreHub',
    description:
      'Follow football live scores, fixtures, results, standings and match updates from leagues around the world on ScoreHub.',
    heading: 'Football Live Scores',
    eyebrow: 'Football coverage',
    intro:
      'Track football matches as they happen, find upcoming fixtures and review completed results with competition and standings context.',
    keywords: 'football live scores, soccer live scores, football fixtures, football results, soccer scores',
    links: [
      {
        href: '/premier-league-live-scores',
        label: 'Premier League live scores',
        description: 'Follow one of the most searched football competitions.',
      },
      {
        href: '/premier-league-table',
        label: 'Premier League table',
        description: 'Review positions, points and goal difference.',
      },
      {
        href: '/matches',
        label: 'Full match center',
        description: 'Browse football plus other sports in the full match center.',
      },
    ],
    faqs: [
      {
        question: 'Where can I find today’s football scores?',
        answer:
          'Open the Football Live Scores page or the full Match Center to see available live, upcoming and completed football fixtures from the connected data feeds.',
      },
    ],
  },
  '/premier-league-live-scores': {
    key: 'premierLeagueScores',
    path: '/premier-league-live-scores',
    title: 'Premier League Live Scores, Fixtures & Results | ScoreHub',
    description:
      'Check Premier League live scores, upcoming fixtures, recent results and table context with ScoreHub football coverage.',
    heading: 'Premier League Live Scores',
    eyebrow: 'English top-flight football',
    intro:
      'Follow Premier League fixtures with live score updates, match status, recent results and links to the competition table.',
    keywords: 'Premier League live scores, Premier League fixtures, Premier League results, EPL scores',
    links: [
      {
        href: '/premier-league-table',
        label: 'Premier League table',
        description: 'See points, form and goal difference in the competition table.',
      },
      {
        href: '/football-live-scores',
        label: 'All football scores',
        description: 'Compare Premier League matches with other football competitions.',
      },
      {
        href: '/predictions',
        label: 'Premier League predictions',
        description: 'Check available match analysis with responsible-use guidance.',
      },
    ],
  },
  '/premier-league-table': {
    key: 'premierLeagueTable',
    path: '/premier-league-table',
    title: 'Premier League Table, Standings & Team Records | ScoreHub',
    description:
      'View the Premier League table with team positions, points, wins, draws, losses, goals and recent form on ScoreHub.',
    heading: 'Premier League Table',
    eyebrow: 'Standings and team records',
    intro:
      'Use the table to compare Premier League positions, points, results and goal difference. Standings depend on the current data feed.',
    keywords: 'Premier League table, EPL standings, Premier League points, football league table',
    links: [
      {
        href: '/premier-league-live-scores',
        label: 'Premier League live scores',
        description: 'Follow the matches that change the table.',
      },
      {
        href: '/football-live-scores',
        label: 'Football scores',
        description: 'Browse scores from other football competitions.',
      },
      {
        href: '/results',
        label: 'Recent results',
        description: 'Review completed scores and match outcomes.',
      },
    ],
  },
  // No `ogImage` here on purpose: the NBA page belongs to one league, so it
  // takes the NBA crest from the registry (see `withLeagueMarks`). The WNBA and
  // college pages below keep the basketball card — they span many competitions,
  // so no single crest could stand for them.
  '/nba-scores': {
    key: 'nbaScores',
    path: '/nba-scores',
    title: 'NBA Scores, Fixtures & Results | ScoreHub',
    description:
      'Live basketball scores, fixtures and results across the NBA, WNBA, NBA G League, NBA Summer League, NCAA men’s and women’s college basketball, the NBL, FIBA World Cup and Olympic basketball with ScoreHub.',
    heading: 'NBA Scores',
    eyebrow: 'Basketball coverage',
    intro:
      'Find NBA games alongside WNBA, G League, Summer League, NCAA men’s and women’s college, NBL and FIBA/Olympic action, check live score status and review recent results across the broader ScoreHub basketball and sports match center.',
    keywords:
      'NBA scores, WNBA scores, NBA G League scores, NBA Summer League scores, NCAA men’s basketball, NCAA women’s basketball, NBL scores, FIBA World Cup scores, Olympic basketball, live basketball scores, basketball fixtures, basketball results',
    links: [
      {
        href: '/matches',
        label: 'Basketball match center',
        description: 'Filter live, upcoming and completed basketball matches.',
      },
      {
        href: '/results',
        label: 'NBA results',
        description: 'Review completed games and recent scorelines.',
      },
      {
        href: '/football-live-scores',
        label: 'Football scores',
        description: 'Switch to ScoreHub football coverage.',
      },
      // Phase 3.2 (Class B, approved): appended, never replacing the three
      // above. They give the basketball page exits it did not have — its own
      // sport hub, the live stream board, the predictions board and the news
      // section — instead of leaving the page a link dead-end for basketball.
      {
        href: '/sport/basketball',
        label: 'Basketball hub',
        description: 'Browse ScoreHub basketball coverage and match entry points.',
      },
      {
        href: '/streams',
        label: 'Live streams',
        description: 'Find live stream listings across the sports ScoreHub covers.',
      },
      {
        href: '/predictions',
        label: 'Predictions',
        description: 'Read score predictions and match previews.',
      },
      {
        href: '/sports-news',
        label: 'Sports news',
        description: 'Follow headlines and analysis from the wider ScoreHub news desk.',
      },
    ],
    // Phase 3.1 (Class B, approved): the FAQ block. Every answer describes
    // behaviour the page actually has — the status tabs, the feed freshness
    // line, the quarter linescores and the competition chips — and never
    // promises live data the feeds may not carry.
    faqs: [
      {
        question: 'What time do NBA games start?',
        answer:
          'Tip-off times come from the connected basketball feed and are shown in your local time next to each fixture. Games still to be played appear under the upcoming and schedule tabs so you can plan around them.',
      },
      {
        question: 'Where can I find last night’s NBA scores?',
        answer:
          'Completed games stay on the page under the finished tab, with the final score, the quarter-by-quarter linescore and each team’s recent form. The Results page collects completed games across every sport ScoreHub covers.',
      },
      {
        question: 'How often do NBA scores update?',
        answer:
          'While the page is open it refreshes the basketball feed automatically, and the note beside the source label shows when the feed last updated along with how many games are live and upcoming. Availability can vary by competition and provider.',
      },
      {
        question: 'Can I see quarter-by-quarter NBA scores?',
        answer:
          'Yes. Live and finished games show the Q1 to Q4 linescore underneath both teams, and extra periods are labelled OT when a game goes to overtime.',
      },
      {
        question: 'What other basketball leagues does ScoreHub cover?',
        answer:
          'Beyond the NBA the basketball hub pulls the WNBA, NBA G League, every NBA Summer League (Las Vegas, California Classic, Salt Lake City, Sacramento, Orlando, Golden State), NCAA men’s and women’s college basketball, the Australian NBL, and the FIBA World Cup plus Olympic men’s and women’s basketball. The competition chips above the list filter it to one of them, and season records and recent form appear whenever the feed supplies them.',
      },
    ],
  },
  '/nhl-scores': {
    key: 'nhlScores',
    path: '/nhl-scores',
    title: 'NHL Scores, Fixtures & Results | ScoreHub',
    description:
      'Follow NHL scores, game times, live updates and recent results with ScoreHub hockey coverage.',
    heading: 'NHL Scores',
    eyebrow: 'Hockey coverage',
    intro:
      'Find NHL games, check live score status and review recent results alongside the broader ScoreHub hockey and sports match center.',
    keywords: 'NHL scores, hockey scores, NHL results, NHL fixtures, live NHL scores',
    links: [
      {
        href: '/matches',
        label: 'Hockey match center',
        description: 'Filter live, upcoming and completed hockey matches.',
      },
      {
        href: '/results',
        label: 'NHL results',
        description: 'Review completed games and recent scorelines.',
      },
      {
        href: '/football-live-scores',
        label: 'Football scores',
        description: 'Switch to ScoreHub football coverage.',
      },
    ],
  },
  '/nfl-scores': {
    key: 'nflScores',
    path: '/nfl-scores',
    // Named here rather than left to the league-mark pass: that pass would give
    // this page the square crest and force the small square Twitter card.
    ogImage: NFL_OG_PATH,
    title: 'NFL Scores — Live Results & Kick-off Times | ScoreHub',
    description:
      "NFL scores for every game of the week — live results as they finish, kick-off times, and every team's record across the full schedule.",
    heading: 'NFL Scores',
    eyebrow: 'NFL coverage',
    intro:
      'Find every NFL game of the week with its kick-off time, live score and result, then compare each team’s record across the full schedule. College football has its own board.',
    keywords:
      'NFL scores, NFL scores today, live NFL scores, NFL results, NFL fixtures, NFL kick-off times, NFL week schedule, NFL games today',
    links: [
      {
        href: '/matches',
        label: 'NFL match center',
        description: 'Filter live, upcoming and completed NFL games.',
      },
      {
        href: '/results',
        label: 'NFL results',
        description: 'Review completed games and recent scorelines.',
      },
      // The basketball page's own exits, mirrored: a sport hub, the live
      // broadcast board and the news desk. The NFL page was previously a
      // three-link dead end that pointed at its sibling sport rather than at
      // anything that serves football.
      {
        href: '/sport/football',
        label: 'Football hub',
        description: 'Browse ScoreHub football coverage, schedules and match entry points.',
      },
      {
        href: '/broadcasts',
        label: 'Live NFL broadcasts',
        description: 'Find live streams for NFL and college football games that are on now.',
      },
      {
        href: '/sports-news',
        label: 'NFL news',
        description: 'Follow headlines, previews and analysis from the football desk.',
      },
      {
        href: '/nba-scores',
        label: 'NBA scores',
        description: 'Switch to basketball coverage.',
      },
      // The league web. Until the NFL club hubs existed there was nowhere at
      // club level for this page to point — every hub in the registry was a
      // football club in the other sense — so the board ended at itself.
      ...nflTeamLinks(),
      {
        href: '/teams',
        label: 'All NFL team news',
        description: 'Every club hub ScoreHub covers, NFL included.',
      },
    ],
    // The FAQ block, mirroring the basketball page's (Phase 3.1) structure.
    // Every answer has to be true of this page as built: the kick-off windows
    // are the NFL's own scheduling pattern, and the last two answers describe
    // what the board and the broadcast listing actually do rather than
    // promising coverage ScoreHub cannot guarantee.
    faqs: [
      {
        question: 'What time do NFL games kick off?',
        answer:
          'Kick-off times on this page are shown in US Eastern. Most weeks the Sunday slate starts at 1:00 PM ET with a late window at 4:05 or 4:25 PM ET, Sunday Night Football kicks off around 8:20 PM ET, and Monday and Thursday games around 8:15 PM ET. The week’s exact times are on each game in the board above.',
      },
      {
        question: 'How often do NFL scores update?',
        answer:
          'The board reads a live scoreboard feed and refreshes automatically while the page is open, so scores, quarter and clock move without a reload. Timing depends on the provider rather than on the page, so a score can trail the broadcast by a play or two.',
      },
      {
        question: 'Does “football” on ScoreHub mean the NFL?',
        answer:
          'Yes. On ScoreHub, football means American football — the NFL here, with college football on its own board. Association football (soccer) has separate pages, including Premier League live scores and the wider football scores board.',
      },
      {
        question: 'Can I watch NFL games on ScoreHub?',
        answer:
          'ScoreHub lists live broadcast listings alongside the scores. Which games appear depends on the provider and your region, so a game can have a score without a feed, and a feed is never promised before the provider has confirmed it.',
      },
      {
        question: 'Where can I find last week’s NFL results?',
        answer:
          'Completed games stay on the board after the final whistle and are listed on the NFL results page. The match center filters every competition by live, upcoming and finished, so an earlier week can be reviewed in one place.',
      },
    ],
  },
  // Phase 4.1 (Class B, approved): WNBA landing page. It ships noindex and out
  // of the sitemap for this release, so the prerendered file can be checked
  // first. The next deploy flips `indexable` (and the sitemap follows it).
  '/wnba-scores': {
    key: 'wnbaScores',
    path: '/wnba-scores',
    ogImage: BASKETBALL_OG_PATH,
    title: 'WNBA Scores, Fixtures & Results | ScoreHub',
    description:
      'Follow WNBA scores, tip-off times, live quarter updates and recent results with ScoreHub women’s basketball coverage.',
    heading: 'WNBA Scores',
    eyebrow: 'Basketball coverage',
    intro:
      'Find WNBA games, check live score status and review recent results alongside the NBA and wider ScoreHub basketball coverage.',
    keywords: 'WNBA scores, WNBA results, WNBA fixtures, live WNBA scores, WNBA games',
    links: [
      {
        href: '/nba-scores',
        label: 'NBA scores',
        description: 'Follow NBA games, tip-off times and recent results.',
      },
      {
        href: '/sport/basketball',
        label: 'Basketball hub',
        description: 'Browse ScoreHub basketball coverage and match entry points.',
      },
      {
        href: '/results',
        label: 'Recent results',
        description: 'Review completed scores across every sport ScoreHub covers.',
      },
    ],
    indexable: false,
  },
  // Phase 4.2 (Class B, approved): men's college basketball landing page. It
  // ships noindex and out of the sitemap for this release; the next deploy
  // flips `indexable` (the sitemap follows it).
  '/college-basketball-scores': {
    key: 'collegeBasketballScores',
    path: '/college-basketball-scores',
    ogImage: BASKETBALL_OG_PATH,
    title: 'College Basketball Scores — NCAA Men’s & Women’s Hoops | ScoreHub',
    description:
      'Follow NCAA men’s and women’s college basketball scores, tip-off times, live updates, March Madness brackets and recent results with ScoreHub.',
    heading: 'College Basketball Scores',
    eyebrow: 'Basketball coverage',
    intro:
      'Find NCAA men’s and women’s college basketball games, check live score status and review recent results alongside the NBA, WNBA, G League and wider ScoreHub basketball coverage.',
    keywords: 'college basketball scores, NCAA men’s basketball, NCAA women’s basketball, March Madness scores, college hoops, college basketball results, NCAA tournament scores',
    links: [
      {
        href: '/nba-scores',
        label: 'NBA scores',
        description: 'Follow NBA games, tip-off times and recent results.',
      },
      {
        href: '/wnba-scores',
        label: 'WNBA scores',
        description: 'Follow WNBA games, times and recent results.',
      },
      {
        href: '/sport/basketball',
        label: 'Basketball hub',
        description: 'Browse ScoreHub basketball coverage and match entry points.',
      },
      {
        href: '/results',
        label: 'Recent results',
        description: 'Review completed scores across every sport ScoreHub covers.',
      },
    ],
    indexable: false,
  },
  '/mlb-scores': {
    key: 'mlbScores',
    path: '/mlb-scores',
    title: 'MLB Scores, Fixtures & Results | ScoreHub',
    description:
      'Check MLB scores, game status, fixtures and recent baseball results with ScoreHub live sports coverage.',
    heading: 'MLB Scores',
    eyebrow: 'Baseball coverage',
    intro:
      'Follow available MLB games and baseball results with live status, scheduled matchups and links to the full sports center.',
    keywords: 'MLB scores, baseball scores, MLB results, live baseball scores, MLB fixtures',
    links: [
      {
        href: '/matches',
        label: 'Baseball match center',
        description: 'Browse available baseball matches and status updates.',
      },
      {
        href: '/results',
        label: 'Recent baseball results',
        description: 'Review completed games and published scores.',
      },
      {
        href: '/nba-scores',
        label: 'NBA scores',
        description: 'Switch to basketball coverage.',
      },
    ],
  },
  '/tennis-scores': {
    key: 'tennisScores',
    path: '/tennis-scores',
    title: 'Tennis Scores, Fixtures & Results | ScoreHub',
    description:
      'Follow tennis scores, match status, scheduled fixtures and recent results with ScoreHub tennis coverage.',
    heading: 'Tennis Scores',
    eyebrow: 'Tennis coverage',
    intro:
      'Keep up with available tennis matches, set scores and completed results, then explore the full ScoreHub match center for more sports.',
    keywords: 'tennis scores, live tennis scores, tennis results, tennis fixtures, ATP scores',
    links: [
      {
        href: '/matches',
        label: 'Tennis match center',
        description: 'Browse available tennis matches and live status.',
      },
      {
        href: '/results',
        label: 'Tennis results',
        description: 'Review completed tennis scores and match outcomes.',
      },
      {
        href: '/football-live-scores',
        label: 'Football scores',
        description: 'Switch to ScoreHub football coverage.',
      },
    ],
  },
  '/golf-scores': {
    key: 'golfScores',
    path: '/golf-scores',
    title: 'Golf Scores, Leaderboards & Results | ScoreHub',
    description:
      'Follow golf scores, session results, tournament schedules and team-event points with ScoreHub PGA Tour and LPGA coverage.',
    heading: 'Golf Scores',
    eyebrow: 'Golf coverage',
    intro:
      'Track live team sessions, round results and upcoming tournaments from the PGA Tour and LPGA boards, then explore the full ScoreHub match center for more sports.',
    keywords: 'golf scores, PGA Tour, LPGA, Presidents Cup, live golf',
    links: [
      {
        href: '/matches',
        label: 'Golf match center',
        description: 'Browse available golf sessions and live status.',
      },
      {
        href: '/results',
        label: 'Golf results',
        description: 'Review completed sessions and recent results.',
      },
      {
        href: '/tennis-scores',
        label: 'Tennis scores',
        description: 'Switch to ScoreHub tennis coverage.',
      },
    ],
  },
  '/mma-scores': {
    key: 'mmaScores',
    path: '/mma-scores',
    title: 'UFC & MMA Fight Results, Cards & Schedule | ScoreHub',
    description:
      'Track UFC fight cards live — round clocks, decision and finish results, and upcoming main events with ScoreHub MMA coverage.',
    heading: 'UFC & MMA Scores',
    eyebrow: 'MMA coverage',
    intro:
      'Every fight on the card in one feed: live round clocks, official decisions and finishes, and the next UFC event with main-event start times.',
    keywords: 'UFC scores, MMA fight results, UFC card, live MMA, fight night',
    links: [
      {
        href: '/matches',
        label: 'MMA fight center',
        description: 'Browse fight cards and live bout status.',
      },
      {
        href: '/results',
        label: 'Fight results',
        description: 'Review decisions, finishes and recent cards.',
      },
      {
        href: '/football-live-scores',
        label: 'Football scores',
        description: 'Switch to ScoreHub football coverage.',
      },
    ],
  },
  '/f1-scores': {
    key: 'f1Scores',
    path: '/f1-scores',
    title: 'F1 Session Times, Results & Race Weekend | ScoreHub',
    description:
      'Follow Formula 1 practice, qualifying and grand prix sessions with local start times and results on ScoreHub.',
    heading: 'F1 Session Times & Results',
    eyebrow: 'Formula 1 coverage',
    intro:
      'Race weekends at a glance: FP1, FP2, qualifying and grand prix sessions with local start times and broadcast notes from the Formula 1 calendar.',
    keywords: 'F1 times, Formula 1 results, F1 practice, qualifying, race start time',
    links: [
      {
        href: '/matches',
        label: 'Racing session center',
        description: 'Browse the current grand prix weekend and session status.',
      },
      {
        href: '/results',
        label: 'Race results',
        description: 'Review completed sessions and race classifications.',
      },
      {
        href: '/football-live-scores',
        label: 'Football scores',
        description: 'Switch to ScoreHub football coverage.',
      },
    ],
  },
  '/transfers': {
    key: 'transfers',
    path: '/transfers',
    title: 'Football Transfer News & Rumours from ESPN | ScoreHub',
    description:
      'Browse ESPN football news headlines about transfers, rumours, bids, loans and signings. These stories are not a verified record of completed deals.',
    heading: 'Football Transfer News',
    eyebrow: 'ESPN football coverage',
    intro:
      'Search transfer-related ESPN soccer headlines and filter by league. Reports may include rumours and bids; this is not a verified list of completed transactions.',
    keywords: 'football transfer news, soccer transfer rumours, signing news, ESPN football',
    links: [
      {
        href: '/sports-news',
        label: 'Sports news',
        description: 'Explore match coverage and competition updates across sports.',
      },
      {
        href: '/matches',
        label: 'Match center',
        description: 'Check live scores and upcoming football fixtures.',
      },
    ],
  },
  '/sports-news': {
    key: 'news',
    path: '/sports-news',
    title: 'Sports News, Match Previews & Analysis | ScoreHub',
    description:
      'Read ScoreHub sports news, match previews, rivalry storylines and competition updates, then check the live score in the match center.',
    heading: 'Sports News & Match Analysis',
    eyebrow: 'Sports desk',
    intro:
      'Catch up on match context, rivalry storylines, player performances and competition updates, then use the ScoreHub match center to check the score behind the story.',
    keywords: 'sports news, match previews, sports analysis, football news, basketball news, match reports',
    links: [
      {
        href: '/matches',
        label: 'Match center',
        description: 'Check live scores, fixtures, results and standings behind the news.',
      },
      {
        href: '/football-live-scores',
        label: 'Football coverage',
        description: 'Follow football scores and competition updates.',
      },
      {
        href: '/nba-scores',
        label: 'NBA coverage',
        description: 'Open basketball scores, game times and results.',
      },
    ],
    faqs: [
      {
        question: 'Where can I check the score for a news story?',
        answer:
          'Use the related match center link on a story or open the full Match Center to search available live, upcoming and completed fixtures.',
      },
    ],
  },
  // The club index. Before it existed, the thirty club pages had no inbound
  // internal links at all — every one of them was reachable only from the
  // sitemap, which is why they sat in "Discovered – currently not indexed".
  // One hub that links to all of them, itself linked from every page's shared
  // link block, fixes the crawl graph in a single hop.
  '/teams': {
    key: 'teams',
    path: '/teams',
    title: 'All Club News, Results & Fixtures | ScoreHub',
    description:
      'Browse every club hub ScoreHub covers — NFL, Premier League, La Liga, Bundesliga, Serie A, Ligue 1 and the NBA — with each club’s latest headlines, recent results and next fixtures.',
    heading: 'All club news',
    eyebrow: 'Club hubs',
    intro:
      'Every club we cover has its own page on ScoreHub, with that club’s latest headlines, recent results and next fixtures in one place. Pick a club below, or read every story across every sport on the sports news hub.',
    keywords:
      'club news, football club news, Premier League clubs, La Liga clubs, Serie A clubs, Bundesliga clubs, NBA club news, team news hub',
    // The blurb is the club's own copy, so this hub carries thirty genuinely
    // different descriptions rather than thirty cards stamped from a template.
    links: ALL_CLUB_HUBS.filter((club) => club.indexable !== false).map((club) => ({
      href: teamNewsPath(club.slug),
      label: `${club.name} news`,
      description: club.blurb,
    })),
  },
  '/previews': {
    key: 'previews',
    path: '/previews',
    title: 'Match Previews & Reports - Premier League, LaLiga, UCL | ScoreHub',
    description:
      'All match previews and reports: big matches, form, predictions and full-time results across Premier League, LaLiga, Serie A, Bundesliga, Champions League.',
    heading: 'Previews & Reports',
    eyebrow: 'Match previews and full-time reports',
    intro:
      'The biggest upcoming ties and the latest finished matches across the top football leagues, ranked by combined league position — read a preview before kickoff or a report after full time.',
    keywords:
      'match previews, match reports, football previews, big matches, Premier League previews, Champions League previews',
    links: [
      {
        href: '/matches',
        label: 'Match center',
        description: 'Open live scores, fixtures and full match details.',
      },
      {
        href: '/sports-news',
        label: 'Sports news',
        description: 'Read match context and competition updates behind the fixtures.',
      },
      ...commonLinks,
    ],
    faqs: [
      {
        question: 'How are the big matches on this page chosen?',
        answer:
          'Upcoming fixtures are ranked by the combined league-table position of the two sides, so ties between teams at the top of their tables appear first. Finished matches are ranked the same way.',
      },
    ],
  },
  '/about': {
    key: 'about',
    path: '/about',
    title: 'About ScoreHub: Live Sports Scores & Match Insights',
    description:
      'Learn how ScoreHub brings together live sports scores, fixtures, results, standings and transparent match insights.',
    heading: 'About ScoreHub',
    eyebrow: 'Built for better sports context',
    intro:
      'ScoreHub helps fans follow live sport with a clear view of scores, fixtures, results, standings and match analysis from connected data providers.',
    keywords: 'about ScoreHub, live sports platform, sports scores, match insights, sports data',
    links: [
      {
        href: '/matches',
        label: 'Explore the match center',
        description: 'See the product experience with live and scheduled matches.',
      },
      {
        href: '/predictions',
        label: 'Read prediction methodology',
        description: 'Review picks together with their limitations and published outcomes.',
      },
      {
        href: '/contact',
        label: 'Contact the team',
        description: 'Send support, partnership or data questions to ScoreHub.',
      },
    ],
  },
  '/help': {
    key: 'help',
    path: '/help',
    title: 'ScoreHub Help Center: Scores, Predictions & Accounts',
    description:
      'Find answers about ScoreHub live scores, match updates, predictions, alerts, premium access and responsible use.',
    heading: 'ScoreHub Help Center',
    eyebrow: 'Answers for sports fans',
    intro:
      'Find practical help for using the match center, understanding prediction information, managing alerts and accessing your account.',
    keywords: 'ScoreHub help, live scores help, sports predictions help, account support, responsible betting',
    links: [
      {
        href: '/matches',
        label: 'Open the match center',
        description: 'Return to live scores, fixtures and standings.',
      },
      {
        href: '/contact',
        label: 'Contact support',
        description: 'Ask the team about an issue that is not answered here.',
      },
      {
        href: '/predictions#prediction-methodology',
        label: 'Prediction methodology',
        description: 'Learn how to interpret picks, confidence and outcomes.',
      },
    ],
    faqs: [
      {
        question: 'Why is a score or stream unavailable?',
        answer:
          'Coverage depends on the connected sports data provider and competition. A match can be unavailable, delayed or temporarily missing while the feed recovers.',
      },
      {
        question: 'How should I use predictions?',
        answer:
          'Treat predictions as informational analysis, not certainty. Check the published context, understand the risks and never stake money you cannot afford to lose.',
      },
    ],
  },
  '/contact': {
    key: 'contact',
    path: '/contact',
    title: 'Contact ScoreHub: Support, Partnerships & Data Questions',
    description:
      'Contact ScoreHub for product support, partnerships, advertising, press enquiries and questions about sports data coverage.',
    heading: 'Contact ScoreHub',
    eyebrow: 'We are here to help',
    intro:
      'Reach the ScoreHub team for support, partnership enquiries, press requests and feedback about live scores or match coverage.',
    keywords: 'contact ScoreHub, sports support, sports data partnership, live score support',
    links: [
      {
        href: '/help',
        label: 'Visit the Help Center',
        description: 'Find answers to common product and account questions.',
      },
      {
        href: '/about',
        label: 'About ScoreHub',
        description: 'Learn more about the platform and its data experience.',
      },
      {
        href: '/advertise',
        label: 'Advertising opportunities',
        description: 'Explore ways to reach sports fans on ScoreHub.',
      },
    ],
  },
  '/careers': {
    key: 'careers',
    path: '/careers',
    title: 'Careers at ScoreHub: Sports Technology Jobs',
    description: 'Explore careers at ScoreHub and join the team building better live sports score and match insight experiences.',
    heading: 'Careers at ScoreHub',
    eyebrow: 'Build the future of sports coverage',
    intro: 'Learn about opportunities to work on live sports data, product design, reliability and helpful fan experiences.',
    keywords: 'ScoreHub careers, sports technology jobs, sports data careers, live scores jobs',
    links: [
      { href: '/about', label: 'About ScoreHub', description: 'Learn about the product and our mission.' },
      { href: '/contact', label: 'Contact the team', description: 'Ask about roles, internships or partnerships.' },
      { href: '/sports-news', label: 'Our sports desk', description: 'See the kind of sports context we publish.' },
    ],
  },
  '/press': {
    key: 'press',
    path: '/press',
    title: 'ScoreHub Press & Media Resources',
    description: 'Find ScoreHub press resources, company information and media contacts for live sports coverage stories.',
    heading: 'ScoreHub Press & Media',
    eyebrow: 'Newsroom resources',
    intro: 'Find company information and contact options for journalists, publishers and media partners covering sports technology.',
    keywords: 'ScoreHub press, sports technology news, sports media contact, live scores company',
    links: [
      { href: '/about', label: 'About ScoreHub', description: 'Get the short version of what ScoreHub does.' },
      { href: '/contact', label: 'Media contact', description: 'Reach the team with a press request.' },
      { href: '/sports-news', label: 'Sports news', description: 'Review the public sports coverage experience.' },
    ],
  },
  '/advertise': {
    key: 'advertise',
    path: '/advertise',
    title: 'Advertise with ScoreHub: Reach Sports Fans',
    description: 'Explore advertising opportunities on ScoreHub for brands that want to reach an engaged sports audience.',
    heading: 'Advertise with ScoreHub',
    eyebrow: 'Reach sports fans',
    intro: 'Learn how brands and sports services can discuss relevant advertising opportunities across the ScoreHub experience.',
    keywords: 'advertise on ScoreHub, sports advertising, sports audience, football advertising',
    links: [
      { href: '/contact', label: 'Advertising enquiries', description: 'Contact the team to discuss an opportunity.' },
      { href: '/about', label: 'About the audience', description: 'Understand the product and sports coverage.' },
      { href: '/sports-news', label: 'Sports news hub', description: 'See the editorial context around the product.' },
    ],
  },
  '/partners': {
    key: 'partners',
    path: '/partners',
    title: 'ScoreHub Partners: Sports, Media & Data',
    description: 'Discover partnership opportunities with ScoreHub for sports, media, technology and data organisations.',
    heading: 'ScoreHub Partners',
    eyebrow: 'Build better sports experiences',
    intro: 'We are open to conversations with sports organisations, media companies, data providers and technology partners.',
    keywords: 'ScoreHub partners, sports data partnerships, sports technology partners, media partnerships',
    links: [
      { href: '/contact', label: 'Start a conversation', description: 'Send a partnership enquiry to the team.' },
      { href: '/about', label: 'About ScoreHub', description: 'Learn about the platform and its mission.' },
      { href: '/advertise', label: 'Advertising', description: 'Explore audience and campaign conversations.' },
    ],
  },
  '/terms': {
    key: 'terms',
    path: '/terms',
    title: 'Terms of Service | ScoreHub',
    description: 'Read the terms governing access to the ScoreHub live sports scores, match analysis and account services.',
    heading: 'Terms of Service',
    eyebrow: 'Platform terms',
    intro: 'Review the rules and conditions that apply when using ScoreHub services and information.',
    keywords: 'ScoreHub terms of service, platform terms, sports data terms',
    links: [
      { href: '/privacy', label: 'Privacy policy', description: 'Read how account and usage information is handled.' },
      { href: '/contact', label: 'Contact support', description: 'Ask a question about these terms.' },
      { href: '/help', label: 'Help Center', description: 'Find practical product guidance.' },
    ],
  },
  '/privacy': {
    key: 'privacy',
    path: '/privacy',
    title: 'Privacy Policy | ScoreHub',
    description: 'Read how ScoreHub collects, uses and protects information when you use the sports platform.',
    heading: 'Privacy Policy',
    eyebrow: 'Your information',
    intro: 'Learn what information ScoreHub handles, why it is used and what choices may be available to you.',
    keywords: 'ScoreHub privacy policy, sports platform privacy, data protection',
    links: [
      { href: '/cookies', label: 'Cookie policy', description: 'Learn about cookies and similar technologies.' },
      { href: '/terms', label: 'Terms of service', description: 'Read the conditions for using the platform.' },
      { href: '/contact', label: 'Privacy questions', description: 'Contact the team with a data request.' },
    ],
  },
  '/cookies': {
    key: 'cookies',
    path: '/cookies',
    title: 'Cookie Policy | ScoreHub',
    description: 'Learn how ScoreHub uses cookies and similar technologies across the live sports platform.',
    heading: 'Cookie Policy',
    eyebrow: 'Cookies and technology',
    intro: 'Understand the cookies and similar technologies that may support preferences, security and product measurement.',
    keywords: 'ScoreHub cookie policy, website cookies, tracking technologies',
    links: [
      { href: '/privacy', label: 'Privacy policy', description: 'Read the broader information-handling policy.' },
      { href: '/accessibility', label: 'Accessibility', description: 'Learn about accessible product experiences.' },
      { href: '/contact', label: 'Contact us', description: 'Ask a question about cookies.' },
    ],
  },
  '/accessibility': {
    key: 'accessibility',
    path: '/accessibility',
    title: 'Accessibility Statement | ScoreHub',
    description: 'Learn about ScoreHub accessibility work and how to request assistance using the sports platform.',
    heading: 'Accessibility Statement',
    eyebrow: 'Designed for more fans',
    intro: 'Read about ScoreHub accessibility efforts, supported interaction patterns and how to report a barrier.',
    keywords: 'ScoreHub accessibility, accessible sports platform, accessible live scores',
    links: [
      { href: '/contact', label: 'Report a barrier', description: 'Contact the team if a page is difficult to use.' },
      { href: '/help', label: 'Help Center', description: 'Find product guidance and support.' },
      { href: '/about', label: 'About ScoreHub', description: 'Learn about the platform.' },
    ],
  },
  // These routes remain directly reachable for users but should not compete in
  // search results with public product pages.
  '/settings': {
    key: 'settings',
    path: '/settings',
    title: 'Account Settings | ScoreHub',
    description: 'Manage your private ScoreHub account settings.',
    heading: 'Account Settings',
    eyebrow: 'Private account area',
    intro: 'Manage notification preferences and account settings after signing in.',
    keywords: 'ScoreHub account settings',
    links: commonLinks,
    indexable: false,
  },
  '/subscription': {
    key: 'subscription',
    path: '/subscription',
    title: 'Premium Pass & Payments | ScoreHub',
    description: 'View your private one-time premium pass and payment history.',
    heading: 'Premium Pass & Payments',
    eyebrow: 'Private account area',
    intro: 'Review your premium pass expiry and payment history after signing in.',
    keywords: 'ScoreHub premium pass payments',
    links: [{ href: '/help', label: 'Premium help', description: 'Find answers about plans and access.' }],
    indexable: false,
  },
  '/webhook': {
    key: 'webhook',
    path: '/webhook',
    title: 'Webhook Simulator | ScoreHub',
    description: 'Developer testing tool for ScoreHub integrations.',
    heading: 'Webhook Simulator',
    eyebrow: 'Developer tool',
    intro: 'This testing utility is not a public search page.',
    keywords: 'ScoreHub webhook simulator',
    links: [{ href: '/help', label: 'Help Center', description: 'Find public product support.' }],
    indexable: false,
  },
  // Per-club news hubs (/team/arsenal → "Arsenal News") — generated from the
  // shared team registry so routes, chips, prerender and sitemap all agree.
  ...Object.fromEntries(
    ALL_CLUB_HUBS.map((hub) => [
      teamNewsPath(hub.slug),
      { ...teamSeoDefinition(hub), ...(hub.indexable === false ? { indexable: false } : {}) },
    ]),
  ),
};

/**
 * Give every page about one league that league's crest.
 *
 * A definition that names its own `ogImage` keeps it — that is how the
 * basketball card survives on the WNBA and college pages, which belong to no
 * single league. Everything else asks `leagueMarkForPath`, which is empty for
 * the shared football page and for the non-sport pages, so those keep the
 * site-wide card rather than borrowing a competition that is not theirs.
 */
function withLeagueMarks(
  definitions: Record<string, SeoPageDefinition>,
): Record<string, SeoPageDefinition> {
  const withMarks: Record<string, SeoPageDefinition> = {};

  for (const [path, page] of Object.entries(definitions)) {
    if (page.ogImage) {
      withMarks[path] = page;
      continue;
    }
    const mark = leagueMarkForPath(path);
    withMarks[path] = mark ? { ...page, ogImage: mark.image, ogImageShape: 'mark' } : page;
  }

  return withMarks;
}

export const SEO_PAGE_DEFINITIONS: Record<string, SeoPageDefinition> =
  withLeagueMarks(PAGE_DEFINITIONS);

export function getSeoPageDefinition(pathname: string): SeoPageDefinition | undefined {
  return SEO_PAGE_DEFINITIONS[pathname];
}

export function getIndexableSeoPages(): SeoPageDefinition[] {
  return Object.values(SEO_PAGE_DEFINITIONS).filter((page) => page.indexable !== false);
}

export default SEO_PAGE_DEFINITIONS;
