import type { Sport } from '@/app/data/sportsData';

/**
 * The popular league shortcuts shared by Match Center's QuickLinks cards and
 * the dashboard's Popular Leagues rail. `slugs` are the ESPN board ids feeding
 * QuickLinks' live counts; the rail renders name + brand chip only.
 */
export interface PopularLeague {
  name: string;
  href: string;
  sport: Sport;
  color: string;
  accent: string;
  /** ESPN board slugs feeding this league (LiveMatch.espnLeagueSlug). */
  slugs: string[];
}

export const POPULAR_LEAGUES: PopularLeague[] = [
  { name: 'NFL', href: '/nfl-scores', sport: 'football', color: '#013369', accent: '#D50A0A', slugs: ['football/nfl'] },
  { name: 'NBA', href: '/nba-scores', sport: 'basketball', color: '#1D428A', accent: '#C8102E', slugs: ['basketball/nba'] },
  { name: 'Premier League', href: '/premier-league-live-scores', sport: 'soccer', color: '#3D195B', accent: '#00FF87', slugs: ['soccer/eng.1'] },
  { name: 'MLB', href: '/mlb-scores', sport: 'baseball', color: '#002D72', accent: '#E4002B', slugs: ['baseball/mlb'] },
  { name: 'ATP Tour', href: '/tennis-scores', sport: 'tennis', color: '#00A651', accent: '#FFD700', slugs: ['tennis/atp'] },
  { name: 'NHL', href: '/nhl-scores', sport: 'hockey', color: '#041E42', accent: '#A6192E', slugs: ['hockey/nhl'] },
  { name: 'La Liga', href: '/football-live-scores', sport: 'soccer', color: '#FF4B44', accent: '#2A2A2A', slugs: ['soccer/esp.1'] },
  { name: 'Serie A', href: '/football-live-scores', sport: 'soccer', color: '#024494', accent: '#008FD5', slugs: ['soccer/ita.1'] },
  { name: 'Bundesliga', href: '/football-live-scores', sport: 'soccer', color: '#D20515', accent: '#FFFFFF', slugs: ['soccer/ger.1'] },
  { name: 'PGA Tour', href: '/golf-scores', sport: 'golf', color: '#00563F', accent: '#FFD100', slugs: ['golf/pga'] },
  { name: 'UFC', href: '/mma-scores', sport: 'mma', color: '#B22234', accent: '#FFFFFF', slugs: ['mma/ufc'] },
  { name: 'Formula 1', href: '/f1-scores', sport: 'motorsport', color: '#E10600', accent: '#1F40FF', slugs: ['racing/f1'] },
];
