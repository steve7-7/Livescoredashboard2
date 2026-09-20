// ESPN league metadata: country flag, league crest, and current season year.
//
// The core-API league object is the only ESPN surface that carries a league's
// country flag (`country.flag.href`) and crest (`logos[0].href`), plus the
// current `season.year` the leaders endpoint requires. Everything is cached
// for the session — none of it changes mid-season. Never throws: leagues the
// mapping doesn't know (or fetches that fail) resolve to null and the UI
// falls back to text-only league labels.

export interface EspnLeagueRef {
  sportPath: string;
  slug: string;
  label: string;
}

interface SlugRule {
  match: RegExp;
  ref: EspnLeagueRef;
}

// Ordered: specific competitions before their generic substrings
// ("Austrian Bundesliga" must beat "Bundesliga", cups before leagues that
// share words, etc.). Competition strings arrive as
// "<competition_name> · <competition_cluster>".
const SLUG_RULES: SlugRule[] = [
  { match: /champions league|\bucl\b/i, ref: { sportPath: 'soccer', slug: 'uefa.champions', label: 'Champions League' } },
  { match: /europa league|\buel\b/i, ref: { sportPath: 'soccer', slug: 'uefa.europa', label: 'Europa League' } },
  { match: /austrian bundesliga/i, ref: { sportPath: 'soccer', slug: 'aus.1', label: 'Austrian Bundesliga' } },
  { match: /premier league|\bepl\b/i, ref: { sportPath: 'soccer', slug: 'eng.1', label: 'Premier League' } },
  { match: /championship/i, ref: { sportPath: 'soccer', slug: 'eng.2', label: 'Championship' } },
  { match: /laliga|la liga|primera divisi/i, ref: { sportPath: 'soccer', slug: 'esp.1', label: 'La Liga' } },
  { match: /bundesliga/i, ref: { sportPath: 'soccer', slug: 'ger.1', label: 'Bundesliga' } },
  { match: /serie a/i, ref: { sportPath: 'soccer', slug: 'ita.1', label: 'Serie A' } },
  { match: /ligue 1/i, ref: { sportPath: 'soccer', slug: 'fra.1', label: 'Ligue 1' } },
  { match: /eredivisie/i, ref: { sportPath: 'soccer', slug: 'ned.1', label: 'Eredivisie' } },
  { match: /primeira liga|liga portugal/i, ref: { sportPath: 'soccer', slug: 'por.1', label: 'Primeira Liga' } },
  { match: /premiership|scottish/i, ref: { sportPath: 'soccer', slug: 'sco.1', label: 'Scottish Premiership' } },
  { match: /jupiler|belgian/i, ref: { sportPath: 'soccer', slug: 'bel.1', label: 'Belgian Pro League' } },
  { match: /süper lig|super lig|turkish/i, ref: { sportPath: 'soccer', slug: 'tur.1', label: 'Süper Lig' } },
  { match: /major league soccer|\bmls\b/i, ref: { sportPath: 'soccer', slug: 'usa.1', label: 'MLS' } },
  { match: /liga mx/i, ref: { sportPath: 'soccer', slug: 'mex.1', label: 'Liga MX' } },
  { match: /brasileir|campeonato brasileiro/i, ref: { sportPath: 'soccer', slug: 'bra.1', label: 'Brasileirão' } },
  { match: /world cup/i, ref: { sportPath: 'soccer', slug: 'fifa.world', label: 'World Cup' } },
  { match: /\bnba\b/i, ref: { sportPath: 'basketball', slug: 'nba', label: 'NBA' } },
  { match: /\bnfl\b/i, ref: { sportPath: 'football', slug: 'nfl', label: 'NFL' } },
  { match: /\bnhl\b/i, ref: { sportPath: 'hockey', slug: 'nhl', label: 'NHL' } },
  { match: /\bmlb\b/i, ref: { sportPath: 'baseball', slug: 'mlb', label: 'MLB' } },
];

export function guessLeagueRef(competition: string): EspnLeagueRef | null {
  for (const { match, ref } of SLUG_RULES) {
    if (match.test(competition || '')) return ref;
  }
  return null;
}

export interface EspnLeagueMeta {
  name: string;
  seasonYear: number;
  flagUrl?: string;
  leagueLogoUrl?: string;
}

function toHttps(url: string): string {
  return url.replace(/^http:\/\//i, 'https://');
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

const metaCache = new Map<string, Promise<EspnLeagueMeta | null>>();

export function clearLeagueMetaCache(): void {
  metaCache.clear();
}

export function fetchLeagueMeta(ref: EspnLeagueRef): Promise<EspnLeagueMeta | null> {
  const key = `${ref.sportPath}/${ref.slug}`;
  const cached = metaCache.get(key);
  if (cached) return cached;
  const pending = (async (): Promise<EspnLeagueMeta | null> => {
    try {
      const res = await fetch(`https://sports.core.api.espn.com/v2/sports/${key}?lang=en`);
      if (!res.ok) return null;
      const data = (await res.json()) as {
        displayName?: unknown;
        name?: unknown;
        season?: { year?: unknown };
        country?: { flag?: { href?: unknown } };
        logos?: Array<{ href?: unknown }>;
      };
      const seasonYear = data?.season?.year;
      if (typeof seasonYear !== 'number') return null;
      const flag = text(data?.country?.flag?.href);
      const logo = text(data?.logos?.[0]?.href);
      return {
        name: text(data?.displayName) || text(data?.name) || ref.label,
        seasonYear,
        flagUrl: flag ? toHttps(flag) : undefined,
        leagueLogoUrl: logo ? toHttps(logo) : undefined,
      };
    } catch {
      return null;
    }
  })();
  metaCache.set(key, pending);
  return pending;
}

/**
 * Fallback season year when the league object is unreachable: European
 * seasons start in July, so September 2026 is season 2026 (2026/27).
 */
export function fallbackSeasonYear(now = new Date()): number {
  const year = now.getFullYear();
  return now.getMonth() >= 6 ? year : year - 1;
}
