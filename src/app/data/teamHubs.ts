// Team news hubs: the clubs that get their own /team/:slug news page.
//
// Pure data — imported by the React pages, the filtering service and the
// SEO/sitemap tooling (which runs in Node during `vite build`), so this file
// must stay free of network code and app imports.
//
// ESPN team ids are the ones from
// `site.api.espn.com/apis/site/v2/sports/soccer/eng.1/teams` (verified live
// 2026-09-27). Crests follow ESPN's deterministic logo CDN pattern.

export interface TeamHub {
  /** URL slug: /team/arsenal */
  slug: string;
  /** Full display name, e.g. "Manchester United". */
  name: string;
  /** Compact label for chips, e.g. "Man Utd". */
  shortName: string;
  /** Club abbreviation, e.g. "MAN". */
  abbr: string;
  /** ESPN team id — matches NewsArticle.teamTags[].id on live stories. */
  espnTeamId: string;
  /** ESPN sport path used by the schedule feed ('soccer', 'basketball'…). */
  sportPath: string;
  /** ESPN league slug for the schedule feed, e.g. 'eng.1', 'nba'. */
  leagueSlug: string;
  /** League label shown in the page eyebrow. */
  leagueLabel: string;
  /** Brand color (hex) used for the page accent. */
  color: string;
  /** Club crest URL. */
  crest: string;
  /**
   * Lowercase phrases used to match club stories that carry no team tag
   * (demo/seed articles). Word-boundary matching in teamNews.ts.
   */
  keywords: string[];
  /** One-line intro for the page header and SEO description. */
  blurb: string;
  /**
   * Launch flag (roadmap §5 Phase 4). `false` keeps the page `noindex` and out
   * of the sitemap until the next deploy flips it. Omitted means indexable,
   * as every existing club is.
   */
  indexable?: boolean;
}

function crest(espnTeamId: string): string {
  return `https://a.espncdn.com/i/teamlogos/soccer/500/${espnTeamId}.png`;
}

/**
 * Match phrases for an NFL club: the nickname and the full name.
 *
 * Derived rather than stored — thirty-two copies of a bare city name added
 * bytes to the entry bundle for matches the word-boundary matcher already
 * finds inside the full name.
 */
function nflKeywords(name: string, shortName: string): string[] {
  return [shortName.toLowerCase(), name.toLowerCase()];
}

/**
 * NFL crests are keyed by club abbreviation, not by the numeric team id the
 * soccer and NBA patterns use — `nfl/500/kc.png`, not `nfl/500/12.png`.
 */
function nflCrest(abbr: string): string {
  return `https://a.espncdn.com/i/teamlogos/nfl/500/${abbr.toLowerCase()}.png`;
}

/**
 * Premier League top clubs first — the teams fans search for by name.
 * Expand coverage by adding entries here; routes, chips, sitemap and
 * prerender pages all read this list.
 */
export const TOP_CLUB_HUBS: TeamHub[] = [
  {
    slug: 'arsenal',
    name: 'Arsenal',
    shortName: 'Arsenal',
    abbr: 'ARS',
    espnTeamId: '359',
    sportPath: 'soccer',
    leagueSlug: 'eng.1',
    leagueLabel: 'Premier League',
    color: '#e20520',
    crest: crest('359'),
    keywords: ['arsenal', 'gunners'],
    blurb:
      'Every Arsenal story tracked on ScoreHub — transfer talk, team news, match reaction and Premier League coverage in one place.',
  },
  {
    slug: 'chelsea',
    name: 'Chelsea',
    shortName: 'Chelsea',
    abbr: 'CHE',
    espnTeamId: '363',
    sportPath: 'soccer',
    leagueSlug: 'eng.1',
    leagueLabel: 'Premier League',
    color: '#144992',
    crest: crest('363'),
    keywords: ['chelsea', 'stamford bridge'],
    blurb:
      'Latest Chelsea headlines — signings, selection news, match reports and storylines from across the Blues’ season.',
  },
  {
    slug: 'liverpool',
    name: 'Liverpool',
    shortName: 'Liverpool',
    abbr: 'LIV',
    espnTeamId: '364',
    sportPath: 'soccer',
    leagueSlug: 'eng.1',
    leagueLabel: 'Premier League',
    color: '#c8102e',
    crest: crest('364'),
    keywords: ['liverpool', 'anfield'],
    blurb:
      'Liverpool news as it breaks — transfer updates, injury reports, match analysis and reaction from Anfield.',
  },
  {
    slug: 'manchester-city',
    name: 'Manchester City',
    shortName: 'Man City',
    abbr: 'MNC',
    espnTeamId: '382',
    sportPath: 'soccer',
    leagueSlug: 'eng.1',
    leagueLabel: 'Premier League',
    color: '#6cabdd',
    crest: crest('382'),
    keywords: ['manchester city', 'man city', 'etihad'],
    blurb:
      'Manchester City headlines — squad updates, tactical analysis, transfers and every twist of the title race.',
  },
  {
    slug: 'manchester-united',
    name: 'Manchester United',
    shortName: 'Man Utd',
    abbr: 'MAN',
    espnTeamId: '360',
    sportPath: 'soccer',
    leagueSlug: 'eng.1',
    leagueLabel: 'Premier League',
    color: '#da020e',
    crest: crest('360'),
    keywords: ['manchester united', 'man united', 'man utd', 'old trafford'],
    blurb:
      'Manchester United news and reaction — team selection, transfers, match reports and everything around Old Trafford.',
  },
  {
    slug: 'tottenham-hotspur',
    name: 'Tottenham Hotspur',
    shortName: 'Spurs',
    abbr: 'TOT',
    espnTeamId: '367',
    sportPath: 'soccer',
    leagueSlug: 'eng.1',
    leagueLabel: 'Premier League',
    color: '#132257',
    crest: crest('367'),
    keywords: ['tottenham', 'tottenham hotspur', 'spurs'],
    blurb:
      'Tottenham Hotspur coverage — team news, transfers, match analysis and the stories shaping Spurs’ season.',
  },
];

