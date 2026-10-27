import { formatKickoffTime } from '@/app/services/matchTime';

// Defined in `sport.ts` and re-exported here so every existing import keeps
// working; see that module for why it is not declared inline.
import type { Sport } from './sport';
export type { Sport };

/**
 * Where a match sits in its lifecycle.
 *
 * `scheduled` is genuinely distinct from `live`: a not-yet-started fixture has
 * no score and no clock, and treating it as live is what made the feed badge
 * upcoming games as in-play and label them `0'` — a real elapsed minute of zero
 * is meaningless.
 */
export type MatchStatus = 'scheduled' | 'live' | 'halftime' | 'final';

/**
 * Pre-match odds triple, shared by live matches and upcoming fixtures.
 * `draw` is present for three-way markets (soccer, hockey) and omitted for
 * two-way markets (NBA spreads, tennis/MLB moneylines, …).
 */
export interface MatchOddsTriple {
  home: string;
  draw?: string;
  away: string;
}

export interface LiveMatch {
  id: number;
  sport: Sport;
  league: string;
  /** Competition country when supplied by the feed (league metadata is the fallback). */
  country?: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  /**
   * Status-appropriate label for the card's time slot: the elapsed minute for
   * an in-play match (`67'`), a period clock (`Q3 8:42`), `HT`, `FT`, or the
   * kickoff time for a fixture that has not started.
   */
  time: string;
  status: MatchStatus;
  /**
   * Elapsed-minute label, only while a match is actually in play (`67'`).
   * Deliberately undefined before kickoff and after full time.
   */
  minute?: string;
  /** Kickoff instant (ISO), when the provider supplies one. */
  kickoffAt?: string;
  /** Published stadium/venue for a fixture, when supplied. */
  venue?: string;
  /** Provider-published broadcast listing; availability varies by region. */
  broadcast?: string;
  homeColor: string;
  awayColor: string;
  homeAbbr: string;
  awayAbbr: string;
  homeLogo?: string;
  awayLogo?: string;
  leagueLogo?: string;
  countryLogo?: string;
  /** Pre-match odds, when the provider (or the demo seed) supplies them. */
  odds?: MatchOddsTriple;
  /**
   * Display-date label for a fixture whose kickoff instant is unknown
   * (e.g. seed fixtures carry "Mar 8", not an ISO timestamp). Matches with a
   * `kickoffAt` derive their day from that instead.
   */
  scheduleDate?: string;
  /** ESPN event id — when present, the MatchCentre can pull live commentary,
   *  key-events timeline, and boxscore stats from ESPN's public summary API. */
  espnEventId?: string | number;
  /** ESPN sport-path slug (e.g. "soccer/eng.1", "basketball/nba"). Used together
   *  with espnEventId to build the summary URL. */
  espnLeagueSlug?: string;
  /** One-line context the sport's scoreboard carries beyond teams+score:
   *  an MMA bout's weight class, an F1 session's broadcast listing. */
  note?: string;
  /** Per-side records when the provider ships them — pro records on MMA
   *  fight cards ("15-7-0"), season records on NBA rows ("35-18"). Undefined
   *  when the feed carries none. */
  homeRecord?: string;
  awayRecord?: string;
  /**
   * Quarter-by-quarter scores, basketball only: `[28, 25, 22, 26]` for Q1–Q4,
   * with extra entries for overtime. Present only while a game is in progress
   * or finished, and only when the provider ships linescores — every other
   * sport (and any row without them) leaves both undefined.
   */
  homePeriods?: number[];
  awayPeriods?: number[];
  /**
   * Recent results, newest last ("WWLWW"), basketball only — the run a team
   * carries into the fixture. Present only when the provider ships it; the
   * row simply omits the strip otherwise.
   */
  homeForm?: string;
  awayForm?: string;
}

export interface UpcomingMatch {
  id: number;
  sport: Sport;
  league: string;
  homeTeam: string;
  awayTeam: string;
  date: string;
  time: string;
  /** Composed "Mar 8 at 1:00 PM" label. Produced by UpcomingMatchesHook
      (`useUpcomingMatches`, consumed by sports/UpcomingFixtures); the static
      seed data below only carries `date` + `time`. */
  scheduledTime?: string;
  venue?: string;
  broadcast?: string;
  homeAbbr: string;
  awayAbbr: string;
  odds?: MatchOddsTriple;
  homeLogo?: string;
  awayLogo?: string;
  leagueLogo?: string;
  countryLogo?: string;
  homeColor?: string;
  awayColor?: string;
  /** ESPN event id — present when the fixture came from ESPN's scoreboard feed. */
  espnEventId?: string | number;
  /** ESPN sport-path slug (e.g. "soccer/eng.1"). */
  espnLeagueSlug?: string;
  /** One-line context (MMA weight class, F1 session broadcast) — mirrors
   *  LiveMatch.note for the fixtures board. */
  note?: string;
  /** Per-side records, when the provider ships them (MMA fight cards). */
  homeRecord?: string;
  awayRecord?: string;
}

export interface Standing {
  rank: number;
  team: string;
  abbr: string;
  wins: number;
  losses: number;
  draws?: number;
  points: number;
  gf: number;
  ga: number;
  streak: string;
  color: string;
}

/** A team tagged on a news story by the provider. */
export interface NewsTeamTag {
  /** Provider team id (ESPN team id as a string, e.g. "359"). */
  id: string;
  /** Display name, e.g. "Arsenal". */
  name: string;
}

export interface NewsArticle {
  id: number;
  title: string;
  excerpt: string;
  image: string;
  category: string;
  author: string;
  time: string;
  readTime: string;
  /** Canonical URL to open the full story on the provider (e.g. ESPN). */
  url?: string;
  /** Stable league code for chip filtering — e.g. "eng.1", "All". */
  leagueCode?: string;
  /** Human-readable league label, e.g. "Premier League". */
  league?: string;
  /**
   * News sport-group key for cross-sport filtering on the news page —
   * "soccer", "mma", "golf", … (see ESPN_NEWS_SPORT_GROUPS). Live items get
   * it from the feed they arrived on; seed articles fall back to their
   * category label via articleSportKey().
   */
  sport?: string;
  /** Raw ISO publish time for sort stability. */
  publishedAt?: string;
  /**
   * Teams tagged on the story by the provider (ESPN categories with
   * type "team"). Powers team-news pages (/team/arsenal) and the club chips
   * on the news hub — seed articles rely on keyword matching instead.
   */
  teamTags?: NewsTeamTag[];
  /**
   * Full article paragraphs, newest-first reading order. Seed (demo) articles
   * carry complete on-site text; live ESPN items only ever have a headline +
   * summary, with the full story on ESPN.
   */
  body?: string[];
}

