import type { Match } from "../data/mockData";
import type { LiveMatch } from "../data/sportsData";

export function toDetailMatch(match: LiveMatch): Match {
  return {
    id: String(match.id),
    // A normalized match is always a concrete sport; `all` only exists as
    // a filter value.
    sport: match.sport === 'all' ? 'football' : match.sport,
    homeTeam: match.homeTeam,
    awayTeam: match.awayTeam,
    homeScore: match.homeScore,
    awayScore: match.awayScore,
    status:
      match.status === 'final'
        ? 'finished'
        : match.status === 'scheduled'
          ? 'upcoming'
          : 'live',
    time: match.time,
    league: match.league,
    minute: match.minute,
    kickoffAt: match.kickoffAt,
    venue: match.venue,
    broadcast: match.broadcast,
    espnEventId: match.espnEventId,
    espnLeagueSlug: match.espnLeagueSlug,
  };
}

