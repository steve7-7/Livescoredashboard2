// ESPN public scoreboard client — the app's primary live-matches feed.
//
// Fetches through the same-origin server proxy for the keyless endpoint:
//
//   https://site.api.espn.com/apis/site/v2/sports/{sport}/{league}/scoreboard
//
// once per configured league, and normalizes every event (live, scheduled and
// final) into the app's LiveMatch shape. Unlike the quota-limited RapidAPI
// feeds behind the Supabase edge function, ESPN can be polled freely, so this
// sits FIRST in the ScoreSimulator/useMatches chains and the edge feeds are
// the backup, not the other way round.
//
// Coverage: 169 soccer competitions — domestic leagues, national cups,
// continental tournaments, UEFA/FIFA qualifying rounds, youth & Olympic
// slates, women's leagues/cups and growth-market boards — plus the NFL,
// NCAA football, NBA, WNBA, NCAA basketball, MLB, the NHL with its two NCAA
// hockey boards, the ATP/WTA tours, PGA/LPGA golf, UFC and Formula 1
// (184 scoreboards). Slugs come from
// the live core league registry
// crossed with the Public-ESPN-API docs, so the odd dormant slug may
// answer 404 — that is absorbed by the per-league failure handling below.
// Tennis is the odd shape on the wire: an event is a whole tournament whose
// daily matches nest under groupings[].competitions[] and whose competitors
// are athletes, not teams — competitionsOf flattens the matches and readSide
// resolves the athlete side, so every board normalizes into the same rows.
// Golf/MMA/F1 are flatter variants of the same trick: one event, several
// direct competitions[] (sessions, fights, rounds) flattened by
// competitionsOf into one row each.
//
// `fetchEspnMatches` serves the live-scores feed (live + imminent + recent).
// `fetchEspnUpcomingMatches` serves the Upcoming Fixtures section: it replays
// the same scoreboards with explicit `dates` for the next few days and keeps
// scheduled events only.
//
// Every match carries its ESPN event id + league slug, so the MatchCentre's
// summary panel can pull commentary/boxscore stats directly without the fuzzy
// scoreboard resolve.

import { bestCrestFor, pickCrest, rememberCrest } from './teamCrest';
import { LiveMatch, MatchStatus, Sport, UpcomingMatch } from '@/app/data/sportsData';
import { publishedEspnBroadcast } from '@/app/services/espnBroadcast';
import { formatKickoffTime } from '@/app/services/matchTime';

export interface EspnMatchLeague {
  /** ESPN sport-path slug, e.g. "soccer/eng.1". */
  slug: string;
  /** App sport bucket the league's matches land in. */
  sport: Exclude<Sport, 'all'>;
  /** Fallback league name when the scoreboard omits leagues metadata. */
  label: string;
}

/**
 * Every league polled for matches. Failures are per-league, so a dead or
 * out-of-season league degrades to "no rows" instead of failing the feed.
 * Every slug below was verified against the live scoreboard endpoint.
 */
