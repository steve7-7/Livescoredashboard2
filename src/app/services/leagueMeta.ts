// Static league → country metadata for competition headers.
//
// The live feed carries team crests and usually a league logo, but no country —
// so the flag next to each competition name comes from this table instead of
// another network round-trip. Flags are served by flagcdn.com (ISO 3166 codes,
// plus `gb-eng`/`gb-sct` for the Home Nations and `eu` for UEFA competitions).
// Continental/international competitions (Copa Libertadores, ATP, …) have a
// country label but no flag.
//
// Rules are ordered: specific competitions before their generic substrings
// ("Austrian Bundesliga" must beat "Bundesliga", "Saudi Pro League" must beat
// anything matching "Pro League", etc.).

export interface LeagueMeta {
  /** Display label, e.g. "England" or "USA & Canada". Null when unknown. */
  country: string | null;
  /** flagcdn codes, e.g. ["gb-eng"]. Empty when there is no flag. */
  flagCodes: string[];
}

interface LeagueRule {
  match: RegExp;
  country: string | null;
  codes: string[];
}

const LEAGUE_RULES: LeagueRule[] = [
  // Continental / international first (they share words with domestic leagues).
  { match: /champions league|\bucl\b/i, country: 'Europe', codes: ['eu'] },
  { match: /europa league|\buel\b/i, country: 'Europe', codes: ['eu'] },
  { match: /conference league/i, country: 'Europe', codes: ['eu'] },
  { match: /libertadores|sudamericana/i, country: 'South America', codes: [] },
  { match: /world cup/i, country: 'International', codes: [] },

  // England (before anything matching "premier"/"league").
  { match: /premier league|\bepl\b/i, country: 'England', codes: ['gb-eng'] },
  { match: /championship/i, country: 'England', codes: ['gb-eng'] },
  { match: /league one|league two/i, country: 'England', codes: ['gb-eng'] },
  { match: /women's super league|\bwsl\b/i, country: 'England', codes: ['gb-eng'] },

  // Rest of Europe — specific countries before generic substrings.
  { match: /austrian/i, country: 'Austria', codes: ['at'] },
  { match: /laliga|la liga|primera divisi|segunda/i, country: 'Spain', codes: ['es'] },
  { match: /bundesliga/i, country: 'Germany', codes: ['de'] },
  { match: /serie a|serie b/i, country: 'Italy', codes: ['it'] },
  { match: /ligue 1|ligue 2/i, country: 'France', codes: ['fr'] },
  { match: /eredivisie/i, country: 'Netherlands', codes: ['nl'] },
  { match: /primeira liga|liga portugal/i, country: 'Portugal', codes: ['pt'] },
  { match: /scottish|premiership/i, country: 'Scotland', codes: ['gb-sct'] },
  { match: /jupiler|belgian/i, country: 'Belgium', codes: ['be'] },
  { match: /süper lig|super lig|turkish/i, country: 'Türkiye', codes: ['tr'] },
  { match: /danish|superliga/i, country: 'Denmark', codes: ['dk'] },
  { match: /greek/i, country: 'Greece', codes: ['gr'] },
  { match: /eliteserien|norwegian/i, country: 'Norway', codes: ['no'] },

  // Americas.
  { match: /major league soccer|\bmls\b/i, country: 'USA', codes: ['us'] },
  { match: /liga mx/i, country: 'Mexico', codes: ['mx'] },
  { match: /brasileir|campeonato brasileiro/i, country: 'Brazil', codes: ['br'] },
  { match: /argentine|liga profesional/i, country: 'Argentina', codes: ['ar'] },
  { match: /colombian|liga betplay/i, country: 'Colombia', codes: ['co'] },
  { match: /chilean/i, country: 'Chile', codes: ['cl'] },
  { match: /ecuador|ligapro/i, country: 'Ecuador', codes: ['ec'] },
  { match: /uruguay|\bauf\b/i, country: 'Uruguay', codes: ['uy'] },
  { match: /peruvian/i, country: 'Peru', codes: ['pe'] },
  { match: /paraguayan/i, country: 'Paraguay', codes: ['py'] },
  { match: /venezuelan|futve/i, country: 'Venezuela', codes: ['ve'] },

  // Asia / Africa / Middle East / Oceania.
  { match: /j1 league|japanese/i, country: 'Japan', codes: ['jp'] },
  { match: /a-league/i, country: 'Australia', codes: ['au'] },
  { match: /south african/i, country: 'South Africa', codes: ['za'] },
  { match: /saudi/i, country: 'Saudi Arabia', codes: ['sa'] },
  { match: /chinese/i, country: 'China', codes: ['cn'] },

  // North American leagues.
  { match: /\bwnba\b/i, country: 'USA', codes: ['us'] },
  { match: /\bnba\b|college basketball/i, country: 'USA', codes: ['us'] },
  { match: /\bnfl\b|college football/i, country: 'USA', codes: ['us'] },
  { match: /\bnhl\b/i, country: 'USA & Canada', codes: ['us', 'ca'] },
  { match: /\bmlb\b/i, country: 'USA', codes: ['us'] },

  // Tennis tours carry no country.
  { match: /\batp\b|\bwta\b|indian wells|tennis/i, country: 'International', codes: [] },
];

const UNKNOWN: LeagueMeta = { country: null, flagCodes: [] };

export function getLeagueMeta(league: string): LeagueMeta {
  for (const rule of LEAGUE_RULES) {
    if (rule.match.test(league || '')) {
      return { country: rule.country, flagCodes: [...rule.codes] };
    }
  }
  return UNKNOWN;
}

/** flagcdn URL for a code returned by `getLeagueMeta`. Widths: 20/40/80/160. */
export function flagUrl(code: string, width: 20 | 40 | 80 | 160 = 40): string {
  return `https://flagcdn.com/w${width}/${code}.png`;
}
