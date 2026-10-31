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

import { WORLD_COUNTRIES } from '@/app/data/worldCountries';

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
  // AFC/CAF/CONCACAF "Champions" variants must beat the generic UEFA
  // "champions league" rule below, or they'd all badge as Europe.
  { match: /afc champions/i, country: 'Asia', codes: [] },
  { match: /caf champions|caf confederation/i, country: 'Africa', codes: [] },
  { match: /concacaf/i, country: 'North & Central America', codes: [] },
  { match: /champions league|\bucl\b/i, country: 'Europe', codes: ['eu'] },
  { match: /europa league|\buel\b/i, country: 'Europe', codes: ['eu'] },
  { match: /conference league/i, country: 'Europe', codes: ['eu'] },
  { match: /concacaf nations league/i, country: 'North & Central America', codes: [] },
  { match: /nations league|uefa super cup|euro(pean championship)?( qualif)?/i, country: 'Europe', codes: ['eu'] },
  { match: /libertadores|sudamericana|copa américa|copa america/i, country: 'South America', codes: [] },
  { match: /africa(n)? cup of nations|\bafcon\b/i, country: 'Africa', codes: [] },
  { match: /asian cup/i, country: 'Asia', codes: [] },
  { match: /leagues cup/i, country: 'North & Central America', codes: [] },
  { match: /gold cup/i, country: 'North & Central America', codes: [] },
  { match: /friendly|friendlies|club world cup/i, country: 'International', codes: [] },
  { match: /world cup/i, country: 'International', codes: [] },

  // National cups — before their parent leagues. Scottish cups before the
  // English "league cup" they share words with; Supercopa MX before Spain's
  // Supercopa.
  { match: /scottish cup|scottish league cup|\bcis cup\b/i, country: 'Scotland', codes: ['gb-sct'] },
  { match: /supercopa (mex|mx)/i, country: 'Mexico', codes: ['mx'] },
  { match: /fa cup|community shield|carabao|efl cup|league cup/i, country: 'England', codes: ['gb-eng'] },
  { match: /copa del rey|supercopa de espa|supercopa espa/i, country: 'Spain', codes: ['es'] },
  { match: /dfb[ -]?pokal|german super(supercup| cup)/i, country: 'Germany', codes: ['de'] },
  { match: /coppa italia|supercoppa/i, country: 'Italy', codes: ['it'] },
  { match: /coupe de france|trophée des champions|trophee des champions/i, country: 'France', codes: ['fr'] },
  { match: /taça de portugal|taca de portugal/i, country: 'Portugal', codes: ['pt'] },
  { match: /knvb (beker|cup)|dutch cup/i, country: 'Netherlands', codes: ['nl'] },
  { match: /copa do brasil/i, country: 'Brazil', codes: ['br'] },
  { match: /copa argentina/i, country: 'Argentina', codes: ['ar'] },
  { match: /open cup/i, country: 'USA', codes: ['us'] },
  { match: /king'?s cup/i, country: 'Saudi Arabia', codes: ['sa'] },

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

  { match: /swedish|allsvenskan/i, country: 'Sweden', codes: ['se'] },
  { match: /cypriot/i, country: 'Cyprus', codes: ['cy'] },
  { match: /russian/i, country: 'Russia', codes: ['ru'] },
  { match: /league of ireland|irish premier/i, country: 'Ireland', codes: ['ie'] },
  { match: /eerste divisie/i, country: 'Netherlands', codes: ['nl'] },

  // Americas.
  { match: /major league soccer|\bmls\b|\busl\b|nwsl/i, country: 'USA', codes: ['us'] },
  { match: /liga de expansión|liga de expansion/i, country: 'Mexico', codes: ['mx'] },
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
  { match: /indian super/i, country: 'India', codes: ['in'] },
  { match: /thai/i, country: 'Thailand', codes: ['th'] },
  { match: /malaysian/i, country: 'Malaysia', codes: ['my'] },
  { match: /singapore/i, country: 'Singapore', codes: ['sg'] },
  { match: /bolivian/i, country: 'Bolivia', codes: ['bo'] },
  { match: /indonesian/i, country: 'Indonesia', codes: ['id'] },

  // North American leagues. The live feed stamps rows with ESPN's full
  // league name ("National Football League" — scoreboard leagues[0].name)
  // while seeds and labels use the abbreviations — accept both.
  { match: /\bwnba\b/i, country: 'USA', codes: ['us'] },
  { match: /\bnba\b|national basketball association|college basketball/i, country: 'USA', codes: ['us'] },
  { match: /\bnfl\b|national football league|college football/i, country: 'USA', codes: ['us'] },
  { match: /\bnhl\b|national hockey league/i, country: 'USA & Canada', codes: ['us', 'ca'] },
  { match: /\bmlb\b|major league baseball/i, country: 'USA', codes: ['us'] },

  // Tennis tours carry no country.
  { match: /\batp\b|\bwta\b|indian wells|tennis/i, country: 'International', codes: [] },
];

const UNKNOWN: LeagueMeta = { country: null, flagCodes: [] };