// API Sports Widget Configuration (commented out - not valid TypeScript)
// api-sports-widget data-type="config"
// data-key="8673444746a6314a40b74063b51be981"
// data-sport="football"
// data-lang="en"
// data-theme="dark"
// data-show-errors="true"
// data-show-logos="true"
// data-favorite="true"

/**
 * Demo fixtures, timestamped relative to load.
 *
 * This is the fallback shown whenever the live API is unreachable or out of
 * quota — which, on a BASIC RapidAPI plan, is a normal state rather than an
 * error. The kickoffs are computed from "now" so the fallback always shows a
 * believable spread of finished / in-play / upcoming matches tied to the
 * current date, instead of a frozen set of times that read as stale.
 *
 * `time` and `minute` mirror what the normalizer would derive for the same
 * status, so the demo path and the live path render identically.
 */
const kickoffIn = (offsetMinutes: number) =>
  new Date(Date.now() + offsetMinutes * 60_000).toISOString();

const minutesAgo = (minutes: number) => kickoffIn(-minutes);

export const liveMatches: LiveMatch[] = [
  // ── In play ───────────────────────────────────────────────────────────────
  { id: 3, sport: 'soccer', league: 'Premier League', homeTeam: 'Manchester City', awayTeam: 'Liverpool', homeScore: 2, awayScore: 2, time: "72'", minute: "72'", status: 'live', kickoffAt: minutesAgo(72), homeColor: '#6CABDD', awayColor: '#C8102E', homeAbbr: 'MCI', awayAbbr: 'LIV' },
  { id: 15, sport: 'soccer', league: 'Bundesliga', homeTeam: 'Bayern Munich', awayTeam: 'Borussia Dortmund', homeScore: 0, awayScore: 0, time: "15'", minute: "15'", status: 'live', kickoffAt: minutesAgo(15), homeColor: '#DC052D', awayColor: '#FDE100', homeAbbr: 'BAY', awayAbbr: 'BVB' },
  { id: 10, sport: 'soccer', league: 'Serie A', homeTeam: 'AC Milan', awayTeam: 'Inter Milan', homeScore: 3, awayScore: 1, time: "88'", minute: "88'", status: 'live', kickoffAt: minutesAgo(88), homeColor: '#FB090B', awayColor: '#0068A8', homeAbbr: 'ACM', awayAbbr: 'INT' },
  { id: 1, sport: 'football', league: 'NFL', homeTeam: 'Kansas City Chiefs', awayTeam: 'Buffalo Bills', homeScore: 24, awayScore: 21, time: 'Q3 8:42', status: 'live', kickoffAt: minutesAgo(105), homeColor: '#E31837', awayColor: '#00338D', homeAbbr: 'KC', awayAbbr: 'BUF' },
  { id: 8, sport: 'football', league: 'NFL', homeTeam: 'Dallas Cowboys', awayTeam: 'Philadelphia Eagles', homeScore: 17, awayScore: 20, time: 'Q2 0:45', status: 'live', kickoffAt: minutesAgo(70), homeColor: '#003594', awayColor: '#004C54', homeAbbr: 'DAL', awayAbbr: 'PHI' },
  { id: 2, sport: 'basketball', league: 'NBA', homeTeam: 'Los Angeles Lakers', awayTeam: 'Boston Celtics', homeScore: 98, awayScore: 102, time: 'Q4 3:15', status: 'live', kickoffAt: minutesAgo(112), homeColor: '#552583', awayColor: '#007A33', homeAbbr: 'LAL', awayAbbr: 'BOS' },
  { id: 6, sport: 'basketball', league: 'NBA', homeTeam: 'Golden State Warriors', awayTeam: 'Phoenix Suns', homeScore: 87, awayScore: 91, time: 'Q3 1:30', status: 'live', kickoffAt: minutesAgo(88), homeColor: '#1D428A', awayColor: '#E56020', homeAbbr: 'GSW', awayAbbr: 'PHX' },
  { id: 14, sport: 'basketball', league: 'NBA', homeTeam: 'Denver Nuggets', awayTeam: 'Oklahoma City Thunder', homeScore: 76, awayScore: 72, time: 'Q2 5:00', status: 'live', kickoffAt: minutesAgo(60), homeColor: '#0E2240', awayColor: '#007AC1', homeAbbr: 'DEN', awayAbbr: 'OKC' },
  { id: 4, sport: 'baseball', league: 'MLB', homeTeam: 'New York Yankees', awayTeam: 'Boston Red Sox', homeScore: 5, awayScore: 3, time: 'Top 7th', status: 'live', kickoffAt: minutesAgo(135), homeColor: '#003087', awayColor: '#BD3039', homeAbbr: 'NYY', awayAbbr: 'BOS' },
  { id: 11, sport: 'baseball', league: 'MLB', homeTeam: 'LA Dodgers', awayTeam: 'SF Giants', homeScore: 2, awayScore: 4, time: 'Bot 5th', status: 'live', kickoffAt: minutesAgo(96), homeColor: '#005A9C', awayColor: '#FD5A1E', homeAbbr: 'LAD', awayAbbr: 'SF' },
  { id: 5, sport: 'tennis', league: 'ATP Finals', homeTeam: 'C. Alcaraz', awayTeam: 'N. Djokovic', homeScore: 6, awayScore: 4, time: 'Set 2', status: 'live', kickoffAt: minutesAgo(78), homeColor: '#FFD700', awayColor: '#1E90FF', homeAbbr: 'ALC', awayAbbr: 'DJO' },
  { id: 12, sport: 'tennis', league: 'WTA Finals', homeTeam: 'I. Swiatek', awayTeam: 'A. Sabalenka', homeScore: 3, awayScore: 6, time: 'Set 1', status: 'live', kickoffAt: minutesAgo(41), homeColor: '#FF69B4', awayColor: '#8B0000', homeAbbr: 'SWI', awayAbbr: 'SAB' },
  { id: 23, sport: 'hockey', league: 'NHL', homeTeam: 'Edmonton Oilers', awayTeam: 'Colorado Avalanche', homeScore: 3, awayScore: 2, time: 'P3 12:00', status: 'live', kickoffAt: minutesAgo(100), homeColor: '#FF4C00', awayColor: '#6F263D', homeAbbr: 'EDM', awayAbbr: 'COL' },
  { id: 24, sport: 'hockey', league: 'NHL', homeTeam: 'Toronto Maple Leafs', awayTeam: 'Boston Bruins', homeScore: 1, awayScore: 1, time: 'P2 05:24', status: 'live', kickoffAt: minutesAgo(55), homeColor: '#00205B', awayColor: '#FFB81C', homeAbbr: 'TOR', awayAbbr: 'BOS' },

  // ── Half time ─────────────────────────────────────────────────────────────
  { id: 7, sport: 'soccer', league: 'La Liga', homeTeam: 'Real Madrid', awayTeam: 'Barcelona', homeScore: 1, awayScore: 0, time: 'HT', status: 'halftime', kickoffAt: minutesAgo(55), homeColor: '#FEBE10', awayColor: '#A50044', homeAbbr: 'RMA', awayAbbr: 'BAR' },

  // ── Finished earlier today ────────────────────────────────────────────────
  { id: 9, sport: 'basketball', league: 'NBA', homeTeam: 'Milwaukee Bucks', awayTeam: 'Miami Heat', homeScore: 110, awayScore: 105, time: 'FT', status: 'final', kickoffAt: minutesAgo(210), homeColor: '#00471B', awayColor: '#98002E', homeAbbr: 'MIL', awayAbbr: 'MIA' },
  { id: 13, sport: 'football', league: 'NFL', homeTeam: 'San Francisco 49ers', awayTeam: 'Seattle Seahawks', homeScore: 28, awayScore: 24, time: 'FT', status: 'final', kickoffAt: minutesAgo(260), homeColor: '#AA0000', awayColor: '#002244', homeAbbr: 'SF', awayAbbr: 'SEA' },
  { id: 16, sport: 'soccer', league: 'Premier League', homeTeam: 'Arsenal', awayTeam: 'Chelsea', homeScore: 2, awayScore: 0, time: 'FT', status: 'final', kickoffAt: minutesAgo(300), homeColor: '#EF0107', awayColor: '#034694', homeAbbr: 'ARS', awayAbbr: 'CHE' },
  { id: 17, sport: 'soccer', league: 'Ligue 1', homeTeam: 'PSG', awayTeam: 'Marseille', homeScore: 3, awayScore: 1, time: 'FT', status: 'final', kickoffAt: minutesAgo(340), homeColor: '#004170', awayColor: '#2FAEE0', homeAbbr: 'PSG', awayAbbr: 'OM' },
  { id: 18, sport: 'tennis', league: 'ATP Finals', homeTeam: 'J. Sinner', awayTeam: 'D. Medvedev', homeScore: 2, awayScore: 0, time: 'FT', status: 'final', kickoffAt: minutesAgo(400), homeColor: '#E4332A', awayColor: '#1E90FF', homeAbbr: 'SIN', awayAbbr: 'MED' },
  { id: 25, sport: 'hockey', league: 'NHL', homeTeam: 'New York Rangers', awayTeam: 'Pittsburgh Penguins', homeScore: 4, awayScore: 3, time: 'FT', status: 'final', kickoffAt: minutesAgo(280), homeColor: '#0038A8', awayColor: '#FCB514', homeAbbr: 'NYR', awayAbbr: 'PIT' },

  // ── Still to kick off ─────────────────────────────────────────────────────
  { id: 19, sport: 'soccer', league: 'Premier League', homeTeam: 'Manchester United', awayTeam: 'Newcastle', homeScore: 0, awayScore: 0, time: formatKickoffTime(kickoffIn(45)), status: 'scheduled', kickoffAt: kickoffIn(45), homeColor: '#DA291C', awayColor: '#241F20', homeAbbr: 'MUN', awayAbbr: 'NEW' },
  { id: 20, sport: 'basketball', league: 'NBA', homeTeam: 'New York Knicks', awayTeam: 'Brooklyn Nets', homeScore: 0, awayScore: 0, time: formatKickoffTime(kickoffIn(150)), status: 'scheduled', kickoffAt: kickoffIn(150), homeColor: '#006BB6', awayColor: '#C4CED4', homeAbbr: 'NYK', awayAbbr: 'BKN' },
  { id: 21, sport: 'soccer', league: 'Champions League', homeTeam: 'Real Madrid', awayTeam: 'Bayern Munich', homeScore: 0, awayScore: 0, time: formatKickoffTime(kickoffIn(1500)), status: 'scheduled', kickoffAt: kickoffIn(1500), homeColor: '#FEBE10', awayColor: '#DC052D', homeAbbr: 'RMA', awayAbbr: 'BAY' },
  { id: 22, sport: 'football', league: 'NFL', homeTeam: 'Detroit Lions', awayTeam: 'Green Bay Packers', homeScore: 0, awayScore: 0, time: formatKickoffTime(kickoffIn(2880)), status: 'scheduled', kickoffAt: kickoffIn(2880), homeColor: '#0076B6', awayColor: '#203731', homeAbbr: 'DET', awayAbbr: 'GB' },
  { id: 26, sport: 'hockey', league: 'NHL', homeTeam: 'Vegas Golden Knights', awayTeam: 'Dallas Stars', homeScore: 0, awayScore: 0, time: formatKickoffTime(kickoffIn(180)), status: 'scheduled', kickoffAt: kickoffIn(180), homeColor: '#B4975A', awayColor: '#006847', homeAbbr: 'VGK', awayAbbr: 'DAL' },
  { id: 27, sport: 'hockey', league: 'NHL', homeTeam: 'Winnipeg Jets', awayTeam: 'Calgary Flames', homeScore: 0, awayScore: 0, time: formatKickoffTime(kickoffIn(3000)), status: 'scheduled', kickoffAt: kickoffIn(3000), homeColor: '#041E42', awayColor: '#C8102E', homeAbbr: 'WPG', awayAbbr: 'CGY' },
  { id: 28, sport: 'soccer', league: 'Champions League', homeTeam: 'Inter Milan', awayTeam: 'Barcelona', homeScore: 0, awayScore: 0, time: formatKickoffTime(kickoffIn(4300)), status: 'scheduled', kickoffAt: kickoffIn(4300), homeColor: '#0068A8', awayColor: '#A50044', homeAbbr: 'INT', awayAbbr: 'BAR' },
  { id: 29, sport: 'tennis', league: 'ATP Finals', homeTeam: 'C. Alcaraz', awayTeam: 'J. Sinner', homeScore: 0, awayScore: 0, time: formatKickoffTime(kickoffIn(700)), status: 'scheduled', kickoffAt: kickoffIn(700), homeColor: '#FFD700', awayColor: '#E4332A', homeAbbr: 'ALC', awayAbbr: 'SIN' },
  { id: 30, sport: 'basketball', league: 'NBA', homeTeam: 'Boston Celtics', awayTeam: 'Philadelphia 76ers', homeScore: 0, awayScore: 0, time: formatKickoffTime(kickoffIn(2000)), status: 'scheduled', kickoffAt: kickoffIn(2000), homeColor: '#007A33', awayColor: '#006BB6', homeAbbr: 'BOS', awayAbbr: 'PHI' },
  { id: 31, sport: 'baseball', league: 'MLB', homeTeam: 'Chicago Cubs', awayTeam: 'St. Louis Cardinals', homeScore: 0, awayScore: 0, time: formatKickoffTime(kickoffIn(3200)), status: 'scheduled', kickoffAt: kickoffIn(3200), homeColor: '#0E3386', awayColor: '#C41E3A', homeAbbr: 'CHC', awayAbbr: 'STL' },
  { id: 32, sport: 'football', league: 'NFL', homeTeam: 'Buffalo Bills', awayTeam: 'Miami Dolphins', homeScore: 0, awayScore: 0, time: formatKickoffTime(kickoffIn(5000)), status: 'scheduled', kickoffAt: kickoffIn(5000), homeColor: '#00338D', awayColor: '#008E97', homeAbbr: 'BUF', awayAbbr: 'MIA' },

  // ── Golf, MMA and F1: shaped like the ESPN converters emit them —
  //    team-vs-team sessions for golf, winner-not-score fights, race
  //    weekends whose "away" side is the session. ──────────────────────────
  { id: 33, sport: 'golf', league: 'Presidents Cup', homeTeam: 'USA', awayTeam: 'INTL', homeScore: 4, awayScore: 3, time: 'Day 1', status: 'live', kickoffAt: minutesAgo(120), homeColor: '#0A3161', awayColor: '#1B7F5C', homeAbbr: 'USA', awayAbbr: 'INTL' },
  { id: 34, sport: 'mma', league: 'UFC', homeTeam: 'D. Pantoja', awayTeam: 'A. Pereira', homeScore: 1, awayScore: 0, time: 'FT', status: 'final', kickoffAt: minutesAgo(150), homeColor: '#B22234', awayColor: '#1C3D73', homeAbbr: 'PAN', awayAbbr: 'PER' },
  { id: 35, sport: 'mma', league: 'UFC', homeTeam: 'M. Topuria', awayTeam: 'D. Oliveira', homeScore: 0, awayScore: 0, time: 'R2 3:14', status: 'live', kickoffAt: minutesAgo(35), homeColor: '#C8102E', awayColor: '#00205B', homeAbbr: 'TOP', awayAbbr: 'OLI' },
  { id: 36, sport: 'motorsport', league: 'Formula 1', homeTeam: 'Bahrain Grand Prix', awayTeam: 'Race', homeScore: 0, awayScore: 0, time: 'FT', status: 'final', kickoffAt: minutesAgo(300), homeColor: '#E10600', awayColor: '#64748B', homeAbbr: 'BHR', awayAbbr: 'RAC' },
  { id: 37, sport: 'mma', league: 'UFC', homeTeam: 'Z. Makhachev', awayTeam: 'A. Tsarukyan', homeScore: 0, awayScore: 0, time: formatKickoffTime(kickoffIn(2600)), status: 'scheduled', kickoffAt: kickoffIn(2600), homeColor: '#0E6A3B', awayColor: '#B31942', homeAbbr: 'MAK', awayAbbr: 'TSA' },
  { id: 38, sport: 'motorsport', league: 'Formula 1', homeTeam: 'Monaco Grand Prix', awayTeam: 'Qualifying', homeScore: 0, awayScore: 0, time: formatKickoffTime(kickoffIn(900)), status: 'scheduled', kickoffAt: kickoffIn(900), homeColor: '#E10600', awayColor: '#1F40FF', homeAbbr: 'MON', awayAbbr: 'QUAL' },
];