export const ESPN_MATCH_LEAGUES: EspnMatchLeague[] = [
  { slug: 'soccer/eng.1', sport: 'soccer', label: 'Premier League' },
  { slug: 'soccer/esp.1', sport: 'soccer', label: 'La Liga' },
  { slug: 'soccer/ger.1', sport: 'soccer', label: 'Bundesliga' },
  { slug: 'soccer/ita.1', sport: 'soccer', label: 'Serie A' },
  { slug: 'soccer/fra.1', sport: 'soccer', label: 'Ligue 1' },
  { slug: 'soccer/uefa.champions', sport: 'soccer', label: 'Champions League' },
  { slug: 'soccer/uefa.europa', sport: 'soccer', label: 'Europa League' },
  { slug: 'soccer/uefa.europa.conf', sport: 'soccer', label: 'Conference League' },
  { slug: 'soccer/ned.1', sport: 'soccer', label: 'Eredivisie' },
  { slug: 'soccer/por.1', sport: 'soccer', label: 'Primeira Liga' },
  { slug: 'soccer/sco.1', sport: 'soccer', label: 'Scottish Premiership' },
  { slug: 'soccer/bel.1', sport: 'soccer', label: 'Belgian Pro League' },
  { slug: 'soccer/tur.1', sport: 'soccer', label: 'Turkish Süper Lig' },
  { slug: 'soccer/usa.1', sport: 'soccer', label: 'MLS' },
  { slug: 'soccer/mex.1', sport: 'soccer', label: 'Liga MX' },
  { slug: 'soccer/bra.1', sport: 'soccer', label: 'Brasileirão' },
  { slug: 'soccer/arg.1', sport: 'soccer', label: 'Argentine Liga Profesional' },
  { slug: 'soccer/jpn.1', sport: 'soccer', label: 'Japanese J1 League' },
  { slug: 'soccer/aus.1', sport: 'soccer', label: 'A-League Men' },
  { slug: 'soccer/rsa.1', sport: 'soccer', label: 'South African Premiership' },
  { slug: 'soccer/eng.2', sport: 'soccer', label: 'English Championship' },
  { slug: 'soccer/ksa.1', sport: 'soccer', label: 'Saudi Pro League' },
  { slug: 'soccer/aut.1', sport: 'soccer', label: 'Austrian Bundesliga' },
  { slug: 'soccer/den.1', sport: 'soccer', label: 'Danish Superliga' },
  { slug: 'soccer/gre.1', sport: 'soccer', label: 'Greek Super League' },
  { slug: 'soccer/col.1', sport: 'soccer', label: 'Colombian Primera A' },
  { slug: 'soccer/nor.1', sport: 'soccer', label: 'Norwegian Eliteserien' },
  { slug: 'soccer/eng.3', sport: 'soccer', label: 'English League One' },
  { slug: 'soccer/eng.4', sport: 'soccer', label: 'English League Two' },
  { slug: 'soccer/esp.2', sport: 'soccer', label: 'LaLiga 2' },
  { slug: 'soccer/ger.2', sport: 'soccer', label: '2. Bundesliga' },
  { slug: 'soccer/ita.2', sport: 'soccer', label: 'Italian Serie B' },
  { slug: 'soccer/fra.2', sport: 'soccer', label: 'French Ligue 2' },
  { slug: 'soccer/chi.1', sport: 'soccer', label: 'Chilean Primera División' },
  { slug: 'soccer/ecu.1', sport: 'soccer', label: 'LigaPro Ecuador' },
  { slug: 'soccer/uru.1', sport: 'soccer', label: 'Liga AUF Uruguaya' },
  { slug: 'soccer/per.1', sport: 'soccer', label: 'Peruvian Liga 1' },
  { slug: 'soccer/par.1', sport: 'soccer', label: 'Paraguayan Primera División' },
  { slug: 'soccer/ven.1', sport: 'soccer', label: 'Venezuelan Liga FUTVE' },
  { slug: 'soccer/chn.1', sport: 'soccer', label: 'Chinese Super League' },
  { slug: 'soccer/eng.w.1', sport: 'soccer', label: "Women's Super League" },
  { slug: 'soccer/conmebol.libertadores', sport: 'soccer', label: 'Copa Libertadores' },
  { slug: 'soccer/conmebol.sudamericana', sport: 'soccer', label: 'Copa Sudamericana' },

  // ── National cups & super cups ──────────────────────────────────────────
  // Single-match slates: off-season boards answer empty and contribute no
  // rows (per-league failure sets `hasData:false`), so they cost nothing when
  // dormant and appear automatically when silverware is at stake.
  { slug: 'soccer/eng.fa', sport: 'soccer', label: 'FA Cup' },
  { slug: 'soccer/eng.league_cup', sport: 'soccer', label: 'EFL Cup' },
  { slug: 'soccer/eng.charity', sport: 'soccer', label: 'Community Shield' },
  { slug: 'soccer/esp.copa_del_rey', sport: 'soccer', label: 'Copa del Rey' },
  { slug: 'soccer/esp.super_cup', sport: 'soccer', label: 'Supercopa de España' },
  { slug: 'soccer/ger.dfb_pokal', sport: 'soccer', label: 'DFB-Pokal' },
  { slug: 'soccer/ita.coppa_italia', sport: 'soccer', label: 'Coppa Italia' },
  { slug: 'soccer/fra.coupe_de_france', sport: 'soccer', label: 'Coupe de France' },
  { slug: 'soccer/por.taca.portugal', sport: 'soccer', label: 'Taça de Portugal' },
  { slug: 'soccer/ned.cup', sport: 'soccer', label: 'KNVB Beker' },
  { slug: 'soccer/bra.copa_do_brazil', sport: 'soccer', label: 'Copa do Brasil' },
  { slug: 'soccer/arg.copa', sport: 'soccer', label: 'Copa Argentina' },
  { slug: 'soccer/usa.open', sport: 'soccer', label: 'U.S. Open Cup' },
  { slug: 'soccer/ksa.kings.cup', sport: 'soccer', label: "King's Cup" },
  { slug: 'soccer/mex.supercopa', sport: 'soccer', label: 'Supercopa MX' },
  { slug: 'soccer/ger.super_cup', sport: 'soccer', label: 'German Supercup' },
  { slug: 'soccer/ita.super_cup', sport: 'soccer', label: 'Supercoppa Italiana' },
  { slug: 'soccer/fra.super_cup', sport: 'soccer', label: 'Trophée des Champions' },

  // ── Second tiers & growth leagues ────────────────────────────────────────
  { slug: 'soccer/bra.2', sport: 'soccer', label: 'Brasileirão Série B' },
  { slug: 'soccer/ned.2', sport: 'soccer', label: 'Dutch Eerste Divisie' },
  { slug: 'soccer/eng.5', sport: 'soccer', label: 'English National League' },
  { slug: 'soccer/bol.1', sport: 'soccer', label: 'Bolivian Liga Profesional' },
  { slug: 'soccer/irl.1', sport: 'soccer', label: 'League of Ireland Premier' },
  { slug: 'soccer/cyp.1', sport: 'soccer', label: 'Cypriot First Division' },
  { slug: 'soccer/rus.1', sport: 'soccer', label: 'Russian Premier League' },
  { slug: 'soccer/ind.1', sport: 'soccer', label: 'Indian Super League' },
  { slug: 'soccer/tha.1', sport: 'soccer', label: 'Thai League 1' },
  { slug: 'soccer/mys.1', sport: 'soccer', label: 'Malaysian Super League' },
  { slug: 'soccer/sgp.1', sport: 'soccer', label: 'Singapore Premier League' },
  { slug: 'soccer/usa.nwsl', sport: 'soccer', label: 'NWSL' },
  { slug: 'soccer/mex.2', sport: 'soccer', label: 'Liga de Expansión MX' },
  // Verified live 2026-09-25 while auditing the coverage list: ESPN carries
  // the Finnish 1. Division (Ykkösliiga) but none of its neighbours
  // (fin.3–fin.7, swe.3+, nor.4, ger.3/ger.4, pol.4+ all 400 on the
  // scoreboard endpoint), so this is the only one of that batch that exists.
  { slug: 'soccer/fin.2', sport: 'soccer', label: 'Finnish 1. Division (Ykkösliiga)' },

  // ── Continental club tournaments (UEFA cups + CONMEBOL cups already sit at
  //    the top of this list) ────────────────────────────────────────────────
  { slug: 'soccer/afc.champions', sport: 'soccer', label: 'AFC Champions League Elite' },
  { slug: 'soccer/afc.cup', sport: 'soccer', label: 'AFC Champions League Two' },
  { slug: 'soccer/concacaf.champions', sport: 'soccer', label: 'CONCACAF Champions Cup' },
  { slug: 'soccer/caf.champions', sport: 'soccer', label: 'CAF Champions League' },
  { slug: 'soccer/caf.confed', sport: 'soccer', label: 'CAF Confederation Cup' },
  { slug: 'soccer/concacaf.leagues.cup', sport: 'soccer', label: 'Leagues Cup' },

  // ── International tournaments & qualifiers ────────────────────────────────
  // Off-season boards are empty slates — they appear only when games are
  // scheduled or played (World Cup, Club World Cup, qualifying windows).
  { slug: 'soccer/fifa.world', sport: 'soccer', label: 'FIFA World Cup' },
  { slug: 'soccer/fifa.wwc', sport: 'soccer', label: 'FIFA Women\'s World Cup' },
  { slug: 'soccer/fifa.cwc', sport: 'soccer', label: 'FIFA Club World Cup' },
  { slug: 'soccer/fifa.worldq', sport: 'soccer', label: 'World Cup Qualifying' },
  { slug: 'soccer/fifa.friendly', sport: 'soccer', label: 'International Friendlies' },
  { slug: 'soccer/club.friendly', sport: 'soccer', label: 'Club Friendlies' },
  { slug: 'soccer/uefa.nations', sport: 'soccer', label: 'UEFA Nations League' },
  { slug: 'soccer/uefa.super_cup', sport: 'soccer', label: 'UEFA Super Cup' },
  { slug: 'soccer/uefa.wchampions', sport: 'soccer', label: "UEFA Women's Champions League" },
  { slug: 'soccer/uefa.euro', sport: 'soccer', label: 'UEFA European Championship' },
  { slug: 'soccer/conmebol.america', sport: 'soccer', label: 'Copa América' },
  { slug: 'soccer/concacaf.gold', sport: 'soccer', label: 'CONCACAF Gold Cup' },
  { slug: 'soccer/caf.nations', sport: 'soccer', label: 'Africa Cup of Nations' },
  { slug: 'soccer/afc.asian.cup', sport: 'soccer', label: 'AFC Asian Cup' },
  { slug: 'soccer/usa.usl.1', sport: 'soccer', label: 'USL Championship' },

  // ── UEFA qualifying rounds, youth & women's tournaments ─────────────────
  // The qualifying slugs fill the Jul/Aug gap when the main UCL/UEL/UECL
  // boards are empty but hundreds of first-round ties are being played.
  { slug: 'soccer/uefa.champions_qual', sport: 'soccer', label: 'UEFA Champions League Qualifying' },
  { slug: 'soccer/uefa.europa_qual', sport: 'soccer', label: 'UEFA Europa League Qualifying' },
  { slug: 'soccer/uefa.europa.conf_qual', sport: 'soccer', label: 'UEFA Conference League Qualifying' },
  { slug: 'soccer/uefa.euroq', sport: 'soccer', label: 'Euro Qualifying' },
  { slug: 'soccer/uefa.weuro', sport: 'soccer', label: "UEFA Women's European Championship" },
  { slug: 'soccer/uefa.w.nations', sport: 'soccer', label: "UEFA Women's Nations League" },
  { slug: 'soccer/uefa.euro_u21', sport: 'soccer', label: 'UEFA European Under-21 Championship' },
  { slug: 'soccer/uefa.euro_u21_qual', sport: 'soccer', label: 'UEFA European Under-21 Championship Qualifying' },
  { slug: 'soccer/uefa.euro.u19', sport: 'soccer', label: 'UEFA European Under-19 Championship' },

  // ── FIFA global: age-group, Olympic, intercontinental & women's ──────────
  { slug: 'soccer/fifa.world.u20', sport: 'soccer', label: 'FIFA U-20 World Cup' },
  { slug: 'soccer/fifa.world.u17', sport: 'soccer', label: 'FIFA U-17 World Cup' },
  { slug: 'soccer/fifa.wworld.u17', sport: 'soccer', label: "FIFA U-17 Women's World Cup" },
  { slug: 'soccer/fifa.olympics', sport: 'soccer', label: "Men's Olympic Football Tournament" },
  { slug: 'soccer/fifa.w.olympics', sport: 'soccer', label: "Women's Olympic Football Tournament" },
  { slug: 'soccer/fifa.intercontinental_cup', sport: 'soccer', label: 'FIFA Intercontinental Cup' },
  { slug: 'soccer/fifa.w.champions_cup', sport: 'soccer', label: "FIFA Women's Champions Cup" },
  { slug: 'soccer/fifa.shebelieves', sport: 'soccer', label: 'SheBelieves Cup' },
  { slug: 'soccer/fifa.friendly.w', sport: 'soccer', label: "Women's International Friendly" },
  { slug: 'soccer/fifa.friendly_u21', sport: 'soccer', label: 'Under-21 International Friendly' },
  { slug: 'soccer/fifa.u20.friendly', sport: 'soccer', label: 'International U20 Friendly' },
  // Confederation-specific World Cup qualifying boards — the generic
  // fifa.worldq aggregate misses rows in some windows, so each zone is
  // polled separately.
  { slug: 'soccer/fifa.worldq.uefa', sport: 'soccer', label: 'WC Qualifying UEFA' },
  { slug: 'soccer/fifa.worldq.caf', sport: 'soccer', label: 'WC Qualifying CAF' },
  { slug: 'soccer/fifa.worldq.afc', sport: 'soccer', label: 'WC Qualifying AFC' },
  { slug: 'soccer/fifa.worldq.concacaf', sport: 'soccer', label: 'WC Qualifying Concacaf' },
  { slug: 'soccer/fifa.worldq.conmebol', sport: 'soccer', label: 'WC Qualifying CONMEBOL' },
  { slug: 'soccer/fifa.worldq.ofc', sport: 'soccer', label: 'WC Qualifying OFC' },
  { slug: 'soccer/fifa.wwcq.ply', sport: 'soccer', label: "Women's WC Qualifying Playoff" },
  { slug: 'soccer/fifa.wworldq.uefa', sport: 'soccer', label: "Women's WC Qualifying UEFA" },

  // ── England: EFL & women's cups ───────────────────────────────────────────
  { slug: 'soccer/eng.trophy', sport: 'soccer', label: 'EFL Trophy' },
  { slug: 'soccer/eng.asia_trophy', sport: 'soccer', label: 'Premier League Asia Trophy' },
  { slug: 'soccer/eng.w.fa', sport: 'soccer', label: "Women's FA Cup" },
  { slug: 'soccer/eng.w.charity', sport: 'soccer', label: "Women's FA Community Shield" },

  // ── Iberia & France: women's leagues & trophies ──────────────────────────
  { slug: 'soccer/esp.w.1', sport: 'soccer', label: 'Liga F' },
  { slug: 'soccer/esp.copa_de_la_reina', sport: 'soccer', label: 'Copa de la Reina' },
  { slug: 'soccer/esp.joan_gamper', sport: 'soccer', label: 'Trofeo Joan Gamper' },
  { slug: 'soccer/fra.w.1', sport: 'soccer', label: 'French Première Ligue' },

  // ── Netherlands & Scotland: lower tiers & domestic cups ──────────────────
  { slug: 'soccer/ned.3', sport: 'soccer', label: 'Dutch Tweede Divisie' },
  { slug: 'soccer/ned.supercup', sport: 'soccer', label: 'Johan Cruyff Schaal' },
  { slug: 'soccer/ned.w.1', sport: 'soccer', label: 'Dutch Vrouwen Eredivisie' },
  { slug: 'soccer/ned.w.knvb_cup', sport: 'soccer', label: "Dutch Women's KNVB Beker" },
  { slug: 'soccer/sco.2', sport: 'soccer', label: 'Scottish Championship' },
  { slug: 'soccer/sco.3', sport: 'soccer', label: 'Scottish League One' },
  { slug: 'soccer/sco.4', sport: 'soccer', label: 'Scottish League Two' },
  { slug: 'soccer/sco.tennents', sport: 'soccer', label: 'Scottish Cup' },
  { slug: 'soccer/sco.cis', sport: 'soccer', label: 'Scottish League Cup' },
  { slug: 'soccer/sco.challenge', sport: 'soccer', label: 'Scottish League Challenge Cup' },

  // ── CONMEBOL & CONCACAF depth ─────────────────────────────────────────────
  { slug: 'soccer/conmebol.recopa', sport: 'soccer', label: 'CONMEBOL Recopa' },
  { slug: 'soccer/conmebol.america_qual', sport: 'soccer', label: 'Copa América Qualifying' },
  { slug: 'soccer/conmebol.america.femenina', sport: 'soccer', label: 'Copa América Femenina' },
  { slug: 'soccer/global.finalissima', sport: 'soccer', label: 'Finalissima' },
  { slug: 'soccer/concacaf.nations.league', sport: 'soccer', label: 'CONCACAF Nations League' },
  { slug: 'soccer/concacaf.w.gold', sport: 'soccer', label: 'CONCACAF W Gold Cup' },
  { slug: 'soccer/concacaf.w.champions_cup', sport: 'soccer', label: 'CONCACAF W Champions Cup' },
  { slug: 'soccer/campeones.cup', sport: 'soccer', label: 'Campeones Cup' },
  { slug: 'soccer/mex.campeon', sport: 'soccer', label: 'Campeón de Campeones' },

  // ── USA & Canada: lower tiers, college, women's cups ──────────────────────
  { slug: 'soccer/usa.usl.l1', sport: 'soccer', label: 'USL League One' },
  { slug: 'soccer/usa.w.usl.1', sport: 'soccer', label: 'USL Super League' },
  { slug: 'soccer/usa.ncaa.m.1', sport: 'soccer', label: "NCAA Men's Soccer" },
  { slug: 'soccer/usa.ncaa.w.1', sport: 'soccer', label: "NCAA Women's Soccer" },
  { slug: 'soccer/usa.nwsl.cup', sport: 'soccer', label: 'NWSL Challenge Cup' },
  { slug: 'soccer/usa.nwsl.summer.cup', sport: 'soccer', label: 'NWSL Summer Cup' },
  { slug: 'soccer/can.w.nsl', sport: 'soccer', label: 'Northern Super League (Canada)' },

  // ── Growth markets & Africa ───────────────────────────────────────────────
  { slug: 'soccer/swe.1', sport: 'soccer', label: 'Swedish Allsvenskan' },
  { slug: 'soccer/nga.1', sport: 'soccer', label: 'Nigerian Professional League' },
  { slug: 'soccer/gha.1', sport: 'soccer', label: 'Ghanaian Premier League' },
  { slug: 'soccer/idn.1', sport: 'soccer', label: 'Indonesian Super League' },
  { slug: 'soccer/aus.w.1', sport: 'soccer', label: 'A-League Women' },
  { slug: 'soccer/caf.nations_qual', sport: 'soccer', label: 'Africa Cup of Nations Qualifying' },

  // ── German promotion/relegation playoffs & misc friendly slates ──────────
  // The playoff slugs only light up in May; the friendly slugs sit empty
  // outside pre-season, like every other dormant board on this list.
  { slug: 'soccer/ger.playoff.relegation', sport: 'soccer', label: 'Bundesliga Relegation' },
  { slug: 'soccer/ger.2.promotion.relegation', sport: 'soccer', label: '2. Bundesliga Relegation' },
  { slug: 'soccer/nonfifa', sport: 'soccer', label: 'Non-FIFA Friendly' },
  { slug: 'soccer/friendly.emirates_cup', sport: 'soccer', label: 'Emirates Cup' },
  { slug: 'soccer/global.champs_cup', sport: 'soccer', label: 'International Champions Cup' },
  { slug: 'soccer/generic.ussf', sport: 'soccer', label: 'U.S. Soccer Games' },

  { slug: 'basketball/nba', sport: 'basketball', label: 'NBA' },
  { slug: 'basketball/wnba', sport: 'basketball', label: 'WNBA' },
  { slug: 'basketball/nba-development', sport: 'basketball', label: 'NBA G League' },
  { slug: 'basketball/nba-summer-las-vegas', sport: 'basketball', label: 'NBA Summer League (Las Vegas)' },
  { slug: 'basketball/nba-summer-california', sport: 'basketball', label: 'NBA California Classic' },
  { slug: 'basketball/nba-summer-sacramento', sport: 'basketball', label: 'NBA Summer League (Sacramento)' },
  { slug: 'basketball/nba-summer-utah', sport: 'basketball', label: 'NBA Salt Lake City Summer League' },
  { slug: 'basketball/nba-summer-orlando', sport: 'basketball', label: 'NBA Orlando Summer League' },
  { slug: 'basketball/nba-summer-golden-state', sport: 'basketball', label: 'NBA Summer League (Golden State)' },
  // Off-season until Nov 2026: contributes no rows until tip-off, then
  // activates automatically (far-future fixtures never reach the feed).
  { slug: 'basketball/mens-college-basketball', sport: 'basketball', label: "NCAA Men's Basketball" },
  { slug: 'basketball/womens-college-basketball', sport: 'basketball', label: "NCAA Women's Basketball" },
  { slug: 'basketball/nbl', sport: 'basketball', label: 'NBL (Australia/New Zealand)' },
  { slug: 'basketball/fiba', sport: 'basketball', label: 'FIBA World Cup' },
  { slug: 'basketball/mens-olympics-basketball', sport: 'basketball', label: "Men's Olympic Basketball" },
  { slug: 'basketball/womens-olympics-basketball', sport: 'basketball', label: "Women's Olympic Basketball" },
  { slug: 'football/nfl', sport: 'football', label: 'NFL' },
  { slug: 'football/college-football', sport: 'football', label: 'College Football' },
  { slug: 'baseball/mlb', sport: 'baseball', label: 'MLB' },
  { slug: 'hockey/nhl', sport: 'hockey', label: 'NHL' },

  // ── NCAA ice hockey — same site-api shape as the NHL (periods/clock).
  //    Boards probed live 2026-09-24; the women's season already plays in
  //    September, the men's opens in October, so the off-season stretch
  //    simply answers empty until then. AHL/KHL/SHL/ECHL are dead slugs on
  //    this API (400) and stay out.
  { slug: 'hockey/mens-college-hockey', sport: 'hockey', label: "NCAA Men's Hockey" },
  { slug: 'hockey/womens-college-hockey', sport: 'hockey', label: "NCAA Women's Hockey" },

  // ── Tennis — tournament-shaped events (matches nested under
  //    groupings[].competitions[]) flattened by competitionsOf, athlete
  //    competitors handled by readSide. ATP/WTA boards carry a full day of
  //    matches at once; off-season boards answer empty.
  { slug: 'tennis/atp', sport: 'tennis', label: 'ATP' },
  { slug: 'tennis/wta', sport: 'tennis', label: 'WTA' },

  // ── Golf, MMA and F1 — one event, many competitions. A golf event is a
  //    tournament (team sessions like the Presidents Cup carry scored team
  //    competitors; individual rounds often answer without competitors and
  //    surface as "tournament · Leaderboard" rows), a UFC event is a whole
  //    card of athlete-vs-athlete fights scored by winner flags, and an F1
  //    event is a race weekend whose competitions are the sessions. All
  //    three are flattened by competitionsOf; see the converter comments.
  //    Boards probed live 2026-09-24; list-calendar, so off-season days
  //    answer empty.
  { slug: 'golf/pga', sport: 'golf', label: 'PGA Tour' },
  { slug: 'golf/lpga', sport: 'golf', label: 'LPGA Tour' },
  { slug: 'mma/ufc', sport: 'mma', label: 'UFC' },
  { slug: 'racing/f1', sport: 'motorsport', label: 'Formula 1' },
];