/** Path for a club's news page, e.g. teamNewsPath('arsenal') → "/team/arsenal". */
/**
 * NBA clubs (roadmap 4.4): one per release. Kept in their own list so the
 * Premier League club strips and chips stay unchanged; the route, the SEO
 * generator and the sitemap read both lists through ALL_CLUB_HUBS.
 */
export const NBA_CLUB_HUBS: TeamHub[] = [
  {
    slug: 'los-angeles-lakers',
    name: 'Los Angeles Lakers',
    shortName: 'Lakers',
    abbr: 'LAL',
    espnTeamId: '13',
    sportPath: 'basketball',
    leagueSlug: 'nba',
    leagueLabel: 'NBA',
    color: '#552583',
    crest: 'https://a.espncdn.com/i/teamlogos/nba/500/lal.png',
    keywords: ['lakers', 'los angeles lakers', 'la lakers'],
    blurb:
      'Every Lakers story tracked on ScoreHub — roster moves, team news, game reaction and NBA coverage in one place.',
    indexable: false,
  },
];

/**
 * Extended club coverage — the search-heavy clubs beyond the launch six.
 * Every entry here launches INDEXABLE (indexable omitted): pages, sitemap
 * entries and prerender blocks are generated automatically through
 * ALL_CLUB_HUBS. ESPN team ids follow the same public-API source as the
 * launch list; crests use the deterministic ESPN logo CDN pattern.
 */