export const upcomingMatches: UpcomingMatch[] = [
  { id: 1, sport: 'football', league: 'NFL', homeTeam: 'Green Bay Packers', awayTeam: 'Chicago Bears', date: 'Mar 8', time: '1:00 PM', venue: 'Lambeau Field', homeAbbr: 'GB', awayAbbr: 'CHI', odds: { home: '-3.5', away: '+3.5' } },
  { id: 2, sport: 'basketball', league: 'NBA', homeTeam: 'Brooklyn Nets', awayTeam: 'New York Knicks', date: 'Mar 7', time: '7:30 PM', venue: 'Barclays Center', homeAbbr: 'BKN', awayAbbr: 'NYK', odds: { home: '+5.5', away: '-5.5' } },
  { id: 3, sport: 'soccer', league: 'Champions League', homeTeam: 'PSG', awayTeam: 'Arsenal', date: 'Mar 9', time: '3:00 PM', venue: 'Parc des Princes', homeAbbr: 'PSG', awayAbbr: 'ARS', odds: { home: '+120', draw: '+240', away: '+180' } },
  { id: 4, sport: 'baseball', league: 'MLB', homeTeam: 'Houston Astros', awayTeam: 'Atlanta Braves', date: 'Mar 7', time: '8:10 PM', venue: 'Minute Maid Park', homeAbbr: 'HOU', awayAbbr: 'ATL', odds: { home: '-140', away: '+120' } },
  { id: 5, sport: 'tennis', league: 'Indian Wells', homeTeam: 'J. Sinner', awayTeam: 'D. Medvedev', date: 'Mar 10', time: '4:00 PM', venue: 'Indian Wells', homeAbbr: 'SIN', awayAbbr: 'MED', odds: { home: '-180', away: '+150' } },
  { id: 6, sport: 'soccer', league: 'Premier League', homeTeam: 'Chelsea', awayTeam: 'Tottenham', date: 'Mar 8', time: '12:30 PM', venue: 'Stamford Bridge', homeAbbr: 'CHE', awayAbbr: 'TOT', odds: { home: '+110', draw: '+220', away: '+200' } },
  { id: 7, sport: 'basketball', league: 'NBA', homeTeam: 'Chicago Bulls', awayTeam: 'Cleveland Cavaliers', date: 'Mar 7', time: '8:00 PM', venue: 'United Center', homeAbbr: 'CHI', awayAbbr: 'CLE', odds: { home: '+4.5', away: '-4.5' } },
  { id: 8, sport: 'football', league: 'NFL', homeTeam: 'Baltimore Ravens', awayTeam: 'Cincinnati Bengals', date: 'Mar 9', time: '4:25 PM', venue: 'M&T Bank Stadium', homeAbbr: 'BAL', awayAbbr: 'CIN', odds: { home: '-6.5', away: '+6.5' } },
  { id: 9, sport: 'hockey', league: 'NHL', homeTeam: 'Edmonton Oilers', awayTeam: 'Toronto Maple Leafs', date: 'Mar 8', time: '7:00 PM', venue: 'Rogers Place', homeAbbr: 'EDM', awayAbbr: 'TOR', odds: { home: '2.10', away: '1.80' } },
  { id: 10, sport: 'basketball', league: 'NBA', homeTeam: 'Los Angeles Lakers', awayTeam: 'Denver Nuggets', date: 'Mar 8', time: '9:30 PM', venue: 'Crypto.com Arena', homeAbbr: 'LAL', awayAbbr: 'DEN', odds: { home: '-2.5', away: '+2.5' } },
  { id: 11, sport: 'tennis', league: 'Indian Wells', homeTeam: 'C. Alcaraz', awayTeam: 'J. Sinner', date: 'Mar 11', time: '2:00 PM', venue: 'Indian Wells Tennis Garden', homeAbbr: 'ALC', awayAbbr: 'SIN', odds: { home: '-150', away: '+130' } },
  { id: 12, sport: 'mma', league: 'UFC', homeTeam: 'M. Pereira', awayTeam: 'J. Volkov', date: 'Oct 3', time: '7:00 PM', venue: 'Fight Island Arena', homeAbbr: 'PER', awayAbbr: 'VOL', odds: { home: '-200', away: '+170' } },
  { id: 13, sport: 'golf', league: 'Presidents Cup', homeTeam: 'USA', awayTeam: 'INTL', date: 'Sep 25', time: '1:30 PM', venue: 'Medinah Country Club', homeAbbr: 'USA', awayAbbr: 'INTL' },
  { id: 14, sport: 'motorsport', league: 'Formula 1', homeTeam: 'Monaco Grand Prix', awayTeam: 'Race', date: 'May 24', time: '3:00 PM', venue: 'Circuit de Monaco', homeAbbr: 'MON', awayAbbr: 'RAC' },
];