const SCOREBOARD_ENDPOINT = '/api/matches/scoreboard';
const CACHE_TTL_MS = 60_000;
const EMPTY_TTL_MS = 30_000;
/**
 * Backstop cap for one feed pull. Allocation is fair-share (see
 * `applyFeedWindow`): every league keeps its best rows first, so a busy
 * slate can never truncate whole sports out of the board — the failure that
 * made F1/UFC/hockey pages fall back to demo on peak weekends.
 */
const TOTAL_LIMIT = 400;
/** Rows each league keeps before the leftover slots fill globally. */
const PER_LEAGUE_FLOOR = 12;
/** Per-scoreboard request budget — one blackholed league can't hang the fan-out. */
const LEAGUE_FETCH_TIMEOUT_MS = 10_000;
/** Fixtures change rarely, so the upcoming feed caches far longer. */
const UPCOMING_TTL_MS = 10 * 60_000;
const UPCOMING_EMPTY_TTL_MS = 5 * 60_000;
const UPCOMING_LIMIT = 60;
const UPCOMING_DAYS_AHEAD = 3;
/**
 * Scheduled matches further out than this are dropped from the live feed.
 * Off-season and list-calendar leagues (UECL, A-League, …) answer the
 * default slate with fixtures weeks away — those belong to the Upcoming
 * Fixtures section, not Live Scores.
 */
