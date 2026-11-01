// League stat leaders from ESPN's public v3 leaders API.
//
// One function serves every league ScoreHub shows leaders for, so the browser
// only ever talks to this origin. Mounted as a Vite dev middleware (see
// vite.config.ts) and deployed as a Vercel serverless function in production.
//
//   /api/leaders?league=nba&stat=points&limit=8
//   /api/leaders?league=nfl&stat=passingYards&limit=8
//
// Two rules, both learned the hard way:
//
//   • the sport path comes from the league, never from the client — a request
//     cannot ask this function to read an arbitrary ESPN path;
//   • a stat the league does not publish answers with no players rather than
//     another league's numbers, and `available` says which stats it does have,
//     so the UI can offer only tabs that lead somewhere.

interface LeagueConfig {
  label: string;
  sportPath: 'basketball' | 'football';
  /** Stats the UI offers for this league, best first. */
  stats: string[];
}

const LEAGUES: Record<string, LeagueConfig> = {
  nba: {
    label: 'NBA',
    sportPath: 'basketball',
    stats: ['points', 'rebounds', 'assists', 'threes', 'steals', 'blocks', 'fieldGoalPct'],
  },
  wnba: {
    label: 'WNBA',
    sportPath: 'basketball',
    stats: ['points', 'rebounds', 'assists', 'threes', 'steals', 'blocks', 'fieldGoalPct'],
  },
  'mens-college-basketball': {
    label: 'NCAA Men',
    sportPath: 'basketball',
    stats: ['points', 'rebounds', 'assists', 'threes', 'steals', 'blocks', 'fieldGoalPct'],
  },
  'womens-college-basketball': {
    label: 'NCAA Women',
    sportPath: 'basketball',
    stats: ['points', 'rebounds', 'assists', 'threes', 'steals', 'blocks', 'fieldGoalPct'],
  },
  // Football ranks by volume, not per game, because that is how the NFL's own
  // leaderboards read: yards thrown, yards run, yards caught.
  nfl: {
    label: 'NFL',
    sportPath: 'football',
    stats: ['passingYards', 'rushingYards', 'receivingYards', 'receptions', 'sacks'],
  },
};

/**
 * ESPN category name(s) that answer each stat.
 *
 * Several candidates per stat because ESPN renames categories between seasons
 * and between the site and core APIs (`3PointsMadePerGame` appeared as
 * `threePointFieldGoalsMadePerGame` for a while). Lookup is lowercase, and the
 * first candidate present in the payload wins.
 */
const STAT_ALIASES: Record<string, string[]> = {
  // basketball
  points: ['pointsPerGame', 'points'],
  rebounds: ['reboundsPerGame', 'rebounds'],
  assists: ['assistsPerGame', 'assists'],
  threes: ['3PointsMadePerGame', 'threePointFieldGoalsMadePerGame', 'threePointFieldGoalPct', '3PointPct'],
  steals: ['stealsPerGame', 'steals'],
  blocks: ['blocksPerGame', 'blocks'],
  fieldGoalPct: ['fieldGoalPercentage', 'fieldGoalPct'],
  // football
  passingYards: ['passingYards'],
  rushingYards: ['rushingYards'],
  receivingYards: ['receivingYards'],
  receptions: ['receptions'],
  sacks: ['sacks'],
};

interface Category {
  name?: unknown;
  displayName?: unknown;
  abbreviation?: unknown;
  leaders?: LeaderEntry[];
}

interface LeaderEntry {
  displayValue?: unknown;
  value?: unknown;
  athlete?: {
    displayName?: unknown;
    fullName?: unknown;
    name?: unknown;
    headshot?: { href?: unknown } | string;
    position?: { abbreviation?: unknown };
    team?: { displayName?: unknown };
  };
  team?: {
    displayName?: unknown;
    name?: unknown;
    logo?: unknown;
    logos?: Array<{ href?: unknown }>;
  };
}

function findCategory(categories: Category[], stat: string): Category | null {
  const wanted = STAT_ALIASES[stat] || [stat];
  for (const name of wanted) {
    const hit = categories.find((c) => String(c.name || '').toLowerCase() === name.toLowerCase());
    if (hit) return hit;
  }
  return null;
}

interface RequestLike {
  method?: string;
  /** Vercel populates `req.query`; the Vite dev mount passes the same shape. */
  query?: Record<string, string | string[] | undefined>;
}
interface ResponseLike {
  status(code: number): ResponseLike;
  setHeader(name: string, value: string): ResponseLike;
  json(payload: unknown): unknown;
}

function single(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export default async function leagueLeaders(req: RequestLike, res: ResponseLike) {
  const leagueParam = single(req.query?.league) ?? '';
  const key = LEAGUES[leagueParam] ? leagueParam : 'nba';
  const config = LEAGUES[key];

  if (req.method && req.method !== 'GET') {
    return res.setHeader('Allow', 'GET').status(405).json({
      league: key, name: config.label, sport: config.sportPath, stat: config.stats[0],
      label: '', players: [], available: [],
    });
  }

  try {
    const statParam = single(req.query?.stat) ?? '';
    const limitParam = single(req.query?.limit);
    // A stat from another sport is not an error — it is just not this league's,
    // so it falls back to the league's own default instead of guessing.
    const stat = config.stats.includes(statParam) ? statParam : config.stats[0];
    const limit = Number(limitParam) > 0 ? Math.min(Math.floor(Number(limitParam)), 15) : 8;

    const url = `https://site.api.espn.com/apis/site/v3/sports/${config.sportPath}/${key}/leaders`;
    const fetchRes = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!fetchRes.ok) {
      return res.status(200).json({
        league: key, name: config.label, sport: config.sportPath, stat, label: '', players: [], available: [],
      });
    }

    const json = (await fetchRes.json()) as { leaders?: { categories?: Category[] } };
    const categories: Category[] = json?.leaders?.categories || [];

    // Which of this league's stats the payload actually carries — the UI offers
    // only these tabs, so a tap can never land on an empty table.
    const available = config.stats.filter((name) => {
      const category = findCategory(categories, name);
      return Boolean(category && Array.isArray(category.leaders) && category.leaders.length > 0);
    });

    const category = findCategory(categories, stat);
    if (!category) {
      return res.status(200).json({
        league: key, name: config.label, sport: config.sportPath, stat, label: '', players: [], available,
      });
    }

    const players = (category.leaders || []).slice(0, limit).map((l) => ({
      name: l.athlete?.displayName || l.athlete?.fullName || l.athlete?.name || '',
      headshot:
        (typeof l.athlete?.headshot === 'object' ? l.athlete?.headshot?.href : l.athlete?.headshot) ?? null,
      position: l.athlete?.position?.abbreviation || null,
      team: l.team?.displayName || l.team?.name || l.athlete?.team?.displayName || null,
      team_logo: l.team?.logos?.[0]?.href || l.team?.logo || null,
      display: l.displayValue ?? (l.value != null ? String(l.value) : '—'),
    }));

    return res.setHeader('Cache-Control', 'public, s-maxage=60').status(200).json({
      league: key,
      name: config.label,
      sport: config.sportPath,
      stat,
      label: (typeof category.abbreviation === 'string' ? category.abbreviation : '') ||
        (typeof category.displayName === 'string' ? category.displayName : ''),
      players,
      available,
    });
  } catch (error) {
    return res.status(500).json({ error: (error as Error).message, players: [], available: [] });
  }
}