export const standings: Standing[] = [
  { rank: 1, team: 'Manchester City', abbr: 'MCI', wins: 22, losses: 2, draws: 4, points: 70, gf: 68, ga: 22, streak: 'W5', color: '#6CABDD' },
  { rank: 2, team: 'Arsenal', abbr: 'ARS', wins: 21, losses: 3, draws: 4, points: 67, gf: 62, ga: 24, streak: 'W3', color: '#EF0107' },
  { rank: 3, team: 'Liverpool', abbr: 'LIV', wins: 20, losses: 4, draws: 4, points: 64, gf: 65, ga: 28, streak: 'D1', color: '#C8102E' },
  { rank: 4, team: 'Chelsea', abbr: 'CHE', wins: 17, losses: 5, draws: 6, points: 57, gf: 52, ga: 30, streak: 'W2', color: '#034694' },
  { rank: 5, team: 'Tottenham', abbr: 'TOT', wins: 16, losses: 6, draws: 6, points: 54, gf: 55, ga: 38, streak: 'L1', color: '#132257' },
  { rank: 6, team: 'Newcastle', abbr: 'NEW', wins: 15, losses: 7, draws: 6, points: 51, gf: 48, ga: 32, streak: 'W1', color: '#241F20' },
  { rank: 7, team: 'Aston Villa', abbr: 'AVL', wins: 14, losses: 8, draws: 6, points: 48, gf: 46, ga: 36, streak: 'D2', color: '#670E36' },
  { rank: 8, team: 'Man United', abbr: 'MUN', wins: 13, losses: 9, draws: 6, points: 45, gf: 40, ga: 38, streak: 'L2', color: '#DA291C' },
  { rank: 9, team: 'Brighton', abbr: 'BHA', wins: 12, losses: 9, draws: 7, points: 43, gf: 44, ga: 40, streak: 'W1', color: '#0057B8' },
  { rank: 10, team: 'West Ham', abbr: 'WHU', wins: 11, losses: 10, draws: 7, points: 40, gf: 38, ga: 42, streak: 'L1', color: '#7A263A' },
];

