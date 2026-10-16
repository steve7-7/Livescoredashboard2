// ESPN scoring leaders with player headshots.
//
// Per league this costs one leaders call, one (cached) teams call, plus one
// athlete call per ranked player to resolve names — the leaders payload
// carries goals but only `$ref`s for athletes. Headshots follow ESPN's CDN
// convention `i/headshots/{sport}/players/full/{id}.png`; the UI falls back
// to initials when a headshot 404s. Cached for 30 minutes — scorer order
// only moves on matchdays.

import { fallbackSeasonYear, fetchLeagueMeta, type EspnLeagueRef } from './espnLeagueMeta';
import { espnApiUrl } from './espnProxy';
import { fetchLeagueTeams } from './espnTeams';

export interface TopScorerRow {
  rank: number;
  name: string;
  athleteId: string;
  headshot: string;
  team: string;
  teamLogo?: string;
  goals: number;
  assists?: number;
  matches?: number;
}

export const SCORER_LEAGUES: EspnLeagueRef[] = [
  { sportPath: 'soccer', slug: 'eng.1', label: 'Premier League' },
  { sportPath: 'soccer', slug: 'esp.1', label: 'La Liga' },
  { sportPath: 'soccer', slug: 'ger.1', label: 'Bundesliga' },
  { sportPath: 'soccer', slug: 'ita.1', label: 'Serie A' },
  { sportPath: 'soccer', slug: 'fra.1', label: 'Ligue 1' },
  { sportPath: 'soccer', slug: 'eng.2', label: 'Championship' },
  { sportPath: 'soccer', slug: 'ned.1', label: 'Eredivisie' },
  { sportPath: 'soccer', slug: 'por.1', label: 'Primeira Liga' },
  { sportPath: 'soccer', slug: 'bel.1', label: 'Belgian Pro League' },
  { sportPath: 'soccer', slug: 'tur.1', label: 'Süper Lig' },
  { sportPath: 'soccer', slug: 'sco.1', label: 'Scottish Premiership' },
  { sportPath: 'soccer', slug: 'bra.1', label: 'Brasileirão' },
  { sportPath: 'soccer', slug: 'arg.1', label: 'Liga Profesional' },
  { sportPath: 'soccer', slug: 'jpn.1', label: 'J.League' },
  { sportPath: 'soccer', slug: 'ksa.1', label: 'Saudi Pro League' },
  { sportPath: 'soccer', slug: 'mex.1', label: 'Liga MX' },
];

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Athlete/team ids hide in core-API `$ref` urls: `.../athletes/253989?lang=en`. */
export function idFromRef(ref: string, kind: 'athletes' | 'teams'): string {
  const m = ref.match(new RegExp(`/${kind}/(\\d+)`));
  return m ? m[1] : '';
}

/** `shortDisplayValue` looks like "M: 4, G: 4: A: 0" — best-effort parse. */
export function parseShortLine(line: string): { matches?: number; assists?: number } {
  const m = line.match(/M:\s*(\d+).*?A:\s*(\d+)/);
  if (!m) return {};
  return { matches: Number(m[1]), assists: Number(m[2]) };
}

interface RawLeader {
  value?: unknown;
  shortDisplayValue?: unknown;
  athlete?: { $ref?: unknown };
  team?: { $ref?: unknown };
}

interface LeadersDoc {
  categories?: Array<{ name?: unknown; leaders?: RawLeader[] }>;
}

async function fetchAthleteName(athleteRef: string): Promise<string> {
  try {
    // `$ref`s arrive as absolute core-API URLs; replay them through the
    // same-origin proxy (host allowlists the athlete path shapes).
    const ref = new URL(athleteRef.replace(/^http:\/\//i, 'https://'));
    const path = ref.pathname.replace(/^\/+/, '');
    const res = await fetch(espnApiUrl(path, { lang: ref.searchParams.get('lang') ?? 'en' }, 'core'));
    if (!res.ok) return '';
    const data = (await res.json()) as { displayName?: unknown; fullName?: unknown };
    return text(data?.displayName) || text(data?.fullName);
  } catch {
    return '';
  }
}

const SCORER_TTL_MS = 30 * 60 * 1000;
const scorerCache = new Map<string, { at: number; rows: TopScorerRow[] }>();
const pendingScorerRequests = new Map<string, Promise<TopScorerRow[]>>();

export function clearScorersCache(): void {
  scorerCache.clear();
  pendingScorerRequests.clear();
}

/** Share the same league request if the dashboard rail and full table mount together. */
export function fetchTopScorers(ref: EspnLeagueRef, limit = 10): Promise<TopScorerRow[]> {
  const cacheKey = `${ref.sportPath}/${ref.slug}`;
  const cached = scorerCache.get(cacheKey);
  if (cached && Date.now() - cached.at < SCORER_TTL_MS) return Promise.resolve(cached.rows.slice(0, limit));

  const pending = pendingScorerRequests.get(cacheKey);
  if (pending) return pending.then((rows) => rows.slice(0, limit));

  const request = fetchTopScorersForLeague(ref, 10);
  pendingScorerRequests.set(cacheKey, request);
  return request.then((rows) => rows.slice(0, limit)).finally(() => {
    if (pendingScorerRequests.get(cacheKey) === request) pendingScorerRequests.delete(cacheKey);
  });
}

async function fetchTopScorersForLeague(ref: EspnLeagueRef, limit: number): Promise<TopScorerRow[]> {
  const cacheKey = `${ref.sportPath}/${ref.slug}`;
  try {
    const meta = await fetchLeagueMeta(ref);
    const year = meta?.seasonYear ?? fallbackSeasonYear();
    const res = await fetch(
      espnApiUrl(
        `v2/sports/${ref.sportPath}/leagues/${ref.slug}/seasons/${year}/types/1/leaders`,
        { lang: 'en' },
        'core',
      ),
    );
    if (!res.ok) return [];
    const doc = (await res.json()) as LeadersDoc;
    const category = doc?.categories?.find((c) => text(c?.name).toLowerCase().includes('goal'));
    const leaders = category?.leaders?.slice(0, limit) ?? [];
    if (leaders.length === 0) return [];

    const [names, teams] = await Promise.all([
      Promise.all(leaders.map((l) => fetchAthleteName(text(l?.athlete?.$ref)))),
      fetchLeagueTeams(ref.sportPath, ref.slug),
    ]);
    const teamById = new Map(teams.map((t) => [t.id, t]));

    const rows: TopScorerRow[] = [];
    leaders.forEach((leader, i) => {
      const athleteId = idFromRef(text(leader?.athlete?.$ref), 'athletes');
      const name = names[i];
      if (!athleteId || !name) return;
      const goals = typeof leader?.value === 'number' ? leader.value : 0;
      const { matches, assists } = parseShortLine(text(leader?.shortDisplayValue));
      const team = teamById.get(idFromRef(text(leader?.team?.$ref), 'teams'));
      rows.push({
        rank: i + 1,
        name,
        athleteId,
        headshot: `https://a.espncdn.com/i/headshots/${ref.sportPath}/players/full/${athleteId}.png`,
        team: team?.shortName || team?.name || '',
        teamLogo: team?.logo,
        goals,
        assists,
        matches,
      });
    });

    rows.sort((a, b) => b.goals - a.goals || (b.assists ?? 0) - (a.assists ?? 0));
    rows.forEach((row, i) => {
      row.rank = i + 1;
    });
    scorerCache.set(cacheKey, { at: Date.now(), rows });
    return rows;
  } catch {
    return [];
  }
}
