import {FREE_MONEY_FAQS} from './freeMoneyMeta';
/**
 * The FAQ copy that ships as `FAQPage` structured data.
 *
 * Split out of `seoPages.ts` on purpose. That module also carries the club
 * registry's blurbs and the `/teams` link block — tens of kilobytes of copy
 * only the `/teams` route ever renders — and it used to sit in the entry chunk
 * solely because `seoMeta` asked it one question: "does this route have FAQs?".
 * Answering that here keeps the entry graph small and leaves `seoPages` to the
 * routes (and the build-time prerenderer) that actually need its links.
 *
 * Copy is moved verbatim; `seoPages.ts` reads these same arrays into its page
 * definitions, so the rendered `FAQPage` node is unchanged.
 */

export interface SeoFaq {
  question: string;
  answer: string;
}

/** Path → the questions rendered on that page. */
export const SEO_FAQS: Record<string, SeoFaq[]> = {
  '/free-money': FREE_MONEY_FAQS,
  // The broadcast listing. Every answer below maps to something BroadcastsPage
  // actually draws: the sport chips, the live/upcoming toggle, the matchday
  // filter, the per-competition grouping and the external-player notice.
  '/broadcasts': [
    {
      question: 'What does the ScoreHub broadcasts page show?',
      answer:
        'It lists the fixtures that currently have a live broadcast attached, grouped by competition. You can switch between live and upcoming listings, filter by sport, and narrow upcoming fixtures to a single matchday.',
    },
    {
      question: 'Where do the broadcast feeds come from?',
      answer:
        'Listings and feeds come from an independent third-party broadcast provider rather than from the sports data feeds behind the score pages. Feeds open in the provider\'s own player, which carries its own advertising.',
    },
    {
      question: 'Can I watch a match in another language?',
      answer:
        'Yes, where the provider publishes one. Opening a match shows every feed it carries, including language variants and the different quality options the provider offers.',
    },
    {
      question: 'Why does a match show a score but no broadcast?',
      answer:
        'Scores and fixtures come from ScoreHub\'s own sports data and are independent of the broadcast provider. A fixture can have live score coverage without any broadcast attached, and the match center stays available for those games.',
    },
    {
      question: 'Are broadcasts the same as the live streams page?',
      answer:
        'No. The live streams page lists what is streaming right now and keeps the score alongside it, while the broadcasts page lists fixtures with an attached broadcast and opens each one on its own page. They are deliberately separate listings.',
    },
  ],
  '/':   [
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
  '/predictions':   [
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
        {
          question: 'Can I use ScoreHub for jackpot predictions in Kenya, Nigeria, Tanzania or Ghana?',
          answer:
            'Yes. The predictions page carries a numbered jackpot slate: thirteen upcoming football fixtures in kickoff order, each with a published 1X2 price and the shortest price highlighted. It is ScoreHub’s own slip built from our odds feed, not any bookmaker’s official jackpot list, and no leg is guaranteed.',
        },
        {
          question: 'Where do the jackpot prices on this page come from?',
          answer:
            'Every price in the slate comes from the odds feed that supplies the rest of the page. A fixture without a published home, draw and away price is left off the slip rather than given an estimate, which is why the slate can be shorter than thirteen legs on a quiet day.',
        },
      ],
  '/sure-bets':   [
        {
          question: 'Does ScoreHub promise a winning bet?',
          answer:
            'No. ScoreHub does not promise a winning bet, guaranteed return or risk-free result. Sports outcomes are uncertain and users should never stake money they cannot afford to lose.',
        },
        {
          question: 'Where can I find jackpot picks for Kenya, Nigeria, Tanzania and Ghana?',
          answer:
            'The jackpot slate on this page lists thirteen upcoming football fixtures in kickoff order, each with the 1X2 prices a jackpot slip asks for and the market favourite highlighted. It is built from published prices and is not a bookmaker’s official jackpot list.',
        },
        {
          question: 'Is a sure bet the same as a jackpot leg?',
          answer:
            'No. A sure bet is a single match selection, while a jackpot requires calling every match on the slip — one wrong leg ends it. That is why the slate shows every price rather than a single pick, and why no result is guaranteed either way.',
        },
      ],
  '/football-live-scores':   [
        {
          question: 'Where can I find today’s football scores?',
          answer:
            'Open the Football Live Scores page or the full Match Center to see available live, upcoming and completed football fixtures from the connected data feeds.',
        },
      ],
  '/nba-scores':   [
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
  '/nfl-scores':   [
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
        {
          question: 'Where can I see the NFL standings?',
          answer:
            'The AFC and NFC tables sit directly below the game board on this page, ordered by record: wins, losses, ties, win percentage and points for and against, read from the league’s own standings. They update as games finish, and if the table cannot be read the page says so rather than showing a placeholder.',
        },
      ],
  '/sports-news':   [
        {
          question: 'Where can I check the score for a news story?',
          answer:
            'Use the related match center link on a story or open the full Match Center to search available live, upcoming and completed fixtures.',
        },
      ],
  '/previews':   [
        {
          question: 'How are the big matches on this page chosen?',
          answer:
            'Upcoming fixtures are ranked by the combined league-table position of the two sides, so ties between teams at the top of their tables appear first. Finished matches are ranked the same way.',
        },
      ],
  '/help':   [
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

  /**
   * Launch copy for the WNBA landing page. Every answer describes what the page
   * does as built: the board filters the basketball feed to WNBA fixtures, the
   * news block is the ESPN public feed, and there is no odds board on this page
   * — so none of it is promised here.
   */
  '/wnba-scores': [
    {
      question: 'What time do WNBA games tip off?',
      answer:
        'Tip-off times come from the connected basketball feed and are shown in your local time next to each fixture. Games still to be played stay on the board under the upcoming tab, so the next tip-off is visible without leaving the page.',
    },
    {
      question: 'Where can I find last night’s WNBA scores?',
      answer:
        'Completed games stay on the page under the finished tab with the final score. The Results page collects completed games across every sport ScoreHub covers.',
    },
    {
      question: 'How often do WNBA scores update?',
      answer:
        'While the page is open it refreshes the basketball feed automatically, and the note beside the source label shows when the feed last synced. Closing the page stops the refresh.',
    },
    {
      question: 'Are WNBA scores kept separate from NBA scores?',
      answer:
        'Yes. This page filters the basketball board to WNBA fixtures only, so WNBA results are never mixed in with NBA ones. NBA games live on the NBA scores page, which links back here.',
    },
    {
      question: 'What else is on the WNBA page?',
      answer:
        'Below the board the page carries WNBA news gathered from ESPN’s public news feed, plus links to the NBA scores page, the basketball hub and recent results across the site.',
    },
  ],

  /**
   * Launch copy for the college basketball landing page. The board accepts both
   * NCAA men's and women's games, which is why the answers say so rather than
   * picking one.
   */
  '/college-basketball-scores': [
    {
      question: 'Which college basketball games appear on this page?',
      answer:
        'NCAA men’s and women’s games. The board is filtered to college basketball, so NBA, WNBA and other leagues never appear in the list, and each fixture names the competition it belongs to.',
    },
    {
      question: 'Where can I find last night’s college basketball scores?',
      answer:
        'Completed games stay on the page under the finished tab with the final score. The Results page collects completed games across every sport ScoreHub covers.',
    },
    {
      question: 'How often do college basketball scores update?',
      answer:
        'While the page is open it refreshes the basketball feed automatically, and the note beside the source label shows when the feed last synced. Closing the page stops the refresh.',
    },
    {
      question: 'Are men’s and women’s college games on the same page?',
      answer:
        'Yes. Both are carried by the same board, and each fixture names its own competition so you can tell which one you are reading.',
    },
    {
      question: 'What else is on the college basketball page?',
      answer:
        'Below the board the page carries college basketball news gathered from ESPN’s public news feed, plus links to the NBA and WNBA score pages, the basketball hub and recent results.',
    },
  ],
};

/**
 * FAQs for an exact route, or `undefined` when the page publishes none.
 *
 * Deliberately a plain lookup: `seoMeta` calls this with the canonical pathname
 * on every navigation, and an unmatched path must cost nothing. Club hubs
 * (`/team/:slug`) are *not* in the table — their question interpolates the club
 * name, which lives in the club registry, so `TeamNewsPage` builds it with
 * `clubHubFaqs` and passes it to `setPageMeta` instead.
 */
export function faqsForPath(pathname: string): SeoFaq[] | undefined {
  return SEO_FAQS[pathname];
}

/**
 * The one templated question every club hub publishes.
 *
 * Kept here rather than in `seoPages` so both readers can share it without the
 * entry chunk pulling the club registry in: the prerenderer's club factory
 * calls it with a registry hub, and `TeamNewsPage` calls it with the hub it has
 * already resolved. Wording is pinned by `TeamNewsPage.test.tsx`.
 */
export function clubHubFaqs(hub: { name: string; shortName: string }): SeoFaq[] {
  return [
    {
      question: `Where can I read the latest ${hub.name} news?`,
      answer: `ScoreHub's ${hub.name} news page collects every ${hub.shortName} headline tracked from ESPN's public news feed — transfers, team news and match reaction — sorted with the newest stories first.`,
    },
  ];
}