export const newsArticles: NewsArticle[] = [
  {
    id: 1,
    title: 'Chiefs Edge Bills in Thriller: Mahomes Delivers Again',
    excerpt: 'Patrick Mahomes threw for 340 yards and 3 touchdowns as the Chiefs rallied in the fourth quarter to secure a dramatic victory.',
    image: 'https://d64gsuwffb70l.cloudfront.net/69a9d92741a5bbac0cda4aca_1772738978954_aa171a90.jpg',
    category: 'NFL',
    author: 'Mike Johnson',
    time: '2 hours ago',
    readTime: '5 min read',
  },
  {
    id: 2,
    title: 'Lakers-Celtics Rivalry Reignited in Instant Classic',
    excerpt: 'A back-and-forth battle between the NBA\'s most storied franchises delivered everything fans hoped for and more.',
    image: 'https://d64gsuwffb70l.cloudfront.net/69a9d92741a5bbac0cda4aca_1772739005315_1e812db7.jpg',
    category: 'NBA',
    author: 'Sarah Williams',
    time: '3 hours ago',
    readTime: '4 min read',
  },
  {
    id: 3,
    title: 'Man City vs Liverpool: Title Race Goes Down to the Wire',
    excerpt: 'A dramatic 2-2 draw at the Etihad keeps the Premier League title race alive with just 10 matches remaining.',
    image: 'https://d64gsuwffb70l.cloudfront.net/69a9d92741a5bbac0cda4aca_1772738979055_b6e81371.jpg',
    category: 'Soccer',
    author: 'James Thompson',
    time: '1 hour ago',
    readTime: '6 min read',
  },
  {
    id: 4,
    title: 'Alcaraz and Djokovic Set for Epic ATP Finals Showdown',
    excerpt: 'The young Spaniard takes on the Serbian legend in what promises to be the match of the tournament.',
    image: 'https://d64gsuwffb70l.cloudfront.net/69a9d92741a5bbac0cda4aca_1772738981966_0c6e2919.png',
    category: 'Tennis',
    author: 'Elena Rodriguez',
    time: '4 hours ago',
    readTime: '3 min read',
  },
  {
    id: 5,
    title: 'Yankees Power Past Red Sox in Bronx Rivalry Clash',
    excerpt: 'Aaron Judge launched two home runs as the Yankees dominated the Red Sox in a lopsided affair at Yankee Stadium.',
    image: 'https://d64gsuwffb70l.cloudfront.net/69a9d92741a5bbac0cda4aca_1772739006482_317eb674.jpg',
    category: 'MLB',
    author: 'Tom Martinez',
    time: '5 hours ago',
    readTime: '4 min read',
  },
  {
    id: 6,
    title: 'El Clasico Preview: Real Madrid Hosts Barcelona',
    excerpt: 'The biggest match in club football returns as Real Madrid and Barcelona face off at the Santiago Bernabeu.',
    image: 'https://d64gsuwffb70l.cloudfront.net/69a9d92741a5bbac0cda4aca_1772738982975_17195e45.png',
    category: 'Soccer',
    author: 'Carlos Mendez',
    time: '6 hours ago',
    readTime: '5 min read',
  },
  {
    id: 7,
    title: 'Warriors Struggle as Suns Surge in Western Conference',
    excerpt: 'Kevin Durant and the Suns continue their hot streak while Golden State searches for answers.',
    image: 'https://d64gsuwffb70l.cloudfront.net/69a9d92741a5bbac0cda4aca_1772739013505_6e6f3d12.png',
    category: 'NBA',
    author: 'David Chen',
    time: '7 hours ago',
    readTime: '4 min read',
  },
  {
    id: 8,
    title: 'Derby della Madonnina: AC Milan Dominates Inter',
    excerpt: 'AC Milan put on a masterclass performance in the Milan derby, winning 3-1 to close the gap in Serie A.',
    image: 'https://d64gsuwffb70l.cloudfront.net/69a9d92741a5bbac0cda4aca_1772739009135_34482c1c.jpg',
    category: 'Soccer',
    author: 'Marco Rossi',
    time: '8 hours ago',
    readTime: '5 min read',
  },
  {
    id: 9,
    title: 'Oilers and Avalanche Set for Western Conference Showdown',
    excerpt: 'McDavid and MacKinnon renew their rivalry as Edmonton hosts Colorado in a battle of Stanley Cup contenders.',
    image: '',
    category: 'NHL',
    author: 'Emily Carter',
    time: '3 hours ago',
    readTime: '4 min read',
  },
  {
    id: 10,
    title: 'Maple Leafs Power Play Stays Red-Hot in Win Over Bruins',
    excerpt: 'Toronto scored three times with the man advantage to extend its winning streak to five games.',
    image: '',
    category: 'NHL',
    author: 'Daniel Kim',
    time: '6 hours ago',
    readTime: '3 min read',
  },
  {
    id: 11,
    title: 'Bills and Dolphins Battle for AFC East Supremacy',
    excerpt: 'Buffalo travels to Miami with first place on the line in a divisional clash that never disappoints.',
    image: '',
    category: 'NFL',
    author: 'Mike Johnson',
    time: '5 hours ago',
    readTime: '5 min read',
  },
  {
    id: 12,
    title: 'Cubs Walk Off Cardinals in Ninth-Inning Thriller',
    excerpt: 'A bases-loaded single in the bottom of the ninth sealed a dramatic comeback win at Wrigley Field.',
    image: '',
    category: 'MLB',
    author: 'Tom Martinez',
    time: '4 hours ago',
    readTime: '4 min read',
  },
  {
    id: 13,
    title: 'Swiatek Cruises Into Indian Wells Semifinals',
    excerpt: 'The world No. 1 dropped just three games in a commanding straight-sets victory.',
    image: '',
    category: 'Tennis',
    author: 'Elena Rodriguez',
    time: '7 hours ago',
    readTime: '3 min read',
  },
  {
    id: 14,
    title: 'UFC 333 Preview: Dvalishvili–Yan III Settles the Bantamweight Crown',
    excerpt: 'Two rivals meet for a third time with the belt on the line — and the divisional pecking order behind it.',
    image: '',
    category: 'UFC',
    sport: 'mma',
    author: 'Marcelo Russo',
    time: '5 hours ago',
    readTime: '6 min read',
  },
  {
    id: 15,
    title: 'Presidents Cup: What the Field Looks Like Going Into the First Tee',
    excerpt: 'The biennial team showdown pits twelve Americans against an International side — here is how the rosters stack up.',
    image: '',
    category: 'Golf',
    sport: 'golf',
    author: 'Avery Chen',
    time: '9 hours ago',
    readTime: '5 min read',
  },
  {
    id: 16,
    title: 'Baku Weekend: Hamilton Slams Plan to Shorten Grands Prix',
    excerpt: "The seven-time champion says cutting 15 kilometres from races \"makes absolutely no sense\" as F1 looks at a 2027 shake-up.",
    image: '',
    category: 'F1',
    sport: 'motorsport',
    author: 'Laurence Edmondson',
    time: '1 hour ago',
    readTime: '4 min read',
  },
  {
    id: 17,
    title: 'Medinah Matchplay: Presidents Cup Pairings Put Home Side on the Clock',
    excerpt: 'Day-one sessions open with the majors up first, and the United States team needs early points to shake a captain bent on damage.',
    image: '',
    category: 'Golf',
    sport: 'golf',
    author: 'ScoreHub Desk',
    time: '3 hours ago',
    readTime: '4 min read',
  },
  {
    id: 18,
    title: 'Title Fight, Cold Camp: UFC Week Weighs the Championship Reminder',
    excerpt: 'A five-round main event, a challenger arriving off a stoppage, and a division suddenly rearranging itself around one Saturday.',
    image: '',
    category: 'UFC',
    sport: 'mma',
    author: 'ScoreHub Desk',
    time: '5 hours ago',
    readTime: '6 min read',
  },
  {
    id: 19,
    title: 'Baku Braking Zones: Why the Circuit Punishes Fresh Brake Pads',
    excerpt: 'Wall-lined straights into heavy-turn-in corners make practice mileage precious; Friday running decides Sunday more than here than anywhere.',
    image: '',
    category: 'F1',
    sport: 'motorsport',
    author: 'ScoreHub Desk',
    time: '8 hours ago',
    readTime: '5 min read',
  },
];

