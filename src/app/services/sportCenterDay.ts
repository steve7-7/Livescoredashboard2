import type { LiveMatch } from '@/app/data/sportsData';
import { ESPN_MATCH_LEAGUES, espnEventToLiveMatches } from './espnMatches';

/** Fetch a calendar day explicitly, using the existing server scoreboard API. */
export async function fetchSportCenterDay(sport: 'basketball' | 'nfl', day: string): Promise<LiveMatch[]> {
  const parts = day.split('-');
  const dates = parts.map((part, index) => index ? part.padStart(2, '0') : part).join('');
  if (!/^\d{8}$/.test(dates)) throw new Error('Invalid matchday');
  const leagues = ESPN_MATCH_LEAGUES.filter(l => sport === 'nfl' ? l.slug === 'football/nfl' : l.sport === 'basketball');
  const results = await Promise.allSettled(leagues.map(async league => {
    const response = await fetch(`/api/matches/scoreboard?league=${encodeURIComponent(league.slug)}&dates=${dates}`, { signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error('Scoreboard unavailable');
    const payload = await response.json();
    if (!Array.isArray(payload.events)) throw new Error('Invalid scoreboard');
    const name = payload.leagues?.[0]?.name ?? league.label;
    return payload.events.flatMap(event => espnEventToLiveMatches(event, league, name));
  }));
  const successful = results.filter((r): r is PromiseFulfilledResult<LiveMatch[]> => r.status === 'fulfilled');
  if (!successful.length) throw new Error('Matchday unavailable');
  const rows = [...new Map(successful.flatMap(r => r.value).map(m => [`${m.espnLeagueSlug}:${m.espnEventId ?? m.id}`, m])).values()];
  const failed = leagues.filter((_, index) => results[index].status === 'rejected').map(league => league.label);
  if (failed.length) throw new SportCenterDayPartialError(rows, failed);
  return rows;
}

/** Preserve successful rows without claiming the incomplete schedule is empty. */
export class SportCenterDayPartialError extends Error {
  constructor(public rows: LiveMatch[], public failedLeagues: string[]) {
    super(`Some scoreboard feeds are unavailable: ${failedLeagues.join(', ')}`);
    this.name = 'SportCenterDayPartialError';
  }
}