const SCHEDULED_HORIZON_DAYS = 7;
/**
 * ESPN sometimes pins a stale final on a scoreboard whose coverage has moved
 * on (sui.1 served a year-old final with no newer events). Finals older than
 * this never reach the live feed; finals without a kickoff can't be judged,
 * so they are kept.
 */
const FINALS_HORIZON_DAYS = 7;

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object';
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function asText(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

/** ESPN mixes numeric and stringified numbers across endpoints and seasons. */
function asNumber(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'string' && v.trim() !== '') {
    const parsed = Number(v);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

/**
 * Period-by-period scores from a competitor's `linescores` (basketball boards
 * send one entry per quarter, extra entries for overtime). ESPN emits entries
 * for periods that have not been played with a missing value, so the parse
 * stops at the first gap instead of shifting later quarters into earlier ones.
 */
function readLinescores(raw: Record<string, unknown>): number[] | undefined {
  const out: number[] = [];
  for (const entry of asArray(raw.linescores)) {
    if (!isRecord(entry)) break;
    const value = asNumber(entry.value);
    if (value === undefined) break;
    out.push(value);
  }
  return out.length > 0 ? out : undefined;
}

function hashId(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/**
 * Club logo URL from an ESPN team object (`logos[]` or `logo`).
 *
 * Delegates to `pickCrest` rather than reading `logos[0]`: the scoreboard, the
 * teams directory and the summary each order a club's variants differently, so
 * first-wins painted the same team with a different file on every surface.
 * Resolved urls are remembered per club name, which is what keeps a crest on
 * screen through a later ESPN failure.
 */
function teamLogoOf(team: Record<string, unknown>, name?: string): string | undefined {
  const logo = pickCrest(team.logos, team.logo);
  if (logo && name) rememberCrest(name, logo);
  return logo;
}

interface SideInfo {
  name: string;
  abbr: string;
  score: number;
  color: string;
  logo?: string;
  /** First record summary the competitor carries, e.g. an MMA fighter's
   *  pro record "15-7-0" or an NBA team's "35-18". */
  record?: string;
  /** Quarter-by-quarter scores when the board ships them (basketball). */
  periods?: number[];
  /** Recent results, newest last ("WWLWW"). Only some boards ship it. */
  form?: string;
}

/**
 * Recent-results run from the competitor's `form` field ("WWLWW"). Boards
 * that never ship one leave it undefined; anything that is not a short run of
 * W/L letters is ignored rather than rendered raw.
 */
function readForm(raw: Record<string, unknown>): string | undefined {
  const value = asText(raw.form).toUpperCase();
  return /^[WL]{3,10}$/.test(value) ? value : undefined;
}

function readSide(raw: Record<string, unknown>, fallbackName: string): SideInfo {
  // Team competitors carry a `team` object; individual-sport competitors
  // (tennis athletes on ATP/WTA boards) carry an `athlete` instead — name
  // from the athlete, last name abbreviated, and the country flag as badge.
  const team = isRecord(raw.team) ? raw.team : null;
  const athlete = team ? null : isRecord(raw.athlete) ? raw.athlete : null;
  const name =
    asText(
      team?.displayName ??
        team?.shortDisplayName ??
        team?.name ??
        athlete?.displayName ??
        athlete?.shortName,
    ) || fallbackName;
  const parsed = parseInt(asText(raw.score ?? '0'), 10);
  const colorValue = asText(team?.color);
  const lastName = asText(athlete?.fullName).trim().split(/\s+/).pop() ?? '';
  const flag = athlete && isRecord(athlete.flag) ? asText(athlete.flag.href) : '';
  // MMA competitors (and some individual sports) carry `records[]` —
  // [{ type: {name:'PRO'}, summary: '15-7-0' }]. Take the first summary.
  const recordSummary = asArray(raw.records)
    .map((r) => (isRecord(r) ? asText(r.summary) : ''))
    .find((s) => s.length > 0);
  return {
    name,
    abbr:
      asText(team?.abbreviation) ||
      (lastName || name).slice(0, 3).toUpperCase() ||
      'N/A',
    score: Number.isFinite(parsed) ? parsed : 0,
    color: colorValue ? `#${colorValue}` : '#64748B',
    logo: team ? teamLogoOf(team, name) : flag || undefined,
    record: recordSummary || undefined,
    periods: readLinescores(raw),
    form: readForm(raw),
  };
}

interface CompetitionView {
  /** The competition (single match) object the row is built from. */
  comp: Record<string, unknown>;
  /**
   * ESPN event id for MatchCentre summary lookups. Team sports use the
   * event itself; matches nested inside a tournament event pass null so the
   * summary panel skips a tournament-level payload that would mix fixtures.
   */
  espnEventId: string | null;
  /** Identity seed — tournament event id or `eventId:competitionId`. */
  rowKey: string;
}

/**
 * Competition (match) views of a scoreboard event. Team sports answer with a
 * flat `competitions[]` and only the first entry is rendered. Tennis events
 * are whole tournaments: each day's matches nest under
 * `groupings[].competitions[]`, so every one becomes its own row. Golf, MMA
 * and F1 keep their many competitions on the event directly (fights,
 * sessions, rounds) — for those every entry becomes a row too, still labelled
 * with the parent event id so MatchCentre can pull the card/weekend summary.
 */
function competitionsOf(
  rawEvent: Record<string, unknown>,
  sport: Exclude<Sport, 'all'>,
): CompetitionView[] {
  const eventId = rawEvent.id != null ? String(rawEvent.id) : '';
  const direct = asArray(rawEvent.competitions).filter(isRecord);
  if (eventId && direct.length > 0) {
    if (sport === 'golf' || sport === 'mma' || sport === 'motorsport') {
      return direct.map((comp, i) => {
        const compId = comp.id != null ? String(comp.id) : String(i);
        return { comp, espnEventId: eventId, rowKey: `${eventId}:${compId}` };
      });
    }
    return [{ comp: direct[0], espnEventId: eventId, rowKey: eventId }];
  }
  const out: CompetitionView[] = [];
  for (const grouping of asArray(rawEvent.groupings)) {
    if (!isRecord(grouping)) continue;
    for (const comp of asArray(grouping.competitions)) {
      if (!isRecord(comp)) continue;
      const compId = comp.id != null ? String(comp.id) : '';
      if (!compId) continue;
      out.push({ comp, espnEventId: null, rowKey: `${eventId}:${compId}` });
    }
  }
  return out;
}

/**
 * Both sides of a row from one competition. Match-shaped competitions carry
 * two team/athlete competitors, handled by readSide. Session-shaped ones —
 * an F1 running segment, a golf round the board lists without embedded
 * matchups — carry none: the event name becomes the "home" side and the
 * session or round label plays the "away" role, so the row still reads as
 * "Bahrain Grand Prix · Qualifying". Returns null only when neither shape
 * applies (team boards with malformed payloads).
 */
function resolveSides(
  compRaw: Record<string, unknown>,
  rawEvent: Record<string, unknown>,
  league: EspnMatchLeague,
): { home: SideInfo; away: SideInfo } | null {
  const competitors = asArray(compRaw.competitors).filter(isRecord);
  const homeRaw =
    competitors.find((c) => c.homeAway === 'home') ?? competitors[0];
  const awayRaw =
    competitors.find((c) => c.homeAway === 'away') ?? competitors[1];
  if (homeRaw && awayRaw) {
    const home = readSide(homeRaw, 'Home');
    const away = readSide(awayRaw, 'Away');
    if (league.sport === 'mma') {
      // Fights end with a winner flag, never a running score: render the
      // verdict as 1–0 (both 0 for the rare no-winner draw).
      home.score = homeRaw.winner === true ? 1 : 0;
      away.score = awayRaw.winner === true ? 1 : 0;
    }
    return { home, away };
  }
  if (league.sport === 'golf' || league.sport === 'motorsport') {
    const name =
      asText(rawEvent.name) ||
      asText(rawEvent.shortName) ||
      league.label;
    const typeRec = isRecord(compRaw.type) ? compRaw.type : {};
    const phase =
      asText(typeRec.abbreviation) ||
      asText(typeRec.description) ||
      (league.sport === 'golf' ? 'Leaderboard' : 'Session');
    return {
      home: {
        name,
        abbr: name.slice(0, 3).toUpperCase() || 'N/A',
        score: 0,
        color: '#64748B',
      },
      away: {
        name: phase,
        abbr: phase.slice(0, 4).toUpperCase(),
        score: 0,
        color: '#94A3B8',
      },
    };
  }
  return null;
}

/**
 * One-line context the sport's scoreboard carries alongside the matchup:
 * the weight class on an MMA bout (its competition `type`), the rights-holder
 * list on an F1 session (`broadcasts[]`). Undefined when there is nothing
 * worth surfacing — most team sports.
 */
function competitionNote(
  sport: EspnMatchLeague['sport'],
  compRaw: Record<string, unknown>,
): string | undefined {
  if (sport === 'mma') {
    const typeRec = isRecord(compRaw.type) ? compRaw.type : {};
    return asText(typeRec.abbreviation) || asText(typeRec.description) || undefined;
  }
  if (sport === 'motorsport') {
    const names: string[] = [];
    for (const b of asArray(compRaw.broadcasts)) {
      if (!isRecord(b)) continue;
      const name =
        (Array.isArray(b.names) ? asText(b.names[0]) : '') || asText(b.text);
      if (name && !names.includes(name)) names.push(name);
    }
    return names.length > 0 ? names.join(' · ') : undefined;
  }
  return undefined;
}

/**
 * Normalize one ESPN scoreboard event into a LiveMatch. Returns null when the
 * event is missing the competition/competitor data a card needs — the caller
 * drops it rather than rendering a broken row.
 */
export function espnEventToLiveMatch(
  rawEvent: unknown,
  league: EspnMatchLeague,
  leagueName?: string,
  leagueLogo?: string,
): LiveMatch | null {
  return espnEventToLiveMatches(rawEvent, league, leagueName, leagueLogo)[0] ?? null;
}

/**
 * All LiveMatches an event yields: one for team sports, one per daily match
 * for tournament-shaped events (see competitionsOf).
 */
export function espnEventToLiveMatches(
  rawEvent: unknown,
  league: EspnMatchLeague,
  leagueName?: string,
  leagueLogo?: string,
): LiveMatch[] {
  if (!isRecord(rawEvent)) return [];
  const out: LiveMatch[] = [];
  for (const view of competitionsOf(rawEvent, league.sport)) {
    const match = buildLiveMatch(rawEvent, view, league, leagueName, leagueLogo);
    if (match) out.push(match);
  }
  return out;
}

function buildLiveMatch(
  rawEvent: Record<string, unknown>,
  view: CompetitionView,
  league: EspnMatchLeague,
  leagueName?: string,
  leagueLogo?: string,
): LiveMatch | null {
  const compRaw = view.comp;

  const sides = resolveSides(compRaw, rawEvent, league);
  if (!sides) return null;
  const { home, away } = sides;

  const statusRec = isRecord(compRaw.status) ? compRaw.status : {};
  const typeRec = isRecord(statusRec.type) ? statusRec.type : {};
  const state = asText(typeRec.state) || 'pre';
  const detail = asText(typeRec.detail);
  const shortDetail = asText(typeRec.shortDetail);
  const displayClock = asText(statusRec.displayClock);
  const period = typeof statusRec.period === 'number' ? statusRec.period : undefined;

  let status: MatchStatus =
    state === 'post' ? 'final' : state === 'in' ? 'live' : 'scheduled';
  if (
    status === 'live' &&
    /half\s*-?\s*time/i.test(`${detail} ${shortDetail} ${asText(typeRec.name)}`)
  ) {
    status = 'halftime';
  }

  const kickoffAt =
    asText(compRaw.date) ||
    (typeof rawEvent.date === 'string' ? rawEvent.date : undefined) ||
    undefined;

  let time: string;
  let minute: string | undefined;
  if (status === 'final') {
    time = 'FT';
  } else if (status === 'halftime') {
    time = 'HT';
  } else if (status === 'scheduled') {
    time = formatKickoffTime(kickoffAt) ?? shortDetail ?? detail ?? '';
  } else if (league.sport === 'soccer') {
    time = displayClock || shortDetail || detail || '';
    if (/^\d+'/.test(displayClock)) minute = displayClock;
  } else if (league.sport === 'basketball' || league.sport === 'football') {
    time =
      period != null && displayClock
        ? `Q${period} ${displayClock}`
        : displayClock || shortDetail || detail || '';
  } else if (league.sport === 'hockey') {
    // NHL: period + remaining clock ("P2 10:00"), falling back to ESPN's own
    // shortDetail ("1st 12:34") when either part is missing.
    time =
      period != null && displayClock
        ? `P${period} ${displayClock}`
        : shortDetail || displayClock || detail || '';
  } else if (league.sport === 'mma') {
    // Fights run by round with a countdown clock ("R3 1:57"); ESPN's own
    // shortDetail ("Round 3 of 5") covers rows missing either part.
    time =
      period != null && displayClock
        ? `R${period} ${displayClock}`
        : shortDetail || displayClock || detail || '';
  } else if (league.sport === 'tennis') {
    // In-progress tennis rows carry no clock — surface the current set
    // ("Set 2"); finals show FT and scheduled rows their kickoff time above.
    time = period != null && period > 0 ? `Set ${period}` : shortDetail || displayClock || '';
  } else {
    // Baseball: ESPN puts "Top 7th" / "Final/10" style labels in shortDetail.
    time = shortDetail || displayClock || detail || '';
  }

  const numericId = Number(view.rowKey);

  const match: LiveMatch = {
    id: Number.isFinite(numericId) ? numericId : hashId(view.rowKey),
    sport: league.sport,
    league: leagueName || league.label,
    homeTeam: home.name,
    awayTeam: away.name,
    homeScore: home.score,
    awayScore: away.score,
    time,
    status,
    minute,
    kickoffAt,
    venue: asText(isRecord(compRaw.venue) ? compRaw.venue.fullName : null) || undefined,
    broadcast: publishedEspnBroadcast(compRaw),
    homeColor: home.color,
    awayColor: away.color,
    homeAbbr: home.abbr,
    awayAbbr: away.abbr,
    // `bestCrestFor` keeps a remembered or registry crest when this board
    // omitted the artwork, so a crest never blinks out because one feed was
    // thin.
    homeLogo: bestCrestFor(home.name, home.logo),
    awayLogo: bestCrestFor(away.name, away.logo),
    leagueLogo,
    espnEventId: view.espnEventId ?? undefined,
    espnLeagueSlug: league.slug,
    note: competitionNote(league.sport, compRaw),
    homeRecord: home.record,
    awayRecord: away.record,
  };

  // Quarter linescores are basketball-only: the same `linescores` field exists
  // on other boards (baseball innings, hockey periods) but is not the shape
  // those pages render, so nothing is attached for them.
  if (league.sport === 'basketball') {
    if (home.periods) match.homePeriods = home.periods;
    if (away.periods) match.awayPeriods = away.periods;
    if (home.form) match.homeForm = home.form;
    if (away.form) match.awayForm = away.form;
  }

  return match;
}

const STATUS_RANK: Record<MatchStatus, number> = {
  live: 0,
  halftime: 1,
  scheduled: 2,
  final: 3,
};

function compareMatches(a: LiveMatch, b: LiveMatch): number {
  const rank = STATUS_RANK[a.status] - STATUS_RANK[b.status];
  if (rank !== 0) return rank;
  const aMs = a.kickoffAt ? new Date(a.kickoffAt).getTime() : NaN;
  const bMs = b.kickoffAt ? new Date(b.kickoffAt).getTime() : NaN;
  if (Number.isNaN(aMs) && Number.isNaN(bMs)) return a.league.localeCompare(b.league);
  if (Number.isNaN(aMs)) return 1;
  if (Number.isNaN(bMs)) return -1;
  // Finals: most recent first. Everything else: earliest kickoff first.
  return a.status === 'final' ? bMs - aMs : aMs - bMs;
}

function formatFixtureDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/**
 * Normalize one ESPN scoreboard event into an UpcomingMatch. Returns null for
 * anything already started or finished, and for fixtures without a kickoff —
 * a fixture with no date can be neither grouped nor sorted.
 */
export function espnEventToUpcomingMatch(
  rawEvent: unknown,
  league: EspnMatchLeague,
  leagueName?: string,
  leagueLogo?: string,
): UpcomingMatch | null {
  return espnEventToUpcomingMatches(rawEvent, league, leagueName, leagueLogo)[0] ?? null;
}

/** All scheduled fixtures an event yields (one per match for tournaments). */
export function espnEventToUpcomingMatches(
  rawEvent: unknown,
  league: EspnMatchLeague,
  leagueName?: string,
  leagueLogo?: string,
): UpcomingMatch[] {
  return espnUpcomingFixtureViews(rawEvent, league, leagueName, leagueLogo).map(
    (v) => v.fixture,
  );
}

/** @internal Fixtures plus their kickoff sort key (cross-day ordering). */
export function espnUpcomingFixtureViews(
  rawEvent: unknown,
  league: EspnMatchLeague,
  leagueName?: string,
  leagueLogo?: string,
): Array<{ fixture: UpcomingMatch; kickoffMs: number }> {
  if (!isRecord(rawEvent)) return [];
  const out: Array<{ fixture: UpcomingMatch; kickoffMs: number }> = [];
  for (const view of competitionsOf(rawEvent, league.sport)) {
    const item = buildUpcomingMatch(rawEvent, view, league, leagueName, leagueLogo);
    if (item) out.push(item);
  }
  return out;
}

function buildUpcomingMatch(
  rawEvent: Record<string, unknown>,
  view: CompetitionView,
  league: EspnMatchLeague,
  leagueName?: string,
  leagueLogo?: string,
): { fixture: UpcomingMatch; kickoffMs: number } | null {
  const compRaw = view.comp;

  const statusRec = isRecord(compRaw.status) ? compRaw.status : {};
  const typeRec = isRecord(statusRec.type) ? statusRec.type : {};
  if (asText(typeRec.state) !== 'pre') return null;

  // Tournament events span a whole week; the per-match date is authoritative.
  const kickoffAt =
    asText(compRaw.date) ||
    (typeof rawEvent.date === 'string' ? rawEvent.date : undefined) ||
    undefined;
  if (!kickoffAt || Number.isNaN(new Date(kickoffAt).getTime())) return null;

  const sides = resolveSides(compRaw, rawEvent, league);
  if (!sides) return null;
  const { home, away } = sides;

  const venueRec = isRecord(compRaw.venue) ? compRaw.venue : {};
  const venue = asText(venueRec.fullName) || undefined;

  const date = formatFixtureDate(kickoffAt);
  const time = formatKickoffTime(kickoffAt) ?? '';
  const numericId = Number(view.rowKey);

  const fixture: UpcomingMatch = {
    id: Number.isFinite(numericId) ? numericId : hashId(view.rowKey),
    sport: league.sport,
    league: leagueName || league.label,
    homeTeam: home.name,
    awayTeam: away.name,
    date,
    time,
    scheduledTime: `${date} at ${time}`,
    venue,
    broadcast: publishedEspnBroadcast(compRaw),
    homeAbbr: home.abbr,
    awayAbbr: away.abbr,
    // `bestCrestFor` keeps a remembered or registry crest when this board
    // omitted the artwork, so a crest never blinks out because one feed was
    // thin.
    homeLogo: bestCrestFor(home.name, home.logo),
    awayLogo: bestCrestFor(away.name, away.logo),
    leagueLogo,
    homeColor: home.color,
    awayColor: away.color,
    espnEventId: view.espnEventId ?? undefined,
    espnLeagueSlug: league.slug,
    note: competitionNote(league.sport, compRaw),
    homeRecord: home.record,
    awayRecord: away.record,
  };
  return { fixture, kickoffMs: new Date(kickoffAt).getTime() };
}

interface ScoreboardPayload {
  events: unknown[];
  leagueName: string;
  leagueLogo?: string;
}

/**
 * Fetch one league's scoreboard. Resolves null on HTTP failure or a
 * non-object body; a JSON parse error propagates to the caller's try/catch.
 */
async function fetchScoreboard(
  league: EspnMatchLeague,
  dates?: string,
): Promise<ScoreboardPayload | null> {
  const url = `${SCOREBOARD_ENDPOINT}?league=${league.slug}${dates ? `&dates=${dates}` : ''}`;
  // Every scoreboard call gets its OWN budget. A caller-side deadline must
  // never cancel this shared fan-out: one slow league (the list-calendar
  // scoreboards — NHL, UFC, F1 — carry whole-season calendars) has to be
  // free to finish late instead of taking the whole league's rows away.
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    credentials: 'omit',
    signal: AbortSignal.timeout(LEAGUE_FETCH_TIMEOUT_MS),
  });
  if (!res.ok) return null;
  const data: unknown = await res.json();
  if (!isRecord(data)) return null;

  const leaguesMeta = asArray(data.leagues).filter(isRecord);
  const meta = leaguesMeta[0];
  const leagueName = (meta && asText(meta.name)) || league.label;
  const leagueLogos = asArray(meta?.logos) as Array<Record<string, unknown>>;
  const firstLogo = leagueLogos[0];
  const leagueLogo =
    firstLogo && typeof firstLogo.href === 'string' ? firstLogo.href : undefined;

  return { events: asArray(data.events), leagueName, leagueLogo };
}

/** Fetch + normalize one league's scoreboard into LiveMatches. */
async function fetchLeague(
  league: EspnMatchLeague,
  dates?: string,
): Promise<LiveMatch[]> {
  const sb = await fetchScoreboard(league, dates);
  if (!sb) return [];
  return sb.events.flatMap((ev) => {
    try {
      return espnEventToLiveMatches(ev, league, sb.leagueName, sb.leagueLogo);
    } catch {
      // One malformed event must not sink its whole league's rows.
      return [];
    }
  });
}

/** Fetch + normalize one league-day's scoreboard into upcoming fixtures. */
async function fetchLeagueUpcoming(
  league: EspnMatchLeague,
  dates: string,
): Promise<Array<{ fixture: UpcomingMatch; kickoffMs: number }>> {
  const sb = await fetchScoreboard(league, dates);
  if (!sb) return [];
  // kickoffMs comes from the converter (the per-match date) so tournament
  // events sort by their actual match time, not the tournament start.
  return sb.events.flatMap((ev) => {
    try {
      return espnUpcomingFixtureViews(ev, league, sb.leagueName, sb.leagueLogo);
    } catch {
      return [];
    }
  });
}

export interface FetchEspnMatchesOptions {
  /** League subset — defaults to all of ESPN_MATCH_LEAGUES. */
  leagues?: EspnMatchLeague[];
  /** Scoreboard day as YYYYMMDD. Omit for ESPN's current slate. */
  dates?: string;
  limit?: number;
  /**
   * Scheduled matches kicking off further out than this are dropped from the
   * live feed (off-season slates answer with fixtures weeks away). Defaults
   * to 7 days; live and halftime matches are never filtered.
   */
  scheduledHorizonDays?: number;
  /**
   * Finals that kicked off longer ago than this are dropped from the live
   * feed (abandoned-coverage slates pin stale finals). Defaults to 7 days;
   * finals without a kickoff are kept.
   */
  finalsHorizonDays?: number;
  /** Abandons the caller's wait only — the shared fetch continues to cache. */
  signal?: AbortSignal;
  /** Skip the cache read (still writes the fresh result). */
  force?: boolean;
}

export interface FetchEspnMatchesResult {
  matches: LiveMatch[];
  /** How many leagues returned at least one usable match. */
  leaguesServed: number;
}

interface RawFeed {
  /** Deduped, globally sorted rows — before any caller's window policy. */
  rows: LiveMatch[];
  /** How many leagues returned at least one usable match. */
  leaguesServed: number;
}

interface CacheEntry extends RawFeed {
  ts: number;
}

/**
 * The last completed board survives a reload.
 *
 * The live feed fans out over every configured league (≈200 scoreboard
 * requests). The memory cache already shares one run between every component
 * on the page, but a reload threw it away and paid for the whole fan-out
 * again. Persisting the assembled rows lets a reload inside the TTL paint
 * immediately with zero requests; anything stale is ignored and refetched
 * exactly as before.
 */
const PERSISTED_BOARD_KEY = 'scorehub.espn.board.v1';
/** One board is a few hundred rows; a bigger write is not worth its cost. */
const PERSISTED_BOARD_MAX_ROWS = 800;

function readPersistedBoard(key: string): CacheEntry | undefined {
  try {
    if (typeof localStorage === 'undefined') return undefined;
    const raw = localStorage.getItem(PERSISTED_BOARD_KEY);
    if (!raw) return undefined;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.key !== key) return undefined;
    if (typeof parsed.ts !== 'number' || !Number.isFinite(parsed.ts)) return undefined;
    if (!Array.isArray(parsed.rows)) return undefined;
    const entry: CacheEntry = {
      rows: parsed.rows as LiveMatch[],
      leaguesServed: typeof parsed.leaguesServed === 'number' ? parsed.leaguesServed : 0,
      ts: parsed.ts,
    };
    const ttl = entry.rows.length > 0 ? CACHE_TTL_MS : EMPTY_TTL_MS;
    return Date.now() - entry.ts < ttl ? entry : undefined;
  } catch {
    return undefined;
  }
}

function persistBoard(key: string, entry: CacheEntry): void {
  if (entry.rows.length > PERSISTED_BOARD_MAX_ROWS) return;
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      PERSISTED_BOARD_KEY,
      JSON.stringify({ key, ts: entry.ts, rows: entry.rows, leaguesServed: entry.leaguesServed }),
    );
  } catch {
    // Quota or private mode — the memory cache still serves this session.
  }
}