export const sportIcons: Record<string, string> = {
  football: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z',
  basketball: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z',
  soccer: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z',
  baseball: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z',
  tennis: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z',
  hockey: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z',
  golf: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z',
  mma: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z',
  motorsport: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z',
};

/**
 * The single source of truth for "where does this sport live in the app":
 * every entry is a sport with its own landing page (the /…-scores routes in
 * routes.tsx) and its own ESPN boards in espnMatches. The dashboard tiles,
 * coverage band and quick links all render from this list, so a newly wired
 * sport appears in the UI without touching any component. Order is
 * editorial — biggest audiences first. `color` tints the tile crest where no
 * league logo is on hand.
 */
export const SPORT_LANDINGS: {
  key: Exclude<Sport, 'all'>;
  label: string;
  href: string;
  color: string;
}[] = [
  { key: 'soccer', label: 'Soccer', href: '/football-live-scores', color: '#3D195B' },
  { key: 'basketball', label: 'NBA', href: '/nba-scores', color: '#1D428A' },
  { key: 'football', label: 'NFL', href: '/nfl-scores', color: '#013369' },
  { key: 'baseball', label: 'MLB', href: '/mlb-scores', color: '#002D72' },
  { key: 'hockey', label: 'NHL', href: '/nhl-scores', color: '#041E42' },
  { key: 'tennis', label: 'Tennis', href: '/tennis-scores', color: '#00774B' },
  { key: 'golf', label: 'Golf', href: '/golf-scores', color: '#00563F' },
  { key: 'mma', label: 'UFC / MMA', href: '/mma-scores', color: '#B22234' },
  { key: 'motorsport', label: 'F1', href: '/f1-scores', color: '#E10600' },
];

export interface TopScorer {
  id: number;
  name: string;
  team: string;
  league: string;
  goals: number;
}

