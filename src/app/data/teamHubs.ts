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

/** Every club with a news page: launch strips, NBA hubs and extended coverage. */
export const ALL_CLUB_HUBS: TeamHub[] = [...TOP_CLUB_HUBS, ...NBA_CLUB_HUBS, ...MORE_CLUB_HUBS];

export function teamNewsPath(slug: string): string {
  return `/team/${slug}`;
}

/** Look up a hub by URL slug (case-insensitive); null when unknown. */
export function resolveTeamHub(slug: string | undefined): TeamHub | null {
  if (!slug) return null;
  const key = slug.toLowerCase();
  return ALL_CLUB_HUBS.find((t) => t.slug === key) ?? null;
}