/**
 * One caller's view of the shared raw slate: horizon trims first, then a
 * fair-share cap. Every league keeps its best `PER_LEAGUE_FLOOR` rows before
 * the leftovers compete for the remaining slots — a peak-day flood from the
 * big leagues can never truncate whole sports (F1/UFC/hockey) out of the
 * feed. The result is re-sorted so the board still reads live-first.
 */
function applyFeedWindow(rows: LiveMatch[], opts: FetchEspnMatchesOptions): LiveMatch[] {
  const horizonMs =
    Date.now() + (opts.scheduledHorizonDays ?? SCHEDULED_HORIZON_DAYS) * 86_400_000;
  const finalsFloorMs =
    Date.now() - (opts.finalsHorizonDays ?? FINALS_HORIZON_DAYS) * 86_400_000;

  const kept: LiveMatch[] = [];
  for (const m of rows) {
    // Off-season/list-calendar slates answer with fixtures weeks out — those
    // belong to Upcoming Fixtures, not Live Scores. Matches without a
    // kickoff can't be judged, so they are kept. An explicit day request
    // (the day navigator) skips both windows — the date itself is the query.
    if (!opts.dates && m.status === 'scheduled' && m.kickoffAt) {
      const kickoffMs = new Date(m.kickoffAt).getTime();
      if (!Number.isNaN(kickoffMs) && kickoffMs > horizonMs) continue;
    }
    // Stale pinned finals (abandoned-coverage slates) are dropped; the rest
    // of the feed is unaffected. Kickoff-less finals are kept.
    if (!opts.dates && m.status === 'final' && m.kickoffAt) {
      const kickoffMs = new Date(m.kickoffAt).getTime();
      if (!Number.isNaN(kickoffMs) && kickoffMs < finalsFloorMs) continue;
    }
    kept.push(m);
  }

  const counts = new Map<string, number>();
  const guaranteed: LiveMatch[] = [];
  const rest: LiveMatch[] = [];
  for (const m of kept) {
    const leagueKey = m.espnLeagueSlug ?? m.league;
    const served = counts.get(leagueKey) ?? 0;
    if (served < PER_LEAGUE_FLOOR) {
      counts.set(leagueKey, served + 1);
      guaranteed.push(m);
    } else {
      rest.push(m);
    }
  }
  const out = [...guaranteed, ...rest].slice(0, opts.limit ?? TOTAL_LIMIT);
  out.sort(compareMatches);
  return out;
}

