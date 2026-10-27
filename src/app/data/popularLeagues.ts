// From `sport.ts`, not `sportsData.ts` and not via the `@/` alias: this module
// is pulled into vite.config.ts through the league-mark registry, and the
// Node-side tsconfig has neither the path mapping nor any business loading the
// match-clock helpers that `sportsData` pulls in.
import type { Sport } from './sport';

/**
 * The popular league shortcuts shared by Match Center's QuickLinks cards and
 * the dashboard's Popular Leagues rail. `slugs` are the ESPN board ids feeding
 * QuickLinks' live counts; both surfaces share the same logo metadata.
 */
export interface PopularLeague {
  name: string;
  href: string;
  sport: Sport;
  color: string;
  accent: string;
  /** League mark; a feed-provided logo is available as a backup. */
  logo: string;
  /** ESPN board slugs feeding this league (LiveMatch.espnLeagueSlug). */
  slugs: string[];
}

export const POPULAR_LEAGUES: PopularLeague[] = [
  { name: 'NFL', logo: 'https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png', href: '/nfl-scores', sport: 'football', color: '#013369', accent: '#D50A0A', slugs: ['football/nfl'] },
  { name: 'NBA', logo: 'https://a.espncdn.com/i/teamlogos/leagues/500/nba.png', href: '/nba-scores', sport: 'basketball', color: '#1D428A', accent: '#C8102E', slugs: ['basketball/nba'] },
  { name: 'Premier League', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/23.png', href: '/premier-league-live-scores', sport: 'soccer', color: '#3D195B', accent: '#00FF87', slugs: ['soccer/eng.1'] },
  { name: 'MLB', logo: 'https://a.espncdn.com/i/teamlogos/leagues/500/mlb.png', href: '/mlb-scores', sport: 'baseball', color: '#002D72', accent: '#E4002B', slugs: ['baseball/mlb'] },
  { name: 'ATP Tour', logo: '/league-logos/atp-tour.png', href: '/tennis-scores', sport: 'tennis', color: '#00A651', accent: '#FFD700', slugs: ['tennis/atp'] },
  { name: 'NHL', logo: 'https://a.espncdn.com/i/teamlogos/leagues/500/nhl.png', href: '/nhl-scores', sport: 'hockey', color: '#041E42', accent: '#A6192E', slugs: ['hockey/nhl'] },
  { name: 'La Liga', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/15.png', href: '/football-live-scores', sport: 'soccer', color: '#FF4B44', accent: '#2A2A2A', slugs: ['soccer/esp.1'] },
  { name: 'Serie A', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/12.png', href: '/football-live-scores', sport: 'soccer', color: '#024494', accent: '#008FD5', slugs: ['soccer/ita.1'] },
  { name: 'Bundesliga', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/10.png', href: '/football-live-scores', sport: 'soccer', color: '#D20515', accent: '#FFFFFF', slugs: ['soccer/ger.1'] },
  { name: 'PGA Tour', logo: 'https://a.espncdn.com/i/teamlogos/leagues/500/pgatour.png', href: '/golf-scores', sport: 'golf', color: '#00563F', accent: '#FFD100', slugs: ['golf/pga'] },
  { name: 'UFC', logo: 'https://a.espncdn.com/i/teamlogos/leagues/500/ufc.png', href: '/mma-scores', sport: 'mma', color: '#B22234', accent: '#FFFFFF', slugs: ['mma/ufc'] },
  { name: 'Formula 1', logo: 'https://a.espncdn.com/i/teamlogos/leagues/500/f1.png', href: '/f1-scores', sport: 'motorsport', color: '#E10600', accent: '#1F40FF', slugs: ['racing/f1'] },
];
