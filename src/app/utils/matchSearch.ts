// Keyword search across match rows.
//
// The search box in the header is global: it writes `?q=` and every board
// narrows to the rows whose *published strings* contain the query. That test
// misses the words visitors actually type, because feeds publish formal names:
//
//   • "nfl" is not a substring of "National Football League" — so searching
//     `nfl` emptied every board and left the page showing its empty-state
//     copy. The competitions were right there, just unsearchable.
//   • "kc" is not a substring of "Kansas City Chiefs", even though the row
//     carries `KC` in `homeAbbr`.
//   • "epl" is not a substring of "English Premier League".
//
// So the haystack is built from what the row *means*, not only what it says:
// the team names, their abbreviations, the competition label and the
// competition's short names, plus the sport bucket. Matching is per token —
// every word in the query must appear somewhere — so "chiefs kansas" and
// "kansas chiefs" both find the same row.
//
// Nothing here invents a competition: an alias only exists for labels the
// feeds are known to publish, and an unknown label simply contributes no
// aliases.

/** The fields a match row exposes to search. */
export interface SearchableMatch {
  homeTeam: string;
  awayTeam: string;
  league: string;
  sport?: string;
  /** Short codes from the feed, e.g. `KC` / `GB`. Optional. */
  homeAbbr?: string;
  awayAbbr?: string;
}

/** Short names for the competitions the feeds publish in long form. */
const LEAGUE_ALIASES: Array<{ match: RegExp; aliases: string[] }> = [
  { match: /\bnba\b|national basketball association/i, aliases: ['nba'] },
  { match: /\bnfl\b|national football league/i, aliases: ['nfl'] },
  { match: /\bncaaf\b|college football/i, aliases: ['ncaaf', 'cfb', 'college football'] },
  { match: /ncaa (men'?s|mens)?\s*basketball|men'?s college basketball/i, aliases: ['ncaam', 'march madness'] },
  { match: /ncaa (women'?s|womens)|women'?s college basketball/i, aliases: ['ncaaw'] },
  { match: /\bnhl\b|national hockey league/i, aliases: ['nhl'] },
  { match: /\bmlb\b|major league baseball/i, aliases: ['mlb'] },
  { match: /\bnbl\b/i, aliases: ['nbl'] },
  { match: /premier league/i, aliases: ['epl', 'bpl'] },
  { match: /champions league/i, aliases: ['ucl'] },
  { match: /europa league/i, aliases: ['uel'] },
  { match: /la liga|primera divisi/i, aliases: ['laliga', 'liga'] },
  { match: /serie a/i, aliases: ['seriea'] },
  { match: /ligue 1/i, aliases: ['ligue1'] },
  { match: /\bmls\b|major league soccer/i, aliases: ['mls'] },
  { match: /formula (1|one)|\bf1\b/i, aliases: ['f1', 'formula 1'] },
  { match: /\bufc\b|mixed martial/i, aliases: ['ufc', 'mma'] },
  { match: /g league|development league/i, aliases: ['gleague', 'g league'] },
];

/** Sport buckets, with the names their competitions are called in the wild. */
const SPORT_ALIASES: Record<string, string[]> = {
  football: ['american football'],
  soccer: ['association football'],
};

/**
 * Short names for a competition label; empty for labels not in the table.
 *
 * The WNBA is claimed first and exclusively: its formal name contains "National
 * Basketball Association", so without this a WNBA row would answer to `nba` and
 * searching `nba` would quietly return women's games.
 */
export function leagueAliases(league: string): string[] {
  const label = (league || '').trim();
  if (!label) return [];
  if (/wnba|women'?s national basketball/i.test(label)) return ['wnba', 'womens nba'];
  return LEAGUE_ALIASES.filter((rule) => rule.match.test(label)).flatMap((rule) => rule.aliases);
}

/**
 * Everything a query is tested against for one row.
 *
 * Lower-cased and space-joined; punctuation is left in place so a query can
 * still carry an apostrophe ("women's") or a dot ("eng.1").
 */
export function buildMatchSearchText(match: SearchableMatch): string {
  const parts = [
    match.homeTeam,
    match.awayTeam,
    match.homeAbbr,
    match.awayAbbr,
    match.league,
    ...leagueAliases(match.league),
    match.sport,
    ...(match.sport ? (SPORT_ALIASES[match.sport] ?? []) : []),
  ];
  return parts
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(' ')
    .toLowerCase();
}

/** Every word of the query, lower-cased. An empty query yields no tokens. */
export function searchTokens(query: string | undefined | null): string[] {
  return (query ?? '')
    .toLowerCase()
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

/**
 * Whether a row matches the query. An empty query matches everything, which
 * is what every caller wants (the filter is skipped, not applied as "nothing").
 *
 * Every token must appear in the haystack — so a two-word query narrows, and a
 * word order that differs from the feed's still finds the row.
 */
export function matchesSearch(match: SearchableMatch, query: string | undefined | null): boolean {
  const tokens = searchTokens(query);
  if (tokens.length === 0) return true;
  const haystack = buildMatchSearchText(match);
  return tokens.every((token) => haystack.includes(token));
}

/** Rows matching the query, in their original order. */
export function filterMatchesBySearch<T extends SearchableMatch>(
  matches: readonly T[],
  query: string | undefined | null,
): T[] {
  const tokens = searchTokens(query);
  if (tokens.length === 0) return [...matches];
  return matches.filter((match) => matchesSearch(match, query));
}