function resultFor(raw: RawFeed, opts: FetchEspnMatchesOptions): FetchEspnMatchesResult {
  return { matches: applyFeedWindow(raw.rows, opts), leaguesServed: raw.leaguesServed };
}

/** Resolved when the caller's signal fires — see the race in `fetchEspnMatches`. */
function abandonedWait(signal: AbortSignal): Promise<FetchEspnMatchesResult> {
  return new Promise((resolve) => {
    const bail = () => resolve({ matches: [], leaguesServed: 0 });
    if (signal.aborted) {
      bail();
      return;
    }
    signal.addEventListener('abort', bail, { once: true });
  });
}

/**
 * Pull every configured league's scoreboard concurrently, flatten, dedupe by
 * league+event id, sort live-first, and serve each caller its own window of
 * the shared raw slate (horizons + fair-share cap). Never throws — resolves
 * `{ matches: [], leaguesServed: 0 }` when ESPN is unreachable so the
 * caller's fallback chain (edge feed → streams → cache → demo) proceeds.
 *
 * The caller's `signal` only abandons *their* wait; the shared run always
 * finishes and warms the cache. (It used to cancel the whole fan-out — so
 * the board's short deadline silently deleted the fat list-calendar
 * scoreboards, NHL/UFC/F1, from every consumer's feed and their pages fell
 * back to demo data.)
 */
