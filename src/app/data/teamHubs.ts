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
    leagueLabel: 'NBA',
    color: '#552583',
    crest: 'https://a.espncdn.com/i/teamlogos/nba/500/lal.png',
    keywords: ['lakers', 'los angeles lakers', 'la lakers'],
    blurb:
      'Every Lakers story tracked on ScoreHub — roster moves, team news, game reaction and NBA coverage in one place.',
    indexable: false,
  },
];

/** Every club with a news page: the Premier League strips plus the NBA hubs. */
export const ALL_CLUB_HUBS: TeamHub[] = [...TOP_CLUB_HUBS, ...NBA_CLUB_HUBS];

export function teamNewsPath(slug: string): string {
  return `/team/${slug}`;
}

/** Look up a hub by URL slug (case-insensitive); null when unknown. */
export function resolveTeamHub(slug: string | undefined): TeamHub | null {
  if (!slug) return null;
  const key = slug.toLowerCase();
  return ALL_CLUB_HUBS.find((t) => t.slug === key) ?? null;
}
