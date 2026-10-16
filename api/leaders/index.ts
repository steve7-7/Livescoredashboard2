const LEAGUES: Record<string, string> = {
  nba: 'NBA',
  wnba: 'WNBA',
  'mens-college-basketball': 'NCAA Men',
  'womens-college-basketball': 'NCAA Women',
};

const STAT_ALIASES: Record<string, string[]> = {
  points: ['pointsPerGame', 'points'],
  rebounds: ['reboundsPerGame', 'rebounds'],
  assists: ['assistsPerGame', 'assists'],
  threes: ['3PointsMadePerGame', 'threePointFieldGoalsMadePerGame', 'threePointFieldGoalPct', '3PointPct'],
  steals: ['stealsPerGame', 'steals'],
  blocks: ['blocksPerGame', 'blocks'],
  fieldGoalPct: ['fieldGoalPercentage', 'fieldGoalPct'],
};

function findCategory(categories: any[], stat: string) {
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

/**
 * Basketball league stat leaders from ESPN's public v3 leaders API.
 * Mounted as a Vite dev middleware (see vite.config.ts) and deployed as a
 * Vercel serverless function in production. Accepts query params:
 *   ?league=nba&stat=points&limit=8
 */
export default async function leagueLeaders(req: RequestLike, res: ResponseLike) {
  if (req.method && req.method !== 'GET') {
    return res.setHeader('Allow', 'GET').status(405).json({
      league: 'nba', stat: 'points', label: '', players: [],
    });
  }

  try {
    const leagueParam = single(req.query?.league) ?? '';
    const statParam = single(req.query?.stat) ?? '';
    const limitParam = single(req.query?.limit);
    const key = LEAGUES[leagueParam] ? leagueParam : 'nba';
    const stat = STAT_ALIASES[statParam] ? statParam : 'points';
    const limit = Number(limitParam) > 0 ? Math.min(Math.floor(Number(limitParam)), 15) : 8;

    const url = `https://site.api.espn.com/apis/site/v3/sports/basketball/${key}/leaders`;
    const fetchRes = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!fetchRes.ok) return res.status(200).json({ league: key, name: LEAGUES[key], stat, label: '', players: [] });

    const json: any = await fetchRes.json();
    const categories = json?.leaders?.categories || [];
    const category = findCategory(categories, stat);
    if (!category) return res.status(200).json({ league: key, name: LEAGUES[key], stat, label: '', players: [] });

    const players = (category.leaders || []).slice(0, limit).map((l: any) => ({
      name: l.athlete?.displayName || l.athlete?.fullName || l.athlete?.name || '',
      headshot: l.athlete?.headshot?.href || (typeof l.athlete?.headshot === 'string' ? l.athlete.headshot : null),
      position: l.athlete?.position?.abbreviation || null,
      team: l.team?.displayName || l.team?.name || l.athlete?.team?.displayName || null,
      team_logo: l.team?.logos?.[0]?.href || l.team?.logo || null,
      display: l.displayValue ?? (l.value != null ? String(l.value) : '—'),
    }));

    return res.setHeader('Cache-Control', 'public, s-maxage=60').status(200).json({
      league: key,
      name: LEAGUES[key],
      stat,
      label: category.abbreviation || category.displayName || '',
      players,
    });
  } catch (error) {
    return res.status(500).json({ error: (error as Error).message, players: [] });
  }
}