export async function fetchEspnMatches(
  opts: FetchEspnMatchesOptions = {},
): Promise<FetchEspnMatchesResult> {
  const leagues = opts.leagues ?? ESPN_MATCH_LEAGUES;
  const key = cacheKey(leagues, opts.dates);

  if (!opts.force) {
    const hit = cache.get(key);
    if (hit) {
      const ttl = hit.rows.length > 0 ? CACHE_TTL_MS : EMPTY_TTL_MS;
      if (Date.now() - hit.ts < ttl) return resultFor(hit, opts);
    }
    // A reload inside the TTL skips the whole league fan-out.
    const stored = readPersistedBoard(key);
    if (stored) {
      cache.set(key, stored);
      return resultFor(stored, opts);
    }
    const pending = inFlight.get(key);
    if (pending) return pending.then((raw) => resultFor(raw, opts));
  }

  const run = (async (): Promise<RawFeed> => {
    let leaguesServed = 0;
    const perLeague = await Promise.all(
      leagues.map(async (league) => {
        try {
          const items = await fetchLeague(league, opts.dates);
          if (items.length > 0) leaguesServed += 1;
          return items;
        } catch {
          return [];
        }
      }),
    );

    const seen = new Set<string>();
    const unique: LiveMatch[] = [];
    for (const m of perLeague.flat()) {
      // Tournament-derived rows (tennis matches) carry no per-match ESPN
      // event id; they dedupe on their own row id instead. Card/weekend rows
      // (MMA fights, F1 sessions) share the parent event id, so the row id
      // joins the key for those too. The league slug is deliberately NOT part
      // of the key: one event echoed by two boards (a shared summer-league
      // fixture, a duplicated slate entry) is still one row on the board.
      const dedupeKey = `${m.espnEventId ?? ''}#${m.id}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      unique.push(m);
    }
    unique.sort(compareMatches);

    const raw: RawFeed = { rows: unique, leaguesServed };
    const entry: CacheEntry = { ...raw, ts: Date.now() };
    cache.set(key, entry);
    persistBoard(key, entry);
    return raw;
  })().finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, run);

  const settled = run.then((raw) => resultFor(raw, opts));
  return opts.signal ? Promise.race([settled, abandonedWait(opts.signal)]) : settled;
}

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<RawFeed>>();

function cacheKey(leagues: EspnMatchLeague[], dates?: string): string {
  return `${dates ?? 'current'}:${leagues.map((l) => l.slug).join(',')}`;
}

/** Test hook — the hooks' polling tests need a clean slate between cases. */
export function clearEspnMatchesCache(): void {
  cache.clear();
  inFlight.clear();
  upcomingCache.clear();
  upcomingInFlight.clear();
  slateWindowCache.clear();
  slateWindowInFlight.clear();
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(PERSISTED_BOARD_KEY);
  } catch {
    // Storage unavailable — nothing was persisted either.
  }
}

/**
 * Pull every configured league's scoreboard concurrently, flatten, dedupe by
 * league+event id, sort live-first, and cap to `limit`. Never throws —
 * resolves `{ matches: [], leaguesServed: 0 }` when ESPN is unreachable so
 * the caller's fallback chain (edge feed → streams → cache → demo) proceeds.
 */
export interface FetchEspnUpcomingOptions {
  /** League subset — defaults to all of ESPN_MATCH_LEAGUES. */
  leagues?: EspnMatchLeague[];
  /** How many days to query, starting today. Defaults to 3. */
  daysAhead?: number;
  limit?: number;
  /** Abandons the caller's wait only — the shared fetch continues to cache. */
  signal?: AbortSignal;
  /** Skip the cache read (still writes the fresh result). */
  force?: boolean;
}

export interface FetchEspnUpcomingResult {
  fixtures: UpcomingMatch[];
  /** How many leagues returned at least one fixture. */
  leaguesServed: number;
  /** The YYYYMMDD days that were queried, earliest first. */
  daysQueried: string[];
}

/* ── surrounding slates ──────────────────────────────────────────────────────
 *
 * The board above asks ESPN for the *current* slate. For a league that plays on
 * fixed days (the NFL on Thursday, Sunday and Monday) that is enough only in
 * the middle of a week: on a Tuesday the current slate holds nothing but the
 * next Sunday's fixtures, so "Finished" is empty, and between the Super Bowl
 * and the draft it holds nothing at all. A competition landing page that is
 * supposed to show live, finished AND upcoming games then has nothing to show.
 *
 * These reads fill the edges: a few days back for finals, a few days forward
 * for fixtures. ESPN rejects date ranges (`dates=YYYYMMDD-YYYYMMDD` answers
 * 400), so each day is one small single-day request, cached for ten minutes —
 * yesterday's scores do not change, and tomorrow's kickoff time rarely does.
 */

export interface EspnSlateWindowOptions {
  /** Leagues to read — the page's own, not every league the app serves. */
  leagues: EspnMatchLeague[];
  /** Days before today to read (finals). Defaults to 3. */
  pastDays?: number;
  /** Days after today to read (fixtures). Defaults to 3. */
  futureDays?: number;
  /** Skip the cache read (still writes the fresh result). */
  force?: boolean;
}

export interface EspnSlateWindowResult {
  /** Rows from the surrounding days, deduped, earliest kickoff first. */
  matches: LiveMatch[];
  /** The YYYYMMDD days that were queried, earliest first. */
  daysQueried: string[];
}

interface SlateWindowCacheEntry {
  data: EspnSlateWindowResult;
  ts: number;
}

const slateWindowCache = new Map<string, SlateWindowCacheEntry>();
const slateWindowInFlight = new Map<string, Promise<EspnSlateWindowResult>>();

/** Ten minutes: long enough to be free, short enough for a late finish. */
const SLATE_WINDOW_TTL_MS = 10 * 60_000;

/**
 * Rows from the days around today, for pages that must show finished matches
 * *and* upcoming fixtures rather than only whatever is live now.
 *
 * Never throws: an unreachable day or league contributes no rows, and an
 * empty window is a real answer the caller handles like any other empty feed.
 */
export async function fetchEspnSlateWindow(
  opts: EspnSlateWindowOptions,
): Promise<EspnSlateWindowResult> {
  const past = Math.max(0, opts.pastDays ?? 3);
  const future = Math.max(0, opts.futureDays ?? 3);
  const offsets: number[] = [];
  for (let day = past; day >= 1; day -= 1) offsets.push(-day);
  for (let day = 1; day <= future; day += 1) offsets.push(day);
  const days = offsets.map((offset) => localYyyyMmDd(offset));
  const key = `window:${days.join(',')}:${opts.leagues.map((l) => l.slug).join(',')}`;

  if (!opts.force) {
    const hit = slateWindowCache.get(key);
    if (hit && Date.now() - hit.ts < SLATE_WINDOW_TTL_MS) return hit.data;
    const pending = slateWindowInFlight.get(key);
    if (pending) return pending;
  }

  const run = (async (): Promise<EspnSlateWindowResult> => {
    const perDayLeague = await Promise.all(
      days.flatMap((date) =>
        opts.leagues.map(async (league) => {
          try {
            return await fetchLeague(league, date);
          } catch {
            return [];
          }
        }),
      ),
    );

    const seen = new Set<string>();
    const rows: LiveMatch[] = [];
    for (const match of perDayLeague.flat()) {
      // Same identity rule as the main feed: row id joins the key because
      // card/weekend rows (MMA, F1) share one event id.
      const dedupeKey = `${match.espnEventId ?? ''}#${match.id}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      rows.push(match);
    }
    rows.sort(compareMatches);

    const out: EspnSlateWindowResult = { matches: rows, daysQueried: days };
    slateWindowCache.set(key, { data: out, ts: Date.now() });
    return out;
  })().finally(() => {
    slateWindowInFlight.delete(key);
  });

  slateWindowInFlight.set(key, run);
  return run;
}