export const topScorers: TopScorer[] = [
  { id: 1, name: 'Erling Haaland', team: 'Manchester City', league: 'Premier League', goals: 28 },
  { id: 2, name: 'Harry Kane', team: 'Bayern Munich', league: 'Bundesliga', goals: 26 },
  { id: 3, name: 'Kylian Mbappé', team: 'Real Madrid', league: 'La Liga', goals: 24 },
  { id: 4, name: 'Victor Osimhen', team: 'Napoli', league: 'Serie A', goals: 22 },
  { id: 5, name: 'Mohamed Salah', team: 'Liverpool', league: 'Premier League', goals: 21 },
  { id: 6, name: 'Robert Lewandowski', team: 'Barcelona', league: 'La Liga', goals: 20 },
  { id: 7, name: 'Lautaro Martinez', team: 'Inter Milan', league: 'Serie A', goals: 19 },
  { id: 8, name: 'Bukayo Saka', team: 'Arsenal', league: 'Premier League', goals: 18 },
  { id: 9, name: 'Serge Gnabry', team: 'Bayern Munich', league: 'Bundesliga', goals: 17 },
  { id: 10, name: 'Antoine Griezmann', team: 'Atletico Madrid', league: 'La Liga', goals: 16 },
];

export const featuredMatchStats = {
  possession: { home: 58, away: 42 },
  shots: { home: 14, away: 9 },
  shotsOnTarget: { home: 6, away: 4 },
  corners: { home: 7, away: 3 },
  fouls: { home: 8, away: 12 },
  yellowCards: { home: 1, away: 3 },
  passes: { home: 542, away: 380 },
  passAccuracy: { home: 89, away: 82 },
  timeline: [
    { time: '12\'', event: 'Goal', team: 'home', player: 'E. Haaland', detail: 'Header from close range' },
    { time: '28\'', event: 'Goal', team: 'away', player: 'M. Salah', detail: 'Left-footed strike from edge of box' },
    { time: '34\'', event: 'Yellow Card', team: 'away', player: 'V. van Dijk', detail: 'Tactical foul' },
    { time: '45+2\'', event: 'Goal', team: 'home', player: 'K. De Bruyne', detail: 'Free kick into top corner' },
    { time: '56\'', event: 'Yellow Card', team: 'away', player: 'A. Mac Allister', detail: 'Late challenge' },
    { time: '67\'', event: 'Goal', team: 'away', player: 'D. Nunez', detail: 'Counter-attack finish' },
    { time: '72\'', event: 'Yellow Card', team: 'home', player: 'R. Dias', detail: 'Handball' },
  ],
};

/**
 * Every team name that appears anywhere in the app's data (live matches,
 * upcoming matches, top scorers) — used by the favorite-teams picker.
 */
export function getKnownTeams(): string[] {
  const teams = new Set<string>();
  for (const match of liveMatches) {
    teams.add(match.homeTeam);
    teams.add(match.awayTeam);
  }
  for (const match of upcomingMatches) {
    teams.add(match.homeTeam);
    teams.add(match.awayTeam);
  }
  for (const scorer of topScorers) {
    teams.add(scorer.team);
  }
  return Array.from(teams).sort((a, b) => a.localeCompare(b));
}

/**
 * Complete on-site text for the seeded demo articles, keyed by article id.
 * These are the only stories ScoreHub hosts in full: live ESPN items carry a
 * headline + summary, with the complete article on ESPN.
 */