/**
 * Country label → flagcdn code.
 *
 * The prediction feeds publish a *country* on each settled row ("England",
 * "Spain", "International") as well as a league, so a row can badge its own
 * country without a network call. Names come from `Intl.DisplayNames`, which
 * modernizes a few spellings the feeds still use in their older form, and it
 * has no entry at all for the Home Nations — hence the explicit aliases.
 */
const COUNTRY_NAME_CODES: Record<string, string> = {
  ...Object.fromEntries(WORLD_COUNTRIES.map((country) => [country.name.toLowerCase(), country.flagCode])),
  // `Intl.DisplayNames` lists the United Kingdom as one region; football rows
  // carry the four Home Nations individually.
  england: 'gb-eng',
  scotland: 'gb-sct',
  wales: 'gb-wls',
  'northern ireland': 'gb-nir',
  uk: 'gb',
  'great britain': 'gb',
  // CLDR spellings that differ from what providers publish.
  'czech republic': 'cz',
  turkey: 'tr',
  'ivory coast': 'ci',
  'cape verde': 'cv',
  'south korea': 'kr',
  'north korea': 'kp',
  usa: 'us',
  uae: 'ae',
  russia: 'ru',
  moldova: 'md',
  'vatican city': 'va',
  'swaziland': 'sz',
  'burma': 'mm',
  'east timor': 'tl',
  'brunei': 'bn',
  'laos': 'la',
  'vietnam': 'vn',
  'syria': 'sy',
};

/**
 * flagcdn URL for a country label, or undefined when the label is not a
 * country ("International", "Europe", "World"). Widths: 20/40/80/160.
 */
export function flagForCountry(country: string, width: 20 | 40 | 80 | 160 = 20): string | undefined {
  const key = (country || '').trim().toLowerCase();
  if (!key) return undefined;
  const code = COUNTRY_NAME_CODES[key];
  return code ? flagUrl(code, width) : undefined;
}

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

/**
 * flagcdn URL → emoji for the competitions the app badges.
 *
 * Some surfaces render a competition's flag as text — one of the ported
 * prediction cards paints it into a canvas — so they cannot use `flagUrl`'s
 * PNG. This map is the emoji equivalent of the same codes.
 */
const FLAG_EMOJI_BY_URL: Record<string, string> = {
  'https://flagcdn.com/w20/gb-eng.png': '🏴󠁧󠁢󠁥󠁮󠁧󠁿',
  'https://flagcdn.com/w20/gb-sct.png': '🏴󠁧󠁢󠁳󠁣󠁴󠁿',
  'https://flagcdn.com/w20/eu.png': '🇪🇺',
  'https://flagcdn.com/w20/es.png': '🇪🇸',
  'https://flagcdn.com/w20/it.png': '🇮🇹',
  'https://flagcdn.com/w20/de.png': '🇩🇪',
  'https://flagcdn.com/w20/fr.png': '🇫🇷',
  'https://flagcdn.com/w20/nl.png': '🇳🇱',
  'https://flagcdn.com/w20/pt.png': '🇵🇹',
  'https://flagcdn.com/w20/be.png': '🇧🇪',
  'https://flagcdn.com/w20/tr.png': '🇹🇷',
  'https://flagcdn.com/w20/at.png': '🇦🇹',
  'https://flagcdn.com/w20/us.png': '🇺🇸',
  'https://flagcdn.com/w20/mx.png': '🇲🇽',
  'https://flagcdn.com/w20/br.png': '🇧🇷',
  'https://flagcdn.com/w20/ar.png': '🇦🇷',
  'https://flagcdn.com/w20/za.png': '🇿🇦',
  'https://flagcdn.com/w20/sa.png': '🇸🇦',
  'https://flagcdn.com/w20/jp.png': '🇯🇵',
  'https://flagcdn.com/w20/au.png': '🇦🇺',
  'https://flagcdn.com/w20/co.png': '🇨🇴',
  'https://flagcdn.com/w20/cl.png': '🇨🇱',
  'https://flagcdn.com/w20/pe.png': '🇵🇪',
  'https://flagcdn.com/w20/uy.png': '🇺🇾',
  'https://flagcdn.com/w20/py.png': '🇵🇾',
  'https://flagcdn.com/w20/ve.png': '🇻🇪',
  'https://flagcdn.com/w20/ec.png': '🇪🇨',
  'https://flagcdn.com/w20/ua.png': '🇺🇦',
  'https://flagcdn.com/w20/ru.png': '🇷🇺',
  'https://flagcdn.com/w20/id.png': '🇮🇩',
  'https://flagcdn.com/w20/uz.png': '🇺🇿',
};

/**
 * Competition → emoji for surfaces that render a flag as text.
 *
 * Unknown competitions get `⚽` rather than an empty string: the card slot is
 * always drawn, so a blank would read as a missing badge instead of "no flag".
 */
export function leagueFlagEmoji(league: string): string {
  const url = flagUrl(getLeagueMeta(league).flagCodes[0] ?? '', 20);
  return (url && FLAG_EMOJI_BY_URL[url]) || '⚽';
}