interface UpcomingCacheEntry {
  data: FetchEspnUpcomingResult;
  ts: number;
}

const upcomingCache = new Map<string, UpcomingCacheEntry>();
const upcomingInFlight = new Map<string, Promise<FetchEspnUpcomingResult>>();

/** Local-time YYYYMMDD for `offsetDays` from today (matches local grouping). */
function localYyyyMmDd(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

/**
 * Query every configured league's scoreboard for today + the next
 * `daysAhead - 1` days and keep scheduled events only, earliest kickoff
 * first. Never throws — resolves an empty fixture list when ESPN is
 * unreachable so the caller's fallback chain proceeds.
 *
 * Request budget: leagues × daysAhead per refresh (184 × 3 = 552 by
 * default), absorbed by the 10-minute cache — roughly 1 request/second
 * amortized, and each scoreboard call with an explicit `dates` answers
 * tiny (single-day event list) so the wall-clock cost stays low.
 */
export async function fetchEspnUpcomingMatches(
  opts: FetchEspnUpcomingOptions = {},
): Promise<FetchEspnUpcomingResult> {
  const leagues = opts.leagues ?? ESPN_MATCH_LEAGUES;
  const days = Array.from(
    { length: opts.daysAhead ?? UPCOMING_DAYS_AHEAD },
    (_, i) => localYyyyMmDd(i),
  );
  const key = `upcoming:${days.join(',')}:${leagues.map((l) => l.slug).join(',')}`;

  if (!opts.force) {
    const hit = upcomingCache.get(key);
    if (hit) {
      const ttl = hit.data.fixtures.length > 0 ? UPCOMING_TTL_MS : UPCOMING_EMPTY_TTL_MS;
      if (Date.now() - hit.ts < ttl) return hit.data;
    }
    const pending = upcomingInFlight.get(key);
    if (pending) return pending;
  }

  const run = (async (): Promise<FetchEspnUpcomingResult> => {
    const served = new Set<string>();
    const perDayLeague = await Promise.all(
      days.flatMap((date) =>
        leagues.map(async (league) => {
          try {
            const items = await fetchLeagueUpcoming(league, date);
            if (items.length > 0) served.add(league.slug);
            return items;
          } catch {
            return [];
          }
        }),
      ),
    );

    const seen = new Set<string>();
    const scored: Array<{ fixture: UpcomingMatch; kickoffMs: number }> = [];
    for (const { fixture, kickoffMs } of perDayLeague.flat()) {
      // Row id in every key: flattened card/weekend rows share one event id.
      const dedupeKey = `${fixture.espnEventId ?? ''}#${fixture.id}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      scored.push({ fixture, kickoffMs });
    }
    scored.sort((a, b) => a.kickoffMs - b.kickoffMs);

    const out: FetchEspnUpcomingResult = {
      fixtures: scored.slice(0, opts.limit ?? UPCOMING_LIMIT).map((s) => s.fixture),
      leaguesServed: served.size,
      daysQueried: days,
    };
    upcomingCache.set(key, { data: out, ts: Date.now() });
    return out;
  })().finally(() => {
    upcomingInFlight.delete(key);
  });

  upcomingInFlight.set(key, run);

  // As in `fetchEspnMatches`: the caller's signal abandons only their wait,
  // never the shared run that warms the cache.
  const settled = run;
  if (!opts.signal) return settled;
  return Promise.race([
    settled,
    new Promise<FetchEspnUpcomingResult>((resolve) => {
      const bail = () => resolve({ fixtures: [], leaguesServed: 0, daysQueried: days });
      if (opts.signal?.aborted) bail();
      else opts.signal?.addEventListener('abort', bail, { once: true });
    }),
  ]);
}