export const SEED_ARTICLE_BODIES: Record<number, string[]> = {
  1: [
    'Patrick Mahomes threw for 340 yards and 3 touchdowns as the Kansas City Chiefs rallied in the fourth quarter to secure a dramatic victory over the Buffalo Bills at Arrowhead Stadium.',
    'Buffalo controlled the tempo for three quarters behind a punishing ground game, but two fourth-quarter turnovers swung the momentum. Kansas City scored on three straight possessions to erase a 10-point deficit.',
    'The win keeps the Chiefs top of the AFC standings. The Bills, meanwhile, face questions about their closing record in one-score games as the playoff race tightens.',
  ],
  2: [
    'A back-and-forth battle between the NBA\u2019s most storied franchises delivered everything fans hoped for, with 18 lead changes and neither team leading by more than eight points.',
    'The Lakers\u2019 bench proved decisive, outscoring Boston\u2019s reserves 42\u201318, while the Celtics dominated the paint behind another double-double from their starting center.',
    'Both teams stay locked in the top three of their conferences. They meet again next month in Boston, where the Celtics have won nine straight.',
  ],
  3: [
    'A dramatic 2-2 draw at the Etihad keeps the Premier League title race alive with just 10 matches remaining, after Liverpool twice came from behind.',
    'City dominated possession but were punished on the counter, with both Liverpool goals arriving within five minutes of falling behind. The champions hit the woodwork twice in a frantic finale.',
    'One point separates the sides at the summit. City\u2019s kinder run-in makes them narrow favourites, but Liverpool\u2019s game in hand could yet prove decisive.',
  ],
  4: [
    'The young Spaniard takes on the Serbian legend in what promises to be the match of the tournament, with the year-end No. 1 ranking potentially on the line.',
    'Alcaraz has dropped just one set all week, while Djokovic needed back-to-back third-set tiebreaks to reach the final. Their head-to-head is level at three wins apiece.',
    'The final starts under the lights on Sunday. Djokovic is chasing a record-extending eighth title at the event; Alcaraz is bidding for his first.',
  ],
  5: [
    'Aaron Judge launched two home runs as the Yankees dominated the Red Sox in a lopsided affair at Yankee Stadium, backed by seven shutout innings from their ace.',
    'Boston\u2019s starter lasted just three innings, and the visitors never recovered from an early five-run deficit despite a late rally that brought the tying run to the plate.',
    'The Yankees extend their division lead to four games. The series continues tomorrow with Boston needing a win to avoid a sweep.',
  ],
  6: [
    'The biggest match in club football returns as Real Madrid and Barcelona face off at the Santiago Bernabeu, with top spot in La Liga at stake.',
    'Madrid are unbeaten at home this season, but Barcelona arrive with the league\u2019s most prolific attack and a fully fit front three for the first time since autumn.',
    'Kickoff is on Sunday evening. A Madrid win would open a five-point gap; anything else keeps the title race wide open heading into the run-in.',
  ],
  7: [
    'Kevin Durant and the Suns continue their hot streak while Golden State searches for answers on both ends of the floor.',
    'Phoenix closed the game on a 22\u20136 run after the Warriors\u2019 offense stalled in the fourth quarter, managing just two field goals in the final six minutes.',
    'The Suns move within a game of the sixth seed. Golden State\u2019s January schedule offers little relief, with eight of their next ten on the road.',
  ],
  8: [
    'AC Milan put on a masterclass performance in the Milan derby, winning 3-1 to close the gap in Serie A.',
    'Inter struck first against the run of play, but Milan\u2019s press overwhelmed the visitors after the break, with all three goals arriving in a devastating 25-minute spell.',
    'The gap at the top is down to two points. Inter still hold a game in hand, but the momentum in this title race has emphatically shifted.',
  ],
  9: [
    'McDavid and MacKinnon renew their rivalry as Edmonton hosts Colorado in a battle of Stanley Cup contenders.',
    'Both teams arrive on winning streaks, and the matchup features four of the league\u2019s top ten scorers. Special teams could decide it: Edmonton\u2019s power play leads the league, while Colorado\u2019s penalty kill has not conceded in six games.',
    'Puck drop is at 7 PM local time. The winner takes sole possession of first place in the Western Conference.',
  ],
  10: [
    'Toronto scored three times with the man advantage to extend its winning streak to five games.',
    'Boston actually outshot the Leafs at even strength, but parade to the penalty box proved costly — all three Toronto power-play goals came from the same faceoff formation.',
    'The Leafs now sit two points clear in the Atlantic. These teams meet twice more this season, including the regular-season finale.',
  ],
  11: [
    'Buffalo travels to Miami with first place on the line in a divisional clash that never disappoints.',
    'The Bills\u2019 defense has allowed the fewest points in the league over the last month, while Miami\u2019s offense continues to lead the NFL in explosive plays. Something has to give.',
    'Kickoff is Sunday afternoon. The winner takes control of the AFC East with four weeks left to play.',
  ],
  12: [
    'A bases-loaded single in the bottom of the ninth sealed a dramatic comeback win at Wrigley Field.',
    'St. Louis carried a three-run lead into the eighth before Chicago\u2019s bullpen slammed the door and the lineup rallied for four unanswered runs.',
    'The Cubs pull within a game of the division lead. The series continues tomorrow afternoon.',
  ],
  13: [
    'The world No. 1 dropped just three games in a commanding straight-sets victory.',
    'Swiatek won 88% of first-serve points and never faced a break point in a performance her coach called \u201cclose to perfect\u201d.',
    'She meets the fourth seed in Friday\u2019s semifinal, having won their last four encounters without dropping a set.',
  ],
  14: [
    'Two rivals meet for a third time with the bantamweight belt on the line, and little left to separate them on paper.',
    'Dvalishvili\u2019s grappling pressure carried him through their first two fights, but Yan has spent the intervening months rebuilding his cardio to survive the surge.',
    'Whoever wins inherits the division\u2019s clear number one \u2014 and a mandatory defence against the top contender by year\u2019s end.',
  ],
  15: [
    'The biennial team showdown pits twelve Americans against a twelve-man International side across four days of match play.',
    'Home-course advantage has decided the last three editions, and the U.S. roster leans on three players inside the world\u2019s top five to keep that streak alive.',
    'The Internationals counter with the deepest unit in the event\u2019s history, boasting four players who have won on tour this season alone.',
  ],
  16: [
    'Formula 1\u2019s sporting working group is weighing a 15-kilometre reduction to grand prix distance from the 2027 season.',
    'Hamilton was blunt about the proposal, saying shortening races \u201cmakes absolutely no sense\u201d while the calendar keeps expanding.',
    'Teams have until the next Commission meeting to formally respond; any change still needs a supermajority to pass.',
  ],
  17: [
    'The Presidents Cup opens at Medinah with the marquee pairings up first, a scheduling choice that hands the United States team an early chance to set the tone in front of a home crowd.',
    'Four sessions in a day leave captains juggling rest and rhythm: the top of the order is expected to play twice before the weekend, while the lower boards carry the load on Thursday and Friday.',
    'The international side has drawn well in morning foursomes at this venue before, and its captain has been blunt that a squared first day turns the week into a grandstand finish.',
  ],
  18: [
    'A five-round main event headline card arrives after a fortnight of camp drama, with the challenger arriving off a first-round stoppage and the champion answering questions about a shoulder that never fully healed.',
    'The co-main puts two of the division\u2019s best grapplers against each other in a bout that could redraw the title picture regardless of weight class politics.',
    'Prelims start early on the app feed: every bout carries its scheduled round count, and ScoreHub tracks the round clock and the official scorecards through to decision.',
  ],
  19: [
    'Baku\u2019s wall-lined straights funnel into a 1.9-second braking zone at the castle section, so drivers who miss Friday\u2019s practice runs arrive on Sunday with no map of the limit.',
    'Teams have learned the hard way that fresh brake pads over the kerbs at turn 15 are how laps end early; mileage in FP1 is worth more here than outright pace.',
    'The session times are posted on the race-weekend feed \u2014 practice, qualifying and the grand prix \u2014 with local start times and broadcast notes.',
  ],
};

/** Full on-site paragraphs for a seeded demo article, if it has any. */
export function seedArticleBody(id: number): string[] | undefined {
  return SEED_ARTICLE_BODIES[id];
}

const LEAGUE_CODE_SPORTS: Record<string, Exclude<Sport, 'all'>> = {
  EPL: 'soccer',
  LaLiga: 'soccer',
  Bundesliga: 'soccer',
  SerieA: 'soccer',
  Ligue1: 'soccer',
  UCL: 'soccer',
  NBA: 'basketball',
  NFL: 'football',
  MLB: 'baseball',
  NHL: 'hockey',
  PGA: 'golf',
  LPGA: 'golf',
  UFC: 'mma',
  F1: 'motorsport',
};

/**
 * Which sport an article belongs to, from its league code (live ESPN items)
 * or its sport-level category (seed items). Null when it cannot be told.
 */
export function articleSport(article: NewsArticle): Exclude<Sport, 'all'> | null {
  if (article.leagueCode && LEAGUE_CODE_SPORTS[article.leagueCode]) {
    return LEAGUE_CODE_SPORTS[article.leagueCode];
  }
  switch ((article.category || '').toLowerCase()) {
    case 'nfl':
      return 'football';
    case 'nba':
      return 'basketball';
    case 'soccer':
      return 'soccer';
    case 'mlb':
      return 'baseball';
    case 'tennis':
      return 'tennis';
    case 'nhl':
      return 'hockey';
    case 'golf':
    case 'pga':
    case 'lpga':
      return 'golf';
    case 'mma':
    case 'ufc':
      return 'mma';
    case 'f1':
    case 'racing':
    case 'formula 1':
      return 'motorsport';
    default:
      return null;
  }
}

/**
 * On-site reader URL for an article. The sport hint lets the reader fetch just
 * that sport's feed instead of every league ScoreHub follows.
 */
export function articleReaderPath(article: NewsArticle): string {
  const sport = articleSport(article);
  return sport ? `/sports-news/${article.id}?sport=${sport}` : `/sports-news/${article.id}`;
}

/** Canonical path of the Match Centre page for a match id. */
export function matchPath(id: number | string): string {
  return `/match/${id}`;
}