export const MORE_CLUB_HUBS: TeamHub[] = [
  // ── Premier League ────────────────────────────────────────────────────────
  {
    slug: 'newcastle-united',
    name: 'Newcastle United',
    shortName: 'Newcastle',
    abbr: 'NEW',
    espnTeamId: '361',
    sportPath: 'soccer',
    leagueSlug: 'eng.1',
    leagueLabel: 'Premier League',
    color: '#241f20',
    crest: crest('361'),
    keywords: ['newcastle', 'newcastle united', 'magpies'],
    blurb:
      'Newcastle United news — transfers, team news, match reaction and every storyline from St James\u2019 Park.',
  },
  {
    slug: 'aston-villa',
    name: 'Aston Villa',
    shortName: 'Aston Villa',
    abbr: 'AVL',
    espnTeamId: '362',
    sportPath: 'soccer',
    leagueSlug: 'eng.1',
    leagueLabel: 'Premier League',
    color: '#670e36',
    crest: crest('362'),
    keywords: ['aston villa', 'villa park'],
    blurb:
      'Aston Villa headlines — signings, selection news and match coverage from across the club\u2019s season.',
  },
  {
    slug: 'west-ham-united',
    name: 'West Ham United',
    shortName: 'West Ham',
    abbr: 'WHU',
    espnTeamId: '371',
    sportPath: 'soccer',
    leagueSlug: 'eng.1',
    leagueLabel: 'Premier League',
    color: '#7a263a',
    crest: crest('371'),
    keywords: ['west ham', 'west ham united', 'hammers'],
    blurb:
      'West Ham United news — transfer updates, team news and match reaction from the London Stadium.',
  },
  {
    slug: 'brighton',
    name: 'Brighton & Hove Albion',
    shortName: 'Brighton',
    abbr: 'BHA',
    espnTeamId: '331',
    sportPath: 'soccer',
    leagueSlug: 'eng.1',
    leagueLabel: 'Premier League',
    color: '#0057b8',
    crest: crest('331'),
    keywords: ['brighton', 'brighton and hove albion', 'albion'],
    blurb:
      'Brighton & Hove Albion coverage — recruitment stories, team news and Premier League match analysis.',
  },
  {
    slug: 'crystal-palace',
    name: 'Crystal Palace',
    shortName: 'Crystal Palace',
    abbr: 'CRY',
    espnTeamId: '384',
    sportPath: 'soccer',
    leagueSlug: 'eng.1',
    leagueLabel: 'Premier League',
    color: '#1b458f',
    crest: crest('384'),
    keywords: ['crystal palace', 'palace', 'selhurst park'],
    blurb:
      'Crystal Palace news — transfers, injury updates and match reaction from Selhurst Park.',
  },
  {
    slug: 'everton',
    name: 'Everton',
    shortName: 'Everton',
    abbr: 'EVE',
    espnTeamId: '368',
    sportPath: 'soccer',
    leagueSlug: 'eng.1',
    leagueLabel: 'Premier League',
    color: '#003399',
    crest: crest('368'),
    keywords: ['everton', 'goodison park'],
    blurb:
      'Everton headlines — team news, transfer talk and match coverage from across the season.',
  },
  {
    slug: 'fulham',
    name: 'Fulham',
    shortName: 'Fulham',
    abbr: 'FUL',
    espnTeamId: '370',
    sportPath: 'soccer',
    leagueSlug: 'eng.1',
    leagueLabel: 'Premier League',
    color: '#1f1f1f',
    crest: crest('370'),
    keywords: ['fulham', 'craven cottage'],
    blurb:
      'Fulham news — signings, selection updates and Premier League match reaction from Craven Cottage.',
  },
  {
    slug: 'wolverhampton-wanderers',
    name: 'Wolverhampton Wanderers',
    shortName: 'Wolves',
    abbr: 'WOL',
    espnTeamId: '380',
    sportPath: 'soccer',
    leagueSlug: 'eng.1',
    leagueLabel: 'Premier League',
    color: '#fdb913',
    crest: crest('380'),
    keywords: ['wolves', 'wolverhampton', 'wolverhampton wanderers'],
    blurb:
      'Wolves coverage — transfer news, team updates and match analysis from Molineux.',
  },
  {
    slug: 'nottingham-forest',
    name: 'Nottingham Forest',
    shortName: 'Nott\u2019m Forest',
    abbr: 'NFO',
    espnTeamId: '393',
    sportPath: 'soccer',
    leagueSlug: 'eng.1',
    leagueLabel: 'Premier League',
    color: '#dd0000',
    crest: crest('393'),
    keywords: ['nottingham forest', 'nottingham'],
    blurb:
      'Nottingham Forest news — squad updates, transfer stories and Premier League match reaction.',
  },
  // ── La Liga ───────────────────────────────────────────────────────────────
  {
    slug: 'real-madrid',
    name: 'Real Madrid',
    shortName: 'Real Madrid',
    abbr: 'RMA',
    espnTeamId: '86',
    sportPath: 'soccer',
    leagueSlug: 'esp.1',
    leagueLabel: 'La Liga',
    color: '#febe10',
    crest: crest('86'),
    keywords: ['real madrid', 'bernabeu'],
    blurb:
      'Real Madrid news — galáctico transfer talk, team news, Champions League nights and La Liga coverage.',
  },
  {
    slug: 'barcelona',
    name: 'Barcelona',
    shortName: 'Barcelona',
    abbr: 'BAR',
    espnTeamId: '83',
    sportPath: 'soccer',
    leagueSlug: 'esp.1',
    leagueLabel: 'La Liga',
    color: '#a50044',
    crest: crest('83'),
    keywords: ['barcelona', 'barca', 'camp nou'],
    blurb:
      'Barcelona headlines — transfers, squad news and match reaction from across the Blaugrana season.',
  },
  {
    slug: 'atletico-madrid',
    name: 'Atlético de Madrid',
    shortName: 'Atlético',
    abbr: 'ATM',
    espnTeamId: '84',
    sportPath: 'soccer',
    leagueSlug: 'esp.1',
    leagueLabel: 'La Liga',
    color: '#cb3524',
    crest: crest('84'),
    keywords: ['atletico madrid', 'atletico', 'atl\u00e9tico'],
    blurb:
      'Atlético de Madrid news — transfer updates, team selection and La Liga match coverage.',
  },
  // ── Bundesliga ────────────────────────────────────────────────────────────
  {
    slug: 'bayern-munich',
    name: 'Bayern Munich',
    shortName: 'Bayern',
    abbr: 'FCB',
    espnTeamId: '132',
    sportPath: 'soccer',
    leagueSlug: 'ger.1',
    leagueLabel: 'Bundesliga',
    color: '#dc052d',
    crest: crest('132'),
    keywords: ['bayern munich', 'bayern'],
    blurb:
      'Bayern Munich news — transfers, team news and Bundesliga and Champions League coverage.',
  },
  {
    slug: 'borussia-dortmund',
    name: 'Borussia Dortmund',
    shortName: 'Dortmund',
    abbr: 'BVB',
    espnTeamId: '124',
    sportPath: 'soccer',
    leagueSlug: 'ger.1',
    leagueLabel: 'Bundesliga',
    color: '#fde100',
    crest: crest('124'),
    keywords: ['borussia dortmund', 'dortmund', 'bvb'],
    blurb:
      'Borussia Dortmund headlines — transfer talk, match reaction and stories from the Yellow Wall.',
  },
  {
    slug: 'bayer-leverkusen',
    name: 'Bayer Leverkusen',
    shortName: 'Leverkusen',
    abbr: 'LEV',
    espnTeamId: '131',
    sportPath: 'soccer',
    leagueSlug: 'ger.1',
    leagueLabel: 'Bundesliga',
    color: '#e32221',
    crest: crest('131'),
    keywords: ['bayer leverkusen', 'leverkusen'],
    blurb:
      'Bayer Leverkusen news — team updates, transfers and Bundesliga match coverage.',
  },
  // ── Serie A ───────────────────────────────────────────────────────────────
  {
    slug: 'juventus',
    name: 'Juventus',
    shortName: 'Juventus',
    abbr: 'JUV',
    espnTeamId: '111',
    sportPath: 'soccer',
    leagueSlug: 'ita.1',
    leagueLabel: 'Serie A',
    color: '#1a1a1a',
    crest: crest('111'),
    keywords: ['juventus', 'juve'],
    blurb:
      'Juventus news — transfer updates, team news and Serie A match reaction from Turin.',
  },
  {
    slug: 'inter-milan',
    name: 'Inter Milan',
    shortName: 'Inter',
    abbr: 'INT',
    espnTeamId: '110',
    sportPath: 'soccer',
    leagueSlug: 'ita.1',
    leagueLabel: 'Serie A',
    color: '#0068a8',
    crest: crest('110'),
    keywords: ['inter milan', 'inter'],
    blurb:
      'Inter Milan headlines — signings, selection news and Serie A and European match coverage.',
  },
  {
    slug: 'ac-milan',
    name: 'AC Milan',
    shortName: 'AC Milan',
    abbr: 'MIL',
    espnTeamId: '103',
    sportPath: 'soccer',
    leagueSlug: 'ita.1',
    leagueLabel: 'Serie A',
    color: '#fb090b',
    crest: crest('103'),
    keywords: ['ac milan', 'milan'],
    blurb:
      'AC Milan news — transfer stories, team updates and match reaction from the San Siro.',
  },
  {
    slug: 'napoli',
    name: 'Napoli',
    shortName: 'Napoli',
    abbr: 'NAP',
    espnTeamId: '114',
    sportPath: 'soccer',
    leagueSlug: 'ita.1',
    leagueLabel: 'Serie A',
    color: '#12a0d7',
    crest: crest('114'),
    keywords: ['napoli'],
    blurb:
      'Napoli coverage — transfers, team news and Serie A match analysis from the Diego Armando Maradona Stadium.',
  },
  {
    slug: 'roma',
    name: 'Roma',
    shortName: 'Roma',
    abbr: 'ROM',
    espnTeamId: '100',
    sportPath: 'soccer',
    leagueSlug: 'ita.1',
    leagueLabel: 'Serie A',
    color: '#8e1f2f',
    crest: crest('100'),
    keywords: ['roma', 'as roma'],
    blurb:
      'Roma news — transfer talk, squad updates and Serie A match reaction from the capital.',
  },
  {
    slug: 'lazio',
    name: 'Lazio',
    shortName: 'Lazio',
    abbr: 'LAZ',
    espnTeamId: '107',
    sportPath: 'soccer',
    leagueSlug: 'ita.1',
    leagueLabel: 'Serie A',
    color: '#33a3dd',
    crest: crest('107'),
    keywords: ['lazio', 'ss lazio'],
    blurb:
      'Lazio headlines — team news, transfers and Serie A coverage from the Stadio Olimpico.',
  },
  // ── Ligue 1 ───────────────────────────────────────────────────────────────
  {
    slug: 'paris-saint-germain',
    name: 'Paris Saint-Germain',
    shortName: 'PSG',
    abbr: 'PSG',
    espnTeamId: '160',
    sportPath: 'soccer',
    leagueSlug: 'fra.1',
    leagueLabel: 'Ligue 1',
    color: '#004170',
    crest: crest('160'),
    keywords: ['paris saint-germain', 'paris saint germain', 'psg'],
    blurb:
      'Paris Saint-Germain news — transfer sagas, squad updates and Ligue 1 and Champions League coverage.',
  },
  {
    slug: 'marseille',
    name: 'Marseille',
    shortName: 'Marseille',
    abbr: 'OM',
    espnTeamId: '168',
    sportPath: 'soccer',
    leagueSlug: 'fra.1',
    leagueLabel: 'Ligue 1',
    color: '#2faee0',
    crest: crest('168'),
    keywords: ['marseille', 'olympique marseille'],
    blurb:
      'Marseille coverage — transfers, team news and Ligue 1 match reaction from the Vélodrome.',
  },
  {
    slug: 'monaco',
    name: 'Monaco',
    shortName: 'Monaco',
    abbr: 'MON',
    espnTeamId: '166',
    sportPath: 'soccer',
    leagueSlug: 'fra.1',
    leagueLabel: 'Ligue 1',
    color: '#e51b22',
    crest: crest('166'),
    keywords: ['monaco', 'as monaco'],
    blurb:
      'Monaco news — recruitment stories, team updates and Ligue 1 match coverage.',
  },
];

