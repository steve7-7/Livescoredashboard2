import {FREE_MONEY_SEO as FREE_MONEY_META} from './freeMoneyMeta';
export interface SEOMeta {
  title: string;
  description: string;
  keywords?: string;
  ogImage?: string;
  /** Shape of `ogImage`; see SeoPageDefinition. Defaults to the wide card. */
  ogImageShape?: 'card' | 'mark';
  ogType?: string;
  canonicalUrl?: string;
  twitterCard?: string;
  robots?: string;
  structuredData?: Record<string, unknown>;
  /**
   * Questions this page publishes as `FAQPage` structured data.
   *
   * Only needed when the copy is generated rather than looked up by route —
   * club hubs interpolate the club name, so `/team/:slug` builds its own and
   * passes it here. Everything else is resolved from `faqsForPath`.
   */
  faqs?: SeoFaq[];
}

import { SITE_URL, absoluteImageUrl } from './siteUrl';
import { breadcrumbLabel } from './seoLabels';
import { faqsForPath, type SeoFaq } from './seoFaqs';
import { leagueMarkForPath } from '@/app/data/leagueMarks';

const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.png`;
/** Basketball pages (NBA/WNBA/college + basketball club hubs) share their own social card. */
export const BASKETBALL_OG_IMAGE = `${SITE_URL}/og-image-basketball.png`;
/**
 * Purpose-built 1200×630 card for the NFL page and NFL club hubs.
 *
 * The NFL page used to declare the league crest, which forced the *square*
 * Twitter card: a 500×500 logo centre-cropped into a 1.91:1 slot loses the
 * edges of the very mark the card exists to show, so the honest option was a
 * small square thumbnail. A real 1200×630 card lets the page keep the wide
 * card every other league page already uses, and it can say what the page is —
 * "NFL · Scores, Results & Kick-off Times" — which a crest cannot.
 *
 * The image carries no NFL or club trademarks, so it is safe to ship as-is.
 */
export const NFL_OG_IMAGE = `${SITE_URL}/og-image-nfl.png`;
const SITE_NAME = 'ScoreHub';
const DOMAIN = SITE_URL;

export const seoMetaData: Record<string, SEOMeta> = {
  freeMoney: {
    title: FREE_MONEY_META.title,
    description: FREE_MONEY_META.description,
    keywords: FREE_MONEY_META.keywords,
    canonicalUrl: `${DOMAIN}/free-money`,
    ogType: 'website',
    twitterCard: 'summary_large_image',
    robots: 'index, follow',
  },
  home: {
    title: 'Live Sports Scores, Fixtures & Results | ScoreHub',
    description:
      'Follow live football, basketball, baseball and tennis scores, fixtures, results, standings and match updates on ScoreHub.',
    keywords: 'live sports scores, live football scores, basketball scores, sports fixtures, match results',
    ogType: 'website',
    canonicalUrl: DOMAIN,
    twitterCard: 'summary_large_image',
  },
  liveScores: {
    title: 'Live Sports Scores & Match Updates | ScoreHub',
    description:
      'Follow live football, basketball, baseball and tennis scores with match status, fixtures and detailed updates on ScoreHub.',
    keywords: 'live sports scores, live match updates, football scores, basketball scores, real-time scores',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/live-scores`,
    twitterCard: 'summary_large_image',
  },
  predictions: {
    // Stays byte-identical to `SEO_PAGE_DEFINITIONS['/predictions']`: Google
    // indexes the prerendered document but visitors get this head after
    // hydration, and a mismatch is two different descriptions for one page.
    title: 'Football Predictions & Jackpot Tips | Kenya, Nigeria',
    description:
      'Football predictions and jackpot slips for Kenya, Nigeria, Tanzania and Ghana: 1X2 prices, confidence and published results. No outcome is guaranteed.',
    keywords:
      'football predictions Kenya, jackpot predictions, jackpot tips today, mega jackpot predictions, football predictions Nigeria, football predictions Tanzania, football predictions Ghana, 1X2 predictions, weekend jackpot, football picks today',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/predictions`,
    twitterCard: 'summary_large_image',
  },
  leaderboard: {
    title: 'Prediction Leaderboard Preview | ScoreHub',
    description:
      'Preview the ScoreHub leaderboard layout with clearly labelled sample profiles. Verified predictor rankings and accuracy figures are not available yet.',
    keywords: 'prediction leaderboard preview, sample rankings, accuracy tracking',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/leaderboard`,
    twitterCard: 'summary_large_image',
  },
  premium: {
    title: 'ScoreHub Premium 24-Hour Pass',
    description:
      'Review the one-time 24-hour ScoreHub Premium pass for pending prediction selections. Account-linked access starts after payment verification; no outcome is guaranteed.',
    keywords: 'premium daily pass, sports predictions, pending picks, KSh 100',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/premium`,
    twitterCard: 'summary_large_image',
  },
  results: {
    title: 'Sports Results, Recent Scores & Match Outcomes | ScoreHub',
    description:
      'Check recent football, basketball, baseball and tennis results with completed scores, prediction outcomes and match history on ScoreHub.',
    keywords: 'sports results, match results, completed matches, sports picks',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/results`,
    twitterCard: 'summary_large_image',
  },
  sureBets: {
    title: 'Sure Bets & Jackpot Analysis | Kenya, Nigeria, Ghana',
    description:
      'Sure bets and jackpot analysis for Kenya, Nigeria, Tanzania and Ghana — 1X2 prices, probability context and published results. No result is guaranteed.',
    keywords:
      'sure bets Kenya, sure bets Nigeria, jackpot analysis, jackpot slip, football betting tips Tanzania, football tips Ghana, 1X2 odds, mega jackpot analysis, responsible betting',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/sure-bets`,
    twitterCard: 'summary_large_image',
  },
  streams: {
    title: 'Live Sports Streams & Match Updates | ScoreHub',
    description:
      'Explore available live sports stream listings alongside real-time scores, match status and event updates on ScoreHub.',
    keywords: 'live sports streams, live football streams, watch matches, sports match updates',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/streams`,
    twitterCard: 'summary_large_image',
  },
  broadcasts: {
    // Kept byte-identical to SEO_PAGE_DEFINITIONS['/broadcasts']: the prerenderer
    // writes this head into the document a crawler reads, and `setPageMeta`
    // rewrites it in the browser. If the two disagree, the page shows one title
    // and ranks under another.
    title: 'Live Match Broadcasts, Feeds & Languages | ScoreHub',
    description:
      'Browse every fixture that has a live broadcast attached, grouped by competition, with the feeds and languages available for each match on ScoreHub.',
    keywords: 'match broadcasts, live football broadcast, match feeds, live stream languages',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/broadcasts`,
    twitterCard: 'summary_large_image',
  },
  highlights: {
    title: 'Football Highlights, Goals & Match Recaps | ScoreHub',
    description:
      'Watch full-time recaps, goals and key moments from recently finished football matches across the Premier League, La Liga and more on ScoreHub.',
    keywords: 'football highlights, match recaps, goals, full-time highlights, soccer highlights',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/highlights`,
    twitterCard: 'summary_large_image',
  },
  previews: {
    title: 'Match Previews & Reports - Premier League, LaLiga, UCL | ScoreHub',
    description:
      'All match previews and reports: big matches, form, predictions and full-time results across Premier League, LaLiga, Serie A, Bundesliga, Champions League.',
    keywords:
      'match previews, match reports, football previews, big matches, Premier League previews, Champions League previews',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/previews`,
    twitterCard: 'summary_large_image',
  },
  matches: {
    title: 'Match Center: Live Scores, Fixtures & Results | ScoreHub',
    description:
      'Use the ScoreHub match center to browse live scores, upcoming fixtures, finished matches, statistics and league standings.',
    keywords: 'sports match center, live match scores, fixtures, sports results, league standings',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/matches`,
    twitterCard: 'summary_large_image',
  },
  footballScores: {
    title: 'Football Live Scores, Fixtures & Results | ScoreHub',
    description:
      'Follow football live scores, fixtures, results, standings and match updates from leagues around the world on ScoreHub.',
    keywords: 'football live scores, soccer live scores, football fixtures, football results, soccer scores',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/football-live-scores`,
    twitterCard: 'summary_large_image',
  },
  premierLeagueScores: {
    title: 'Premier League Live Scores, Fixtures & Results | ScoreHub',
    description:
      'Check Premier League live scores, upcoming fixtures, recent results and table context with ScoreHub football coverage.',
    keywords: 'Premier League live scores, Premier League fixtures, Premier League results, EPL scores',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/premier-league-live-scores`,
    twitterCard: 'summary_large_image',
  },
  premierLeagueTable: {
    title: 'Premier League Table, Standings & Team Records | ScoreHub',
    description:
      'View the Premier League table with team positions, points, wins, draws, losses, goals and recent form on ScoreHub.',
    keywords: 'Premier League table, EPL standings, Premier League points, football league table',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/premier-league-table`,
    twitterCard: 'summary_large_image',
  },
  nbaScores: {
    title: 'NBA Scores, Fixtures & Results | ScoreHub',
    description:
      'Live basketball scores, fixtures and results across the NBA, WNBA, NBA G League, NBA Summer League, NCAA men’s and women’s college basketball, the NBL, FIBA World Cup and Olympic basketball with ScoreHub.',
    keywords:
      'NBA scores, WNBA scores, NBA G League scores, NBA Summer League scores, NCAA men’s basketball, NCAA women’s basketball, NBL scores, FIBA World Cup scores, Olympic basketball, live basketball scores, basketball fixtures, basketball results',
    ogType: 'website',
    // No ogImage: the NBA page belongs to one league, so `resolveSocialImage`
    // takes the NBA crest from the registry. The WNBA and college pages below
    // keep the basketball card — they span many competitions.
    canonicalUrl: `${DOMAIN}/nba-scores`,
    twitterCard: 'summary_large_image',
  },
  wnbaScores: {
    title: 'WNBA Scores, Fixtures & Results | ScoreHub',
    description: 'Follow WNBA scores, tip-off times, live quarter updates and recent results with ScoreHub women’s basketball coverage.',
    keywords: 'WNBA scores, WNBA results, WNBA fixtures, live WNBA scores, WNBA games, women’s professional basketball',
    ogType: 'website',
    ogImage: BASKETBALL_OG_IMAGE,
    canonicalUrl: `${DOMAIN}/wnba-scores`,
    twitterCard: 'summary_large_image',
  },
  collegeBasketballScores: {
    title: 'College Basketball Scores — NCAA Men’s & Women’s Hoops | ScoreHub',
    description:
      'Follow NCAA men’s and women’s college basketball scores, tip-off times, live updates, March Madness brackets and recent results with ScoreHub.',
    keywords: 'college basketball scores, NCAA men’s basketball, NCAA women’s basketball, March Madness scores, college hoops, college basketball results, NCAA tournament scores',
    ogType: 'website',
    ogImage: BASKETBALL_OG_IMAGE,
    canonicalUrl: `${DOMAIN}/college-basketball-scores`,
    twitterCard: 'summary_large_image',
  },
  mlbScores: {
    title: 'MLB Scores, Fixtures & Results | ScoreHub',
    description: 'Check MLB scores, game status, fixtures and recent baseball results with ScoreHub live sports coverage.',
    keywords: 'MLB scores, baseball scores, MLB results, live baseball scores, MLB fixtures',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/mlb-scores`,
    twitterCard: 'summary_large_image',
  },
  tennisScores: {
    title: 'Tennis Scores, Fixtures & Results | ScoreHub',
    description: 'Follow tennis scores, match status, scheduled fixtures and recent results with ScoreHub tennis coverage.',
    keywords: 'tennis scores, live tennis scores, tennis results, tennis fixtures, ATP scores',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/tennis-scores`,
    twitterCard: 'summary_large_image',
  },
  golfScores: {
    title: 'Golf Scores, Leaderboards & Results | ScoreHub',
    description: 'Follow golf scores, session results, tournament schedules and team-event points with ScoreHub PGA Tour and LPGA coverage.',
    keywords: 'golf scores, PGA Tour, LPGA, Presidents Cup, live golf',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/golf-scores`,
    twitterCard: 'summary_large_image',
  },
  mmaScores: {
    title: 'UFC & MMA Fight Results, Cards & Schedule | ScoreHub',
    description: 'Track UFC fight cards live — round clocks, decision and finish results, and upcoming main events with ScoreHub MMA coverage.',
    keywords: 'UFC scores, MMA fight results, UFC card, live MMA, fight night',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/mma-scores`,
    twitterCard: 'summary_large_image',
  },
  f1Scores: {
    title: 'F1 Session Times, Results & Race Weekend | ScoreHub',
    description: 'Follow Formula 1 practice, qualifying and grand prix sessions with local start times and results on ScoreHub.',
    keywords: 'F1 times, Formula 1 results, F1 practice, qualifying, race start time',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/f1-scores`,
    twitterCard: 'summary_large_image',
  },
  // The listing has to say what the page has. "Football coverage" was doubly
  // unhelpful: on this site "football" means the NFL, but to a searcher it means
  // the Premier League we also publish — so the description neither confirmed
  // intent nor separated the page from our own soccer URLs. Measured against
  // the seven listings on page one for "nfl scores" (ESPN, NFL.com, PFR,
  // Bleacher Report, CBS, Sofascore), a title of three generic nouns was the
  // only one carrying no fact at all: no week, no season, no promise of times.
  // Both this and SEO_PAGE_DEFINITIONS must stay in step; the prerendered
  // document is built from that one and the hydrated page from this one.
  nflScores: {
    title: 'NFL Scores — Live Results & Kick-off Times | ScoreHub',
    description: "NFL scores for every game of the week — live results as they finish, kick-off times, and every team's record across the full schedule.",
    keywords: 'NFL scores, NFL scores today, live NFL scores, NFL results, NFL fixtures, NFL kick-off times, NFL week schedule, NFL games today',
    ogType: 'website',
    // The wide card, not the crest: see NFL_OG_IMAGE. `resolveSocialImage`
    // reads the shape off the declaration, so this page declares a card and
    // gets `summary_large_image` instead of squeezing a square logo into it.
    ogImage: NFL_OG_IMAGE,
    canonicalUrl: `${DOMAIN}/nfl-scores`,
    twitterCard: 'summary_large_image',
  },
  // `AppLayout`'s PATH_META has always routed /nhl-scores to this key, but the
  // entry itself was missing — and because `seoMetaData` is typed as
  // `Record<string, SEOMeta>`, TypeScript could not notice. Every visit to the
  // NHL page therefore reset the document to the *home* title, description and
  // canonical. Crawlers read the prerendered file and never saw it; anyone
  // navigating within the app did.
  nhlScores: {
    title: 'NHL Scores, Fixtures & Results | ScoreHub',
    description: 'Follow NHL scores, game times, live updates and recent results with ScoreHub hockey coverage.',
    keywords: 'NHL scores, hockey scores, NHL results, NHL fixtures, live NHL scores',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/nhl-scores`,
    twitterCard: 'summary_large_image',
  },
  /**
   * The two sport-centre layouts imported from `src/nba-nfl`.
   *
   * They publish demonstration scorelines — their own footnote says so — so
   * they are mounted `noindex, follow`. The title still has to be their own:
   * without an entry here `AppLayout` falls back to the homepage meta, and a
   * second page serving the homepage's title is exactly the duplicate the
   * rest of this file exists to prevent.
   */
  basketballHub: {
    title: 'Basketball Hub: Scores, Standings & Players | ScoreHub',
    description: 'Browse basketball scores, standings, players and news.',
    keywords: 'basketball hub, basketball scores, standings',
    canonicalUrl: `${DOMAIN}/basketball`,
    robots: 'noindex, follow',
  },
  nflHub: {
    title: 'NFL Hub: Scores, Standings & Players | ScoreHub',
    description: 'Browse NFL scores, standings, players and news.',
    keywords: 'NFL hub, NFL scores, standings',
    canonicalUrl: `${DOMAIN}/nfl`,
    robots: 'noindex, follow',
  },
  basketballCenter: {
    title: 'Basketball Center: Leagues, Scores & Standings | ScoreHub',
    description:
      'Browse basketball competitions by region, compare scores and fixtures, and read league standings and player leaders on the ScoreHub Basketball Center.',
    keywords: 'basketball center, basketball scores, basketball leagues, basketball standings, EuroLeague scores, BAL scores',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/basketball-center`,
    robots: 'noindex, follow',
    twitterCard: 'summary_large_image',
  },
  nflCenter: {
    title: 'NFL Center: Scores, Fixtures & Standings | ScoreHub',
    description:
      'Track NFL matchups, AFC and NFC standings, weekly fixtures and player leaders in the ScoreHub NFL Center.',
    keywords: 'NFL center, NFL scores, NFL standings, AFC standings, NFC standings, NFL fixtures',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/nfl-center`,
    robots: 'noindex, follow',
    twitterCard: 'summary_large_image',
  },
  match: {
    title: 'Match Details, Live Score & Statistics | ScoreHub',
    description: 'Follow match details, live score, status and statistics on ScoreHub.',
    keywords: 'match details, live score, match statistics, sports score',
    ogType: 'article',
    canonicalUrl: `${DOMAIN}/matches`,
    twitterCard: 'summary_large_image',
  },
  settings: {
    title: 'Account Settings | ScoreHub',
    description: 'Manage your private ScoreHub account settings.',
    keywords: 'ScoreHub account settings',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/settings`,
    twitterCard: 'summary_large_image',
    robots: 'noindex, nofollow',
  },
  subscription: {
    title: 'Premium Pass & Payments | ScoreHub',
    description: 'View your private one-time premium pass and payment history.',
    keywords: 'ScoreHub premium pass payments',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/subscription`,
    twitterCard: 'summary_large_image',
    robots: 'noindex, nofollow',
  },
  news: {
    title: 'Sports News, Match Previews & Analysis | ScoreHub',
    description:
      'Read ScoreHub sports news, match previews, rivalry storylines and competition updates, then check the live score in the match center.',
    keywords: 'sports news, match previews, sports analysis, football news, basketball news, match reports',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/sports-news`,
    twitterCard: 'summary_large_image',
  },
  teams: {
    title: 'All Club News, Results & Fixtures | ScoreHub',
    description:
      'Browse every club hub ScoreHub covers — Premier League, La Liga, Bundesliga, Serie A, Ligue 1 and the NBA — with each club’s latest headlines, recent results and next fixtures.',
    keywords:
      'club news, football club news, Premier League clubs, La Liga clubs, Serie A clubs, Bundesliga clubs, NBA club news, team news hub',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/teams`,
    twitterCard: 'summary_large_image',
  },
  transfers: {
    title: 'Football Transfer News & Rumours from ESPN | ScoreHub',
    description:
      'Browse ESPN football news headlines about transfers, rumours, bids, loans and signings. These stories are not a verified record of completed deals.',
    keywords: 'football transfer news, soccer transfer rumours, signing news, ESPN football',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/transfers`,
    twitterCard: 'summary_large_image',
  },
  about: {
    title: 'About ScoreHub: Live Sports Scores & Match Insights',
    description:
      'Learn how ScoreHub brings together live sports scores, fixtures, results, standings and transparent match insights.',
    keywords: 'about ScoreHub, live sports platform, sports scores',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/about`,
    twitterCard: 'summary_large_image',
  },
  careers: {
    title: 'Careers at ScoreHub: Sports Technology Jobs',
    description: 'Explore careers at ScoreHub and join the team building better live sports score and match insight experiences.',
    keywords: 'ScoreHub careers, sports technology jobs, open roles',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/careers`,
    twitterCard: 'summary_large_image',
  },
  press: {
    title: 'ScoreHub Press & Media Resources',
    description: 'Find ScoreHub press resources, company information and media contacts for live sports coverage stories.',
    keywords: 'ScoreHub press, sports media, company news',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/press`,
    twitterCard: 'summary_large_image',
  },
  contact: {
    title: 'Contact ScoreHub: Support, Partnerships & Data Questions',
    description:
      'Contact ScoreHub for product support, partnerships, advertising, press enquiries and questions about sports data coverage.',
    keywords: 'contact ScoreHub, sports support, partnerships',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/contact`,
    twitterCard: 'summary_large_image',
  },
  advertise: {
    title: 'Advertise with ScoreHub: Reach Sports Fans',
    description: 'Explore advertising opportunities on ScoreHub for brands that want to reach an engaged sports audience.',
    keywords: 'advertise on ScoreHub, sports advertising, digital sports audience',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/advertise`,
    twitterCard: 'summary_large_image',
  },
  partners: {
    title: 'ScoreHub Partners: Sports, Media & Data',
    description: 'Discover partnership opportunities with ScoreHub for sports, media, technology and data organisations.',
    keywords: 'ScoreHub partners, sports partnerships, technology partners',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/partners`,
    twitterCard: 'summary_large_image',
  },
  help: {
    title: 'ScoreHub Help Center: Scores, Predictions & Accounts',
    description:
      'Find answers about ScoreHub live scores, match updates, predictions, alerts, premium access and responsible use.',
    keywords: 'ScoreHub help, sports scores support, account help',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/help`,
    twitterCard: 'summary_large_image',
  },
  terms: {
    title: 'Terms of Service | ScoreHub',
    description: 'Read the terms governing access to the ScoreHub live sports scores, match analysis and account services.',
    keywords: 'ScoreHub terms of service, platform terms',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/terms`,
    twitterCard: 'summary_large_image',
  },
  privacy: {
    title: 'Privacy Policy | ScoreHub',
    description: 'Read how ScoreHub collects, uses and protects information when you use the sports platform.',
    keywords: 'ScoreHub privacy policy, data protection, privacy',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/privacy`,
    twitterCard: 'summary_large_image',
  },
  cookies: {
    title: 'Cookie Policy | ScoreHub',
    description: 'Learn how ScoreHub uses cookies and similar technologies across the live sports platform.',
    keywords: 'ScoreHub cookie policy, cookies, tracking technologies',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/cookies`,
    twitterCard: 'summary_large_image',
  },
  accessibility: {
    title: 'Accessibility Statement | ScoreHub',
    description: 'Learn about ScoreHub accessibility work and how to request assistance using the sports platform.',
    keywords: 'ScoreHub accessibility, accessible sports platform',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/accessibility`,
    twitterCard: 'summary_large_image',
  },
};

export type PageMetaOverrides = Partial<SEOMeta>;

/**
 * Update the browser head after client-side navigation.
 *
 * Public routes are also prerendered during `vite build`, but this keeps title,
 * canonical, social cards and JSON-LD correct when a visitor navigates without
 * a full page load.
 */
/**
 * The social image for a page, and the shape that decides its card type.
 *
 * Precedence: what the caller asked for, then the page's own declaration, then
 * the league the page is about, then the site card. Reading the league from the
 * canonical URL rather than from the page key means the registry stays the only
 * place a crest is named.
 */
export function resolveSocialImage(meta: SEOMeta): { image: string; shape: 'card' | 'mark' } {
  if (meta.ogImage) {
    return { image: absoluteImageUrl(meta.ogImage), shape: meta.ogImageShape ?? 'card' };
  }

  const pathname = canonicalPathname(meta.canonicalUrl);
  const mark = pathname ? leagueMarkForPath(pathname) : null;
  if (mark) return { image: absoluteImageUrl(mark.image), shape: 'mark' };

  return { image: DEFAULT_OG_IMAGE, shape: 'card' };
}

/**
 * Pathname of a canonical URL, or null when there is nothing safe to parse.
 *
 * `setPageMeta` runs on every route change, so a malformed canonical must not
 * be able to throw through it and blank a page — the worst case here is a page
 * that keeps the site card.
 */
function canonicalPathname(canonicalUrl: string | undefined): string | null {
  if (!canonicalUrl) return null;
  try {
    return new URL(canonicalUrl).pathname;
  } catch {
    return null;
  }
}

export function setPageMeta(pageKey: keyof typeof seoMetaData, overrides: PageMetaOverrides = {}) {
  if (typeof document === 'undefined') return;

  const meta = { ...(seoMetaData[pageKey] || seoMetaData.home), ...overrides };
  document.title = meta.title;

  const social = resolveSocialImage(meta);
  // A square crest cropped into a 1.91:1 slot loses its edges, so the card type
  // follows the image. An explicit `twitterCard` still wins.
  const twitterCard =
    overrides.twitterCard ?? (social.shape === 'mark' ? 'summary' : meta.twitterCard || 'summary_large_image');

  const updateMeta = (name: string, content: string) => {
    let element = document.querySelector(`meta[name="${name}"]`) as HTMLMetaElement;
    if (!element) {
      element = document.createElement('meta');
      element.setAttribute('name', name);
      document.head.appendChild(element);
    }
    element.content = content;
  };

  const updateProperty = (property: string, content: string) => {
    let element = document.querySelector(`meta[property="${property}"]`) as HTMLMetaElement;
    if (!element) {
      element = document.createElement('meta');
      element.setAttribute('property', property);
      document.head.appendChild(element);
    }
    element.content = content;
  };

  updateMeta('description', meta.description);
  if (meta.keywords) updateMeta('keywords', meta.keywords);
  updateMeta('robots', meta.robots || 'index, follow');

  updateProperty('og:title', meta.title);
  updateProperty('og:description', meta.description);
  updateProperty('og:image', social.image);
  updateProperty('og:site_name', SITE_NAME);
  if (meta.ogType) updateProperty('og:type', meta.ogType);
  if (meta.canonicalUrl) updateProperty('og:url', meta.canonicalUrl);

  updateMeta('twitter:card', twitterCard);
  updateMeta('twitter:title', meta.title);
  updateMeta('twitter:description', meta.description);
  updateMeta('twitter:image', social.image);
  if (meta.canonicalUrl) updateMeta('twitter:url', meta.canonicalUrl);

  if (meta.canonicalUrl) {
    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement;
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = meta.canonicalUrl;
  }

  const existingSchema = document.getElementById('scorehub-seo-jsonld');
  existingSchema?.remove();

  const canonical = meta.canonicalUrl || `${DOMAIN}/`;
  const breadcrumbParts = new URL(canonical).pathname.split('/').filter(Boolean);
  const breadcrumbItems = [
    { '@type': 'ListItem', position: 1, name: 'Home', item: `${DOMAIN}/` },
    ...breadcrumbParts.map((part, index) => ({
      '@type': 'ListItem',
      position: index + 2,
      name: breadcrumbLabel(part),
      item: `${DOMAIN}/${breadcrumbParts.slice(0, index + 1).join('/')}`,
    })),
  ];

  const graph: Record<string, unknown>[] = [
    {
      '@type': 'Organization',
      '@id': `${DOMAIN}/#organization`,
      name: SITE_NAME,
      url: DOMAIN,
      logo: DEFAULT_OG_IMAGE,
    },
    {
      '@type': 'WebSite',
      '@id': `${DOMAIN}/#website`,
      name: SITE_NAME,
      url: DOMAIN,
      publisher: { '@id': `${DOMAIN}/#organization` },
      potentialAction: {
        '@type': 'SearchAction',
        target: `${DOMAIN}/?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    },
    {
      '@type': meta.ogType === 'article' ? 'Article' : 'CollectionPage',
      '@id': `${canonical}#webpage`,
      url: canonical,
      name: meta.title,
      description: meta.description,
      // The page's own image as structured data — this is what Google reads.
      // It ignores og:image, which exists for social previews.
      image: social.image,
      isPartOf: { '@id': `${DOMAIN}/#website` },
      breadcrumb: { '@id': `${canonical}#breadcrumb` },
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${canonical}#breadcrumb`,
      itemListElement: breadcrumbItems,
    },
  ];

  // `faqsForPath` rather than the whole `seoPages` registry: this is the only
  // thing `seoMeta` ever read from it, and importing the registry dragged the
  // club blurbs and the `/teams` link block into the entry chunk.
  const faqs = meta.faqs ?? faqsForPath(new URL(canonical).pathname);
  if (faqs?.length) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${canonical}#faq`,
      mainEntity: faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: { '@type': 'Answer', text: faq.answer },
      })),
    });
  }

  if (meta.structuredData) graph.push(meta.structuredData);

  const script = document.createElement('script');
  script.id = 'scorehub-seo-jsonld';
  script.type = 'application/ld+json';
  script.textContent = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph });
  document.head.appendChild(script);
}

export default seoMetaData;