/**
 * NFL clubs (roadmap 5.x): the thirty-two team pages the NFL board had nowhere
 * to send readers.
 *
 * This is the block that was missing when `/nfl-scores` was rebuilt. The page
 * carried six exits and every one of them led back into the score board, the
 * broadcast listing or the news desk — there was nothing to link *to* at club
 * level, because every one of the thirty club hubs in the registry above is a
 * football club in the association sense. The result was a league page with no
 * internal links into a league web, which is exactly how a page with strong
 * impressions and no clicks looks from the inside.
 *
 * Launching as indexable, unlike the NBA list above, because the reason for
 * these pages is that link: a `noindex` target collects crawl budget and gives
 * nothing back. Each page carries club-specific material the build injects
 * from ESPN (recent results, next fixtures, that club's headlines) and, when
 * the feed is unreachable, a blurb that is still only true of this club.
 *
 * ESPN team ids are the numeric ids from ESPN's public NFL teams endpoint,
 * cross-checked against two independent published copies of the same list; the
 * crest pattern is the abbreviation-keyed one ESPN serves for the NFL (the
 * soccer hubs use numeric ids instead).
 */
export const NFL_CLUB_HUBS: TeamHub[] = [
  {
    slug: 'arizona-cardinals',
    name: 'Arizona Cardinals',
    shortName: 'Cardinals',
    abbr: 'ARI',
    espnTeamId: '22',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#a40227',
    crest: nflCrest('ari'),
    keywords: nflKeywords('Arizona Cardinals', 'Cardinals'),
    blurb:
      "Arizona Cardinals coverage — the latest headlines from the desert, the club's recent results and its next fixtures in one place.",
  },
  {
    slug: 'atlanta-falcons',
    name: 'Atlanta Falcons',
    shortName: 'Falcons',
    abbr: 'ATL',
    espnTeamId: '1',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#a71930',
    crest: nflCrest('atl'),
    keywords: nflKeywords('Atlanta Falcons', 'Falcons'),
    blurb:
      "Atlanta Falcons news — roster moves, team updates and every result from the NFC South season, gathered from ESPN's feed.",
  },
  {
    slug: 'baltimore-ravens',
    name: 'Baltimore Ravens',
    shortName: 'Ravens',
    abbr: 'BAL',
    espnTeamId: '33',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#29126f',
    crest: nflCrest('bal'),
    keywords: nflKeywords('Baltimore Ravens', 'Ravens'),
    blurb:
      "Baltimore Ravens headlines — defensive news, injury updates and the scoreline from every game on the schedule.",
  },
  {
    slug: 'buffalo-bills',
    name: 'Buffalo Bills',
    shortName: 'Bills',
    abbr: 'BUF',
    espnTeamId: '2',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#00338d',
    crest: nflCrest('buf'),
    keywords: nflKeywords('Buffalo Bills', 'Bills'),
    blurb:
      "Buffalo Bills coverage — the latest from Orchard Park, the club's completed games and what is next on the schedule.",
  },
  {
    slug: 'carolina-panthers',
    name: 'Carolina Panthers',
    shortName: 'Panthers',
    abbr: 'CAR',
    espnTeamId: '29',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#0085ca',
    crest: nflCrest('car'),
    keywords: nflKeywords('Carolina Panthers', 'Panthers'),
    blurb:
      "Carolina Panthers news — quarterback talk, roster changes and results from every week of the NFC South campaign.",
  },
  {
    slug: 'chicago-bears',
    name: 'Chicago Bears',
    shortName: 'Bears',
    abbr: 'CHI',
    espnTeamId: '3',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#0b1c3a',
    crest: nflCrest('chi'),
    keywords: nflKeywords('Chicago Bears', 'Bears'),
    blurb:
      "Chicago Bears headlines — draft and roster stories, injury news and the results behind each week of the season.",
  },
  {
    slug: 'cincinnati-bengals',
    name: 'Cincinnati Bengals',
    shortName: 'Bengals',
    abbr: 'CIN',
    espnTeamId: '4',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#fb4f14',
    crest: nflCrest('cin'),
    keywords: nflKeywords('Cincinnati Bengals', 'Bengals'),
    blurb:
      "Cincinnati Bengals coverage — offence news, injury reports and every scoreline from the AFC North race.",
  },
  {
    slug: 'cleveland-browns',
    name: 'Cleveland Browns',
    shortName: 'Browns',
    abbr: 'CLE',
    espnTeamId: '5',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#472a08',
    crest: nflCrest('cle'),
    keywords: nflKeywords('Cleveland Browns', 'Browns'),
    blurb:
      "Cleveland Browns news — quarterback decisions, defensive updates and the club's results and fixtures in one place.",
  },
  {
    slug: 'dallas-cowboys',
    name: 'Dallas Cowboys',
    shortName: 'Cowboys',
    abbr: 'DAL',
    espnTeamId: '6',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#002a5c',
    crest: nflCrest('dal'),
    keywords: nflKeywords('Dallas Cowboys', 'Cowboys'),
    blurb:
      "Dallas Cowboys headlines — the stories that follow America's Team every week, with results and the next kick-off times.",
  },
  {
    slug: 'denver-broncos',
    name: 'Denver Broncos',
    shortName: 'Broncos',
    abbr: 'DEN',
    espnTeamId: '7',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#0a2343',
    crest: nflCrest('den'),
    keywords: nflKeywords('Denver Broncos', 'Broncos'),
    blurb:
      "Denver Broncos coverage — altitude, offence and defence news, plus the club's recent results and upcoming fixtures.",
  },
  {
    slug: 'detroit-lions',
    name: 'Detroit Lions',
    shortName: 'Lions',
    abbr: 'DET',
    espnTeamId: '8',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#0076b6',
    crest: nflCrest('det'),
    keywords: nflKeywords('Detroit Lions', 'Lions'),
    blurb:
      "Detroit Lions news — the latest from Ford Field, the club's completed games and the fixtures still ahead this season.",
  },
  {
    slug: 'green-bay-packers',
    name: 'Green Bay Packers',
    shortName: 'Packers',
    abbr: 'GB',
    espnTeamId: '9',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#204e32',
    crest: nflCrest('gb'),
    keywords: nflKeywords('Green Bay Packers', 'Packers'),
    blurb:
      "Green Bay Packers headlines — team updates, injury news and every result from the season at Lambeau Field.",
  },
  {
    slug: 'houston-texans',
    name: 'Houston Texans',
    shortName: 'Texans',
    abbr: 'HOU',
    espnTeamId: '34',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#00143f',
    crest: nflCrest('hou'),
    keywords: nflKeywords('Houston Texans', 'Texans'),
    blurb:
      "Houston Texans coverage — roster news, injury updates and the scoreline from each game on the AFC South schedule.",
  },
  {
    slug: 'indianapolis-colts',
    name: 'Indianapolis Colts',
    shortName: 'Colts',
    abbr: 'IND',
    espnTeamId: '11',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#003b75',
    crest: nflCrest('ind'),
    keywords: nflKeywords('Indianapolis Colts', 'Colts'),
    blurb:
      "Indianapolis Colts news — quarterback and roster stories, plus the club's recent results and next fixtures.",
  },
  {
    slug: 'jacksonville-jaguars',
    name: 'Jacksonville Jaguars',
    shortName: 'Jaguars',
    abbr: 'JAX',
    espnTeamId: '30',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#007487',
    crest: nflCrest('jax'),
    keywords: nflKeywords('Jacksonville Jaguars', 'Jaguars'),
    blurb:
      "Jacksonville Jaguars headlines — team news, injury reports and results from every week of the AFC South season.",
  },
  {
    slug: 'kansas-city-chiefs',
    name: 'Kansas City Chiefs',
    shortName: 'Chiefs',
    abbr: 'KC',
    espnTeamId: '12',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#e31837',
    crest: nflCrest('kc'),
    keywords: nflKeywords('Kansas City Chiefs', 'Chiefs'),
    blurb:
      "Kansas City Chiefs coverage — the latest from Arrowhead, every result of the season and the fixtures still to come.",
  },
  {
    slug: 'las-vegas-raiders',
    name: 'Las Vegas Raiders',
    shortName: 'Raiders',
    abbr: 'LV',
    espnTeamId: '13',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#1a1a1a',
    crest: nflCrest('lv'),
    keywords: nflKeywords('Las Vegas Raiders', 'Raiders'),
    blurb:
      "Las Vegas Raiders news — roster moves, coaching stories and the results behind each week of the AFC West campaign.",
  },
  {
    slug: 'los-angeles-chargers',
    name: 'Los Angeles Chargers',
    shortName: 'Chargers',
    abbr: 'LAC',
    espnTeamId: '24',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#0080c6',
    crest: nflCrest('lac'),
    keywords: nflKeywords('Los Angeles Chargers', 'Chargers'),
    blurb:
      "Los Angeles Chargers headlines — offence and defence updates, plus recent results and the fixtures still ahead.",
  },
  {
    slug: 'los-angeles-rams',
    name: 'Los Angeles Rams',
    shortName: 'Rams',
    abbr: 'LAR',
    espnTeamId: '14',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#003594',
    crest: nflCrest('lar'),
    keywords: nflKeywords('Los Angeles Rams', 'Rams'),
    blurb:
      "Los Angeles Rams coverage — team news, injury reports and every scoreline from the NFC West season.",
  },
  {
    slug: 'miami-dolphins',
    name: 'Miami Dolphins',
    shortName: 'Dolphins',
    abbr: 'MIA',
    espnTeamId: '15',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#008e97',
    crest: nflCrest('mia'),
    keywords: nflKeywords('Miami Dolphins', 'Dolphins'),
    blurb:
      "Miami Dolphins news — the latest from Hard Rock Stadium, the club's recent results and its next kick-off times.",
  },
  {
    slug: 'minnesota-vikings',
    name: 'Minnesota Vikings',
    shortName: 'Vikings',
    abbr: 'MIN',
    espnTeamId: '16',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#4f2683',
    crest: nflCrest('min'),
    keywords: nflKeywords('Minnesota Vikings', 'Vikings'),
    blurb:
      "Minnesota Vikings headlines — quarterback news, roster updates and results from every week of the NFC North race.",
  },
  {
    slug: 'new-england-patriots',
    name: 'New England Patriots',
    shortName: 'Patriots',
    abbr: 'NE',
    espnTeamId: '17',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#002a5c',
    crest: nflCrest('ne'),
    keywords: nflKeywords('New England Patriots', 'Patriots'),
    blurb:
      "New England Patriots coverage — roster and coaching news, plus the club's results and the fixtures ahead.",
  },
  {
    slug: 'new-orleans-saints',
    name: 'New Orleans Saints',
    shortName: 'Saints',
    abbr: 'NO',
    espnTeamId: '18',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#d3bc8d',
    crest: nflCrest('no'),
    keywords: nflKeywords('New Orleans Saints', 'Saints'),
    blurb:
      "New Orleans Saints news — team updates, injury reports and the scoreline from every game on the schedule.",
  },
  {
    slug: 'new-york-giants',
    name: 'New York Giants',
    shortName: 'Giants',
    abbr: 'NYG',
    espnTeamId: '19',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#003c7f',
    crest: nflCrest('nyg'),
    keywords: nflKeywords('New York Giants', 'Giants'),
    blurb:
      "New York Giants headlines — the latest from MetLife, the club's completed games and what is next on the schedule.",
  },
  {
    slug: 'new-york-jets',
    name: 'New York Jets',
    shortName: 'Jets',
    abbr: 'NYJ',
    espnTeamId: '20',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#115740',
    crest: nflCrest('nyj'),
    keywords: nflKeywords('New York Jets', 'Jets'),
    blurb:
      "New York Jets coverage — quarterback decisions, roster news and results from every week of the AFC East season.",
  },
  {
    slug: 'philadelphia-eagles',
    name: 'Philadelphia Eagles',
    shortName: 'Eagles',
    abbr: 'PHI',
    espnTeamId: '21',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#06424d',
    crest: nflCrest('phi'),
    keywords: nflKeywords('Philadelphia Eagles', 'Eagles'),
    blurb:
      "Philadelphia Eagles news — the latest from Lincoln Financial Field, recent results and the fixtures still to come.",
  },
  {
    slug: 'pittsburgh-steelers',
    name: 'Pittsburgh Steelers',
    shortName: 'Steelers',
    abbr: 'PIT',
    espnTeamId: '23',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#101010',
    crest: nflCrest('pit'),
    keywords: nflKeywords('Pittsburgh Steelers', 'Steelers'),
    blurb:
      "Pittsburgh Steelers headlines — the stories out of the AFC North, every result of the season and the next fixtures.",
  },
  {
    slug: 'san-francisco-49ers',
    name: 'San Francisco 49ers',
    shortName: '49ers',
    abbr: 'SF',
    espnTeamId: '25',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#aa0000',
    crest: nflCrest('sf'),
    keywords: nflKeywords('San Francisco 49ers', '49ers'),
    blurb:
      "San Francisco 49ers coverage — injury updates, roster news and the scoreline from every week of the NFC West race.",
  },
  {
    slug: 'seattle-seahawks',
    name: 'Seattle Seahawks',
    shortName: 'Seahawks',
    abbr: 'SEA',
    espnTeamId: '26',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#002a5c',
    crest: nflCrest('sea'),
    keywords: nflKeywords('Seattle Seahawks', 'Seahawks'),
    blurb:
      "Seattle Seahawks news — team updates, injury reports and results from every week of the NFC West campaign.",
  },
  {
    slug: 'tampa-bay-buccaneers',
    name: 'Tampa Bay Buccaneers',
    shortName: 'Buccaneers',
    abbr: 'TB',
    espnTeamId: '27',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#bd1c36',
    crest: nflCrest('tb'),
    keywords: nflKeywords('Tampa Bay Buccaneers', 'Buccaneers'),
    blurb:
      "Tampa Bay Buccaneers headlines — roster and injury news, plus the club's recent results and upcoming fixtures.",
  },
  {
    slug: 'tennessee-titans',
    name: 'Tennessee Titans',
    shortName: 'Titans',
    abbr: 'TEN',
    espnTeamId: '10',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#4495d2',
    crest: nflCrest('ten'),
    keywords: nflKeywords('Tennessee Titans', 'Titans'),
    blurb:
      "Tennessee Titans coverage — quarterback and roster stories, the club's results and the fixtures still ahead.",
  },
  {
    slug: 'washington-commanders',
    name: 'Washington Commanders',
    shortName: 'Commanders',
    abbr: 'WSH',
    espnTeamId: '28',
    sportPath: 'football',
    leagueSlug: 'nfl',
    leagueLabel: 'NFL',
    color: '#5a1414',
    crest: nflCrest('wsh'),
    keywords: nflKeywords('Washington Commanders', 'Commanders'),
    blurb:
      "Washington Commanders news — the latest from the NFC East, every result of the season and the next kick-off times.",
  },
];

/** Every club with a news page: launch strips, NBA hubs, extended coverage and the NFL. */
export const ALL_CLUB_HUBS: TeamHub[] = [
  ...TOP_CLUB_HUBS,
  ...NBA_CLUB_HUBS,
  ...MORE_CLUB_HUBS,
  ...NFL_CLUB_HUBS,
];

export function teamNewsPath(slug: string): string {
  return `/team/${slug}`;
}

/** Look up a hub by URL slug (case-insensitive); null when unknown. */
export function resolveTeamHub(slug: string | undefined): TeamHub | null {
  if (!slug) return null;
  const key = slug.toLowerCase();
  return ALL_CLUB_HUBS.find((t) => t.slug === key) ?? null;
}
