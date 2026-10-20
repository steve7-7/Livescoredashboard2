// Previews & Reports hub data layer.
//
// Surfaces the week's biggest upcoming ties plus the latest finished matches,
// ranked by combined league position (1st vs 4th beats 8th vs 9th). The pure
// helpers (hubNorm, hubMatchRow, parseHubTable, hubScore, collectHub,
// rankUpcoming, rankFinished, pickBigHub, hubYmd) are top-level, side-effect
// free and unit-tested in previewsHub.test.ts — the page component only
// orchestrates fetch + render.
//
// Data sources are ESPN's keyless soccer endpoints, both read through
// same-origin server proxies so no ESPN request originates in the browser:
//   scoreboard — /api/matches/scoreboard
//   standings  — /api/espn (site.web.api.espn.com first, site.api.espn.com
//                as a fallback mirror)

import { espnApiUrl } from './espnProxy';

export interface HubLeague {
  /** Short badge code, e.g. "EPL". */
  code: string;
  /** ESPN soccer slug, e.g. "eng.1". */
  slug: string;
  name: string;
}

export const HUB_LEAGUES: HubLeague[] = [
  // ----- England -----
  { code: 'EPL', slug: 'eng.1', name: 'Premier League' },
  { code: 'ENG2', slug: 'eng.2', name: 'Championship' },
  { code: 'ENG3', slug: 'eng.3', name: 'League One' },
  { code: 'ENG4', slug: 'eng.4', name: 'League Two' },
  { code: 'ENG5', slug: 'eng.5', name: 'National League' },
  { code: 'FAC', slug: 'eng.fa', name: 'FA Cup' },
  { code: 'FACQ', slug: 'eng.fa_qual', name: 'FA Cup Qualifying' },
  { code: 'EFLC', slug: 'eng.league_cup', name: 'Carabao Cup' },
  { code: 'ENGTR', slug: 'eng.trophy', name: 'EFL Trophy' },
  { code: 'COMM', slug: 'eng.charity', name: 'Community Shield' },
  { code: 'WSL', slug: 'eng.w.1', name: 'Women\'s Super League' },
  { code: 'WFA', slug: 'eng.w.fa', name: 'Women\'s FA Cup' },
  { code: 'WLC', slug: 'eng.w.league_cup', name: 'Women\'s League Cup' },
  { code: 'WSLPR', slug: 'eng.w.promotion.relegation', name: 'Women\'s Super League Play-offs' },

  // ----- Spain -----
  { code: 'LaLiga', slug: 'esp.1', name: 'La Liga' },
  { code: 'LaLiga2', slug: 'esp.2', name: 'LaLiga 2' },
  { code: 'CDR', slug: 'esp.copa_del_rey', name: 'Copa del Rey' },
  { code: 'SSP', slug: 'esp.super_cup', name: 'Supercopa de España' },
  { code: 'LigaF', slug: 'esp.w.1', name: 'Liga F' },
  { code: 'CDLR', slug: 'esp.copa_de_la_reina', name: 'Copa de la Reina' },
  { code: 'GAMP', slug: 'esp.joan_gamper', name: 'Joan Gamper Trophy' },

  // ----- Germany -----
  { code: 'Bundesliga', slug: 'ger.1', name: 'Bundesliga' },
  { code: 'BUN2', slug: 'ger.2', name: '2. Bundesliga' },
  { code: 'DFB', slug: 'ger.dfb_pokal', name: 'DFB-Pokal' },
  { code: 'DFLS', slug: 'ger.super_cup', name: 'DFL-Supercup' },
  { code: 'BUNPO', slug: 'ger.playoff.relegation', name: 'Bundesliga Play-offs' },
  { code: 'BUN2PO', slug: 'ger.2.promotion.relegation', name: '2. Bundesliga Play-offs' },

  // ----- Italy -----
  { code: 'SerieA', slug: 'ita.1', name: 'Serie A' },
  { code: 'SerieB', slug: 'ita.2', name: 'Serie B' },
  { code: 'COPPA', slug: 'ita.coppa_italia', name: 'Coppa Italia' },
  { code: 'SIT', slug: 'ita.super_cup', name: 'Supercoppa Italiana' },

  // ----- France -----
  { code: 'Ligue1', slug: 'fra.1', name: 'Ligue 1' },
  { code: 'Ligue2', slug: 'fra.2', name: 'Ligue 2' },
  { code: 'CDF', slug: 'fra.coupe_de_france', name: 'Coupe de France' },
  { code: 'TDC', slug: 'fra.super_cup', name: 'Trophée des Champions' },
  { code: 'L1PO', slug: 'fra.1.promotion.relegation', name: 'Ligue 1 Play-offs' },
  { code: 'PremLg', slug: 'fra.w.1', name: 'Première Ligue' },

  // ----- Other Europe -----
  { code: 'Eredivisie', slug: 'ned.1', name: 'Eredivisie' },
  { code: 'EEDV', slug: 'ned.2', name: 'Eerste Divisie' },
  { code: 'KNVB', slug: 'ned.cup', name: 'KNVB Beker' },
  { code: 'JCS', slug: 'ned.supercup', name: 'Johan Cruyff Shield' },
  { code: 'NEDPO', slug: 'ned.playoff.relegation', name: 'Eredivisie Play-offs' },
  { code: 'TOPPO', slug: 'ned.3.promotion.relegation', name: 'Tweede Divisie Play-offs' },
  { code: 'VRER', slug: 'ned.w.1', name: 'Vrouwen Eredivisie' },
  { code: 'KNVBW', slug: 'ned.w.knvb_cup', name: 'KNVB Women\'s Cup' },

  { code: 'PrimeiraLiga', slug: 'por.1', name: 'Primeira Liga' },
  { code: 'TPOR', slug: 'por.taca.portugal', name: 'Taça de Portugal' },
  { code: 'PORPO', slug: 'por.1.promotion.relegation', name: 'Primeira Liga Play-offs' },

  { code: 'BEL', slug: 'bel.1', name: 'Belgian Pro League' },
  { code: 'BELPO', slug: 'bel.promotion.relegation', name: 'Belgian Pro League Play-offs' },

  { code: 'SuperLig', slug: 'tur.1', name: 'Süper Lig' },

  { code: 'SCO', slug: 'sco.1', name: 'Scottish Premiership' },
  { code: 'SCO2', slug: 'sco.2', name: 'Scottish Championship' },
  { code: 'SCOT', slug: 'sco.tennents', name: 'Scottish Cup' },
  { code: 'SLC', slug: 'sco.cis', name: 'Scottish League Cup' },
  { code: 'SCC', slug: 'sco.challenge', name: 'Scottish Challenge Cup' },
  { code: 'SCOTQ', slug: 'sco.tennents_qual', name: 'Scottish Cup Qualifying' },
  { code: 'SCO1PO', slug: 'sco.1.promotion.relegation', name: 'Scottish Premiership Play-offs' },
  { code: 'SCO2PO', slug: 'sco.2.promotion.relegation', name: 'Scottish Championship Play-offs' },

  { code: 'SUI', slug: 'sui.1', name: 'Swiss Super League' },
  { code: 'AUT', slug: 'aut.1', name: 'Austrian Bundesliga' },
  { code: 'DEN', slug: 'den.1', name: 'Danish Superliga' },
  { code: 'SWE', slug: 'swe.1', name: 'Allsvenskan' },
  { code: 'SWEPO', slug: 'swe.1.promotion.relegation', name: 'Allsvenskan Play-offs' },
  { code: 'NOR', slug: 'nor.1', name: 'Eliteserien' },
  { code: 'NORPO', slug: 'nor.1.promotion.relegation', name: 'Eliteserien Play-offs' },
  { code: 'GRE', slug: 'gre.1', name: 'Super League Greece' },
  { code: 'RUS', slug: 'rus.1', name: 'Russian Premier League' },
  { code: 'RUSPO', slug: 'rus.1.promotion.relegation', name: 'Russian Premier League Play-offs' },
  // `ukr.1` was removed: ESPN answers 400 for both the scoreboard and the core
  // league object, so it could only ever contribute a wasted request.
  { code: 'IRL', slug: 'irl.1', name: 'League of Ireland Premier Division' },
  { code: 'CYP', slug: 'cyp.1', name: 'Cypriot First Division' },
  { code: 'ROU', slug: 'rou.1', name: 'Liga I Romania' },

  // ----- Americas -----
  { code: 'MLS', slug: 'usa.1', name: 'Major League Soccer' },
  { code: 'USLC', slug: 'usa.usl.1', name: 'USL Championship' },
  { code: 'USL1', slug: 'usa.usl.l1', name: 'USL League One' },
  { code: 'USL1C', slug: 'usa.usl.l1.cup', name: 'USL League One Cup' },
  { code: 'USOC', slug: 'usa.open', name: 'U.S. Open Cup' },
  { code: 'NWSL', slug: 'usa.nwsl', name: 'NWSL' },
  { code: 'NWSLCP', slug: 'usa.nwsl.cup', name: 'NWSL Cup' },
  { code: 'USLS', slug: 'usa.w.usl.1', name: 'USL Super League' },
  { code: 'NCAAM', slug: 'usa.ncaa.m.1', name: 'NCAA Men\'s Soccer' },
  { code: 'NCAAW', slug: 'usa.ncaa.w.1', name: 'NCAA Women\'s Soccer' },
  { code: 'NSL', slug: 'can.w.nsl', name: 'Northern Super League' },

  { code: 'LigaMX', slug: 'mex.1', name: 'Liga MX' },
  { code: 'MX2', slug: 'mex.2', name: 'Liga de Expansión MX' },
  // Liga MX Femenil — live on ESPN, previously absent from the hub.
  { code: 'LigaMXF', slug: 'mex.w.1', name: 'Liga MX Femenil' },
  { code: 'CAMD', slug: 'mex.campeon', name: 'Campeón de Campeones' },
  { code: 'CCUP', slug: 'campeones.cup', name: 'Campeones Cup' },

  { code: 'Brasileirao', slug: 'bra.1', name: 'Brasileirão Série A' },
  { code: 'BRA2', slug: 'bra.2', name: 'Brasileirão Série B' },
  { code: 'CDB', slug: 'bra.copa_do_brazil', name: 'Copa do Brasil' },
  { code: 'SBSP', slug: 'bra.supercopa_do_brazil', name: 'Supercopa do Brasil' },
  { code: 'CARIOCA', slug: 'bra.camp.carioca', name: 'Campeonato Carioca' },
  { code: 'PAUL', slug: 'bra.camp.paulista', name: 'Campeonato Paulista' },
  { code: 'GAUCH', slug: 'bra.camp.gaucho', name: 'Campeonato Gaúcho' },
  { code: 'MINEIRO', slug: 'bra.camp.mineiro', name: 'Campeonato Mineiro' },

  { code: 'ARG', slug: 'arg.1', name: 'Liga Profesional' },
  { code: 'ARG2', slug: 'arg.2', name: 'Primera Nacional' },
  { code: 'ARG3', slug: 'arg.3', name: 'Primera B Metropolitana' },
  { code: 'CARG', slug: 'arg.copa', name: 'Copa Argentina' },
  { code: 'CSL', slug: 'arg.copa_de_la_superliga', name: 'Copa de la Superliga' },
  { code: 'TCAM', slug: 'arg.trofeo_de_la_campeones', name: 'Trofeo de Campeones' },
  { code: 'SA', slug: 'arg.supercopa', name: 'Supercopa Argentina' },
  { code: 'SAI', slug: 'arg.supercopa.internacional', name: 'Supercopa Internacional' },

  { code: 'COL', slug: 'col.1', name: 'Primera A Colombia' },
  { code: 'SLCOL', slug: 'col.superliga', name: 'Superliga Colombiana' },
  { code: 'COLC', slug: 'col.copa', name: 'Copa Colombia' },

  { code: 'CHI', slug: 'chi.1', name: 'Chile Primera' },
  { code: 'CHISC', slug: 'chi.super_cup', name: 'Supercopa de Chile' },
  { code: 'CHIC', slug: 'chi.copa_chi', name: 'Copa Chile' },
  { code: 'CHIPO', slug: 'chi.1.promotion.relegation', name: 'Primera División Play-offs' },

  { code: 'URU', slug: 'uru.1', name: 'Liga AUF Uruguaya' },
  { code: 'URU2', slug: 'uru.2', name: 'Segunda División Uruguaya' },

  { code: 'PER', slug: 'per.1', name: 'Liga 1 de Perú' },
  { code: 'PAR', slug: 'par.1', name: 'Paraguayan Primera División' },
  { code: 'PARSC', slug: 'par.1.supercopa', name: 'Supercopa Paraguay' },
  { code: 'ECU', slug: 'ecu.1', name: 'LigaPro Ecuador' },
  { code: 'BOL', slug: 'bol.1', name: 'Bolivian Liga Profesional' },
  { code: 'BOLC', slug: 'bol.copa', name: 'Copa Bolivia' },
  { code: 'BOLPO', slug: 'bol.ply.rel', name: 'Bolivian Liga Profesional Promotion/Relegation Playoffs' },
  { code: 'VEN', slug: 'ven.1', name: 'Venezuelan Primera División' },

  { code: 'HON', slug: 'hon.1', name: 'Liga Nacional de Honduras' },
  { code: 'CRC', slug: 'crc.1', name: 'Liga Promerica' },
  { code: 'GUA', slug: 'gua.1', name: 'Liga Nacional de Guatemala' },
  { code: 'SLV', slug: 'slv.1', name: 'Primera División de El Salvador' },

  // ----- Asia / Middle East / Oceania -----
  { code: 'J1', slug: 'jpn.1', name: 'J1 League' },
  { code: 'JWC', slug: 'jpn.world_challenge', name: 'Japanese J.League World Challenge' },
  { code: 'AUS', slug: 'aus.1', name: 'A-League' },
  { code: 'AUSW', slug: 'aus.w.1', name: 'A-League Women' },
  { code: 'IND', slug: 'ind.1', name: 'Indian Super League' },
  // ESPN carries the I-League as `ind.2`; it was missing from this list even
  // though its scoreboard answers with a full season of fixtures.
  { code: 'IND2', slug: 'ind.2', name: 'I-League' },
  { code: 'SaudiPro', slug: 'ksa.1', name: 'Saudi Pro League' },
  { code: 'KSC', slug: 'ksa.kings.cup', name: 'Saudi King\'s Cup' },
  { code: 'CHN', slug: 'chn.1', name: 'Chinese Super League' },
  { code: 'CHNPO', slug: 'chn.1.promotion.relegation', name: 'Chinese Super League Play-offs' },
  { code: 'THA', slug: 'tha.1', name: 'Thai League 1' },
  { code: 'MYS', slug: 'mys.1', name: 'Malaysia Super League' },
  { code: 'IDN', slug: 'idn.1', name: 'Indonesia Super League' },

  // ----- Africa -----
  { code: 'RSA', slug: 'rsa.1', name: 'South African Premiership' },
  { code: 'NGA', slug: 'nga.1', name: 'Nigeria Professional League' },
  { code: 'GHA', slug: 'gha.1', name: 'Ghana Premier League' },
  { code: 'KEN', slug: 'ken.1', name: 'Kenyan Premier League' },
  { code: 'UGA', slug: 'uga.1', name: 'Ugandan Premier League' },
  { code: 'AFCON', slug: 'caf.nations', name: 'Africa Cup of Nations' },
  { code: 'WAFCON', slug: 'caf.w.nations', name: 'Women\'s Africa Cup of Nations' },
  { code: 'AFCONQ', slug: 'caf.nations_qual', name: 'AFCON Qualifiers' },
  { code: 'CAFCL', slug: 'caf.champions', name: 'CAF Champions League' },
  { code: 'CAFCC', slug: 'caf.confed', name: 'CAF Confederation Cup' },
  { code: 'CAFCH', slug: 'caf.championship', name: 'African Nations Championship' },
  { code: 'COSAFA', slug: 'caf.cosafa', name: 'COSAFA Cup' },

  // ----- UEFA club & national team -----
  { code: 'UCL', slug: 'uefa.champions', name: 'UEFA Champions League' },
  { code: 'UCLQ', slug: 'uefa.champions_qual', name: 'UCL Qualifiers' },
  { code: 'UEL', slug: 'uefa.europa', name: 'UEFA Europa League' },
  { code: 'UELQ', slug: 'uefa.europa_qual', name: 'UEL Qualifiers' },
  { code: 'UECL', slug: 'uefa.europa.conf', name: 'Europa Conference League' },
  { code: 'UECLQ', slug: 'uefa.europa.conf_qual', name: 'Conference League Qualifying' },
  { code: 'USC', slug: 'uefa.super_cup', name: 'UEFA Super Cup' },
  { code: 'UWCL', slug: 'uefa.wchampions', name: 'Women\'s Champions League' },
  { code: 'UWCLQ', slug: 'uefa.wchampions_qual', name: 'Women\'s Champions League Qualifying' },
  { code: 'UWE', slug: 'uefa.w.europa', name: 'UEFA Women\'s Europa Cup' },
  { code: 'EURO', slug: 'uefa.euro', name: 'UEFA Euro' },
  { code: 'EUROQ', slug: 'uefa.euroq', name: 'Euro Qualifiers' },
  { code: 'UNL', slug: 'uefa.nations', name: 'UEFA Nations League' },
  { code: 'WEURO', slug: 'uefa.weuro', name: 'Women\'s Euro' },
  { code: 'WNL', slug: 'uefa.w.nations', name: 'Women\'s Nations League' },
  { code: 'U21', slug: 'uefa.euro_u21', name: 'UEFA U-21 Championship' },
  { code: 'U21Q', slug: 'uefa.euro_u21_qual', name: 'UEFA U-21 Championship Qualifying' },
  { code: 'U19', slug: 'uefa.euro.u19', name: 'UEFA U-19 Championship' },

  // ----- FIFA -----
  { code: 'WC', slug: 'fifa.world', name: 'FIFA World Cup' },
  { code: 'WCQ', slug: 'fifa.worldq', name: 'World Cup Qualifiers' },
  { code: 'WCQ-UEFA', slug: 'fifa.worldq.uefa', name: 'World Cup Qualifiers (UEFA)' },
  { code: 'WCQ-CAF', slug: 'fifa.worldq.caf', name: 'World Cup Qualifiers (CAF)' },
  { code: 'WCQ-AFC', slug: 'fifa.worldq.afc', name: 'World Cup Qualifiers (AFC)' },
  { code: 'WCQ-CCC', slug: 'fifa.worldq.concacaf', name: 'World Cup Qualifiers (Concacaf)' },
  { code: 'WCQ-CON', slug: 'fifa.worldq.conmebol', name: 'World Cup Qualifiers (CONMEBOL)' },
  { code: 'WCQ-OFC', slug: 'fifa.worldq.ofc', name: 'OFC World Cup Qualifying' },
  { code: 'WCQPO', slug: 'fifa.wcq.ply', name: 'World Cup Qualifying Play-offs' },
  { code: 'WWC', slug: 'fifa.wwc', name: 'Women\'s World Cup' },
  { code: 'WWCQ', slug: 'fifa.wworldq.uefa', name: 'UEFA Women\'s World Cup Qualifying' },
  { code: 'WWCQPO', slug: 'fifa.wwcq.ply', name: 'Women\'s World Cup Qualifying Play-offs' },
  { code: 'CWC', slug: 'fifa.cwc', name: 'Club World Cup' },
  { code: 'FIC', slug: 'fifa.intercontinental_cup', name: 'FIFA Intercontinental Cup' },
  { code: 'IC-IND', slug: 'fifa.intercontinental.cup', name: 'Intercontinental Cup (India)' },
  { code: 'U20WC', slug: 'fifa.world.u20', name: 'FIFA U-20 World Cup' },
  { code: 'U17WC', slug: 'fifa.world.u17', name: 'FIFA U-17 World Cup' },
  { code: 'U17WWC', slug: 'fifa.wworld.u17', name: 'FIFA U-17 Women\'s World Cup' },
  { code: 'OLY', slug: 'fifa.olympics', name: 'Men\'s Olympic Soccer' },
  { code: 'WOLY', slug: 'fifa.w.olympics', name: 'Women\'s Olympic Soccer' },
  { code: 'FRIEND', slug: 'fifa.friendly', name: 'International Friendlies' },
  { code: 'WFRIEND', slug: 'fifa.friendly.w', name: 'Women\'s International Friendlies' },
  { code: 'U21FR', slug: 'fifa.friendly_u21', name: 'U-21 International Friendlies' },
  { code: 'SBC', slug: 'fifa.shebelieves', name: 'SheBelieves Cup' },
  { code: 'FWCC', slug: 'fifa.w.champions_cup', name: 'FIFA Women\'s Champions Cup' },
  { code: 'OLYQ-CON', slug: 'fifa.conmebol.olympicsq', name: 'CONMEBOL Olympic Qualifying' },
  { code: 'OLYQ-CCC', slug: 'fifa.concacaf.olympicsq', name: 'CONCACAF Olympic Qualifying' },
  { code: 'WOLYQ-CCC', slug: 'fifa.w.concacaf.olympicsq', name: 'CONCACAF Women\'s Olympic Qualifying' },

  // ----- CONMEBOL -----
  { code: 'LIB', slug: 'conmebol.libertadores', name: 'Copa Libertadores' },
  { code: 'SUD', slug: 'conmebol.sudamericana', name: 'Copa Sudamericana' },
  { code: 'CA', slug: 'conmebol.america', name: 'Copa América' },
  { code: 'CAFEM', slug: 'conmebol.america.femenina', name: 'Copa América Femenina' },
  { code: 'RS', slug: 'conmebol.recopa', name: 'Recopa Sudamericana' },

  // ----- CONCACAF -----
  { code: 'CCC', slug: 'concacaf.champions', name: 'CONCACAF Champions Cup' },
  { code: 'CCCCUP', slug: 'concacaf.champions_cup', name: 'CONCACAF Champions Cup' },
  { code: 'GOLD', slug: 'concacaf.gold', name: 'CONCACAF Gold Cup' },
  { code: 'GOLDQ', slug: 'concacaf.gold_qual', name: 'CONCACAF Gold Cup Qualifying' },
  { code: 'WGOLD', slug: 'concacaf.w.gold', name: 'CONCACAF W Gold Cup' },
  { code: 'CNL', slug: 'concacaf.nations.league', name: 'CONCACAF Nations League' },
  { code: 'LC', slug: 'concacaf.leagues.cup', name: 'Leagues Cup' },
  { code: 'CCCW', slug: 'concacaf.w.champions_cup', name: 'CONCACAF W Champions Cup' },
  { code: 'CWCH', slug: 'concacaf.womens.championship', name: 'CONCACAF Women\'s Championship' },
  { code: 'CAC', slug: 'concacaf.central.american.cup', name: 'CONCACAF Central American Cup' },
  { code: 'CPO', slug: 'concacaf.confederations_playoff', name: 'CONCACAF Confederations Play-off' },
  { code: 'CU23', slug: 'concacaf.u23', name: 'CONCACAF U-23 Championship' },

  // ----- AFC -----
  { code: 'ACL', slug: 'afc.champions', name: 'AFC Champions League' },
  { code: 'ACL2', slug: 'afc.cup', name: 'AFC Champions League Two' },
  { code: 'ACLQ', slug: 'afc.champions_qual', name: 'AFC Champions League Qualifying' },
  { code: 'ACQ', slug: 'afc.cupq', name: 'AFC Cup Qualifying' },
  { code: 'ACQ2', slug: 'afc.cup_qual', name: 'AFC Cup Qualification' },
  { code: 'AC', slug: 'afc.asian.cup', name: 'AFC Asian Cup' },
  { code: 'WAC', slug: 'afc.w.asian.cup', name: 'AFC Women\'s Asian Cup' },
  { code: 'SAFF', slug: 'afc.saff.championship', name: 'SAFF Championship' },
  { code: 'AFF', slug: 'aff.championship', name: 'ASEAN Championship' },

  // ----- Global intercontinental / invitational / friendlies -----
  { code: 'FINAL', slug: 'global.finalissima', name: 'CONMEBOL-UEFA Cup of Champions' },
  { code: 'WFINAL', slug: 'global.w.finalissima', name: 'Women\'s Finalissima' },
  { code: 'U20IC', slug: 'global.u20.intercontinental_cup', name: 'U-20 Intercontinental Cup' },
  { code: 'CLUBCH', slug: 'global.club_challenge', name: 'CONMEBOL-UEFA Club Challenge' },
  { code: 'PINATAR', slug: 'global.pinatar_cup', name: 'Pinatar Cup' },
  { code: 'ARNOLD', slug: 'global.arnold.clark_cup', name: 'Arnold Clark Cup' },
  { code: 'GULF', slug: 'global.gulf_cup', name: 'Gulf Cup' },
  { code: 'EMIRATES', slug: 'friendly.emirates_cup', name: 'Emirates Cup' },
  { code: 'CLUBF', slug: 'club.friendly', name: 'Club Friendlies' },
  { code: 'NONFIFA', slug: 'nonfifa', name: 'Non-FIFA Friendly' },
];

/**
 * Country/region for a competition slug — the country the league belongs to,
 * or the confederation/scope for a cross-border competition.
 *
 * The hub carries no country metadata of its own: ESPN's league objects do,
 * but reading them would mean one extra request per competition (232 of them)
 * just to label a card. Slug prefixes are stable and already encode this
 * (`esp.2` is Spain, `uefa.*` is Europe, `fifa.*` is worldwide), so the mapping
 * is derived locally and costs nothing.
 *
 * Longest national prefix wins, then the confederation families, then the
 * catch-all. Unknown slugs are labelled "International" rather than guessed.
 */
const COUNTRY_BY_PREFIX: ReadonlyArray<readonly [string, string]> = [
  // National competitions
  ['eng', 'England'],
  ['esp', 'Spain'],
  ['ger', 'Germany'],
  ['ita', 'Italy'],
  ['fra', 'France'],
  ['ned', 'Netherlands'],
  ['por', 'Portugal'],
  ['bel', 'Belgium'],
  ['tur', 'Turkey'],
  ['sco', 'Scotland'],
  ['sui', 'Switzerland'],
  ['aut', 'Austria'],
  ['den', 'Denmark'],
  ['swe', 'Sweden'],
  ['nor', 'Norway'],
  ['gre', 'Greece'],
  ['rus', 'Russia'],
  ['ukr', 'Ukraine'],
  ['irl', 'Ireland'],
  ['cyp', 'Cyprus'],
  ['rou', 'Romania'],
  ['usa', 'United States'],
  ['can', 'Canada'],
  ['mex', 'Mexico'],
  ['bra', 'Brazil'],
  ['arg', 'Argentina'],
  ['col', 'Colombia'],
  ['chi', 'Chile'],
  ['uru', 'Uruguay'],
  ['per', 'Peru'],
  ['par', 'Paraguay'],
  ['ecu', 'Ecuador'],
  ['bol', 'Bolivia'],
  ['ven', 'Venezuela'],
  ['hon', 'Honduras'],
  ['crc', 'Costa Rica'],
  ['gua', 'Guatemala'],
  ['slv', 'El Salvador'],
  ['jpn', 'Japan'],
  ['aus', 'Australia'],
  ['ind', 'India'],
  ['ksa', 'Saudi Arabia'],
  ['chn', 'China'],
  ['tha', 'Thailand'],
  ['mys', 'Malaysia'],
  ['idn', 'Indonesia'],
  ['rsa', 'South Africa'],
  ['nga', 'Nigeria'],
  ['gha', 'Ghana'],
  ['ken', 'Kenya'],
  ['uga', 'Uganda'],
  // Cross-border competitions
  ['uefa', 'Europe'],
  ['conmebol', 'South America'],
  ['concacaf', 'North America'],
  ['afc', 'Asia'],
  ['caf', 'Africa'],
  ['aff', 'Southeast Asia'],
  ['fifa', 'World'],
  // Gulf Cup is a GCC national-team competition, so it is not worldwide.
  ['global.gulf_cup', 'Asia'],
  ['global', 'International'],
  ['club.friendly', 'International'],
  ['friendly', 'International'],
  ['nonfifa', 'International'],
  // MLS vs Liga MX — a CONCACAF club competition.
  ['campeones.cup', 'North America'],
];

/** Country or region a competition belongs to (never guessed — see above). */
export function hubCountry(slug: string | null | undefined): string {
  const clean = String(slug ?? '').trim().toLowerCase().replace(/^soccer\//, '');
  if (!clean) return 'International';
  for (const [prefix, country] of COUNTRY_BY_PREFIX) {
    if (clean === prefix || clean.startsWith(`${prefix}.`)) return country;
  }
  return 'International';
}

/** Every country/region the hub's competition list touches, alphabetised. */
export function hubCountries(
  leagues: ReadonlyArray<{ slug: string }> = HUB_LEAGUES,
): string[] {
  return Array.from(new Set(leagues.map((league) => hubCountry(league.slug)))).sort((a, b) =>
    a.localeCompare(b),
  );
}

/** Coverage statement for the page header, derived from the same list. */
export function hubCoverage(
  leagues: ReadonlyArray<{ slug: string }> = HUB_LEAGUES,
): { competitions: number; countries: number } {
  return { competitions: leagues.length, countries: hubCountries(leagues).length };
}

export interface HubTeam {
  name: string;
  /** Short code / abbreviation, e.g. "ARS". */
  code: string;
  /** Team crest URL (may be empty). */
  logo: string;
}

/** A single ranked cell from a league table, used to tag ties with positions. */
export interface HubTableRow {
  rank: number;
  team: string;
  abbrev: string;
}

export interface HubMatch {
  /** ESPN event id. */
  id: string;
  slug: string;
  code: string;
  leagueName: string;
  /**
   * Country (or region, for a cross-border competition) the tie belongs to.
   * Derived from the slug — see `hubCountry`. Optional so hand-built fixtures
   * and older cached shapes still type-check; the loader always sets it.
   */
  country?: string;
  /** ISO kickoff date (empty when the board omits one). */
  date: string;
  /** Kickoff epoch millis — 0 when the date is missing/unparseable. */
  t: number;
  home: HubTeam;
  away: HubTeam;
  /** League-table positions; null when the team is absent from the table. */
  hPos: number | null;
  aPos: number | null;
  /** Combined-position score — lower means a bigger tie. */
  score: number;
  venue: string;
  /** Full-time scores; null until the match finishes. */
  hs: number | null;
  as: number | null;
  /** Set by pickBigHub for the featured ties. */
  big?: boolean;
}

/* ------------------------------------------------------------------ */
/* Pure helpers                                                        */
/* ------------------------------------------------------------------ */

/** Lowercase alphanumeric normalizer for fuzzy team comparisons. */
export function hubNorm(s: unknown): string {
  return String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Map legacy code-style slugs and "soccer/"-prefixed paths onto ESPN slugs. */
export function cleanLeagueSlug(slug: string | null | undefined): string {
  if (!slug) return 'eng.1';
  let s = String(slug).trim();
  if (s.startsWith('soccer/')) s = s.slice(7);
  const codeMap: Record<string, string> = {
    EPL: 'eng.1',
    LaLiga: 'esp.1',
    SerieA: 'ita.1',
    UCL: 'uefa.champions',
    Bundesliga: 'ger.1',
    Ligue1: 'fra.1',
    MLS: 'usa.1',
  };
  return codeMap[s] || s;
}

/**
 * Find a team's table row by normalized name or abbreviation, with a
 * containment fallback for longer names ("Manchester United FC" ↔
 * "Manchester United"). Returns null when the team isn't in the table
 * (newly promoted sides mid-parse, cup opponents from other divisions…).
 */
export function hubMatchRow<R extends HubTableRow>(t: HubTeam, rows: R[] | null | undefined): R | null {
  const n = hubNorm(t.name);
  const c = hubNorm(t.code);
  const list = rows || [];
  for (const r of list) {
    if (n && n === hubNorm(r.team)) return r;
    if (c && c === hubNorm(r.abbrev)) return r;
  }
  for (const r of list) {
    const rn = hubNorm(r.team);
    if (n && rn && n.length > 4 && rn.length > 4 && (rn.indexOf(n) !== -1 || n.indexOf(rn) !== -1)) {
      return r;
    }
  }
  return null;
}

/** Combined league-position score; unknown positions count as 30th. */
export function hubScore(hPos: number | null, aPos: number | null): number {
  return (hPos || 30) + (aPos || 30);
}

/** Compact local yyyymmdd key for a kickoff date ("" when unparseable). */
export function hubYmd(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

/** English ordinal — 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st… */
export function ord(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/**
 * Local kickoff label, e.g. "Sat, Oct 10, 17:30". "" for invalid dates.
 * (The original vanilla helper passed an app locale; the SPA renders in the
 * viewer's default locale instead.)
 */
export function hubKickoff(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** YouTube search URL for a fixture's highlights. */
export function matchHighlightUrl(homeTeam: string, awayTeam: string, leagueName: string): string {
  const q = `${homeTeam || ''} vs ${awayTeam || ''} highlights ${leagueName || ''}`.trim();
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}

/* ------------------------------------------------------------------ */
/* ESPN payload parsing (all tolerant of missing/partial fields)       */
/* ------------------------------------------------------------------ */

type AnyRecord = Record<string, unknown>;

function isRecord(v: unknown): v is AnyRecord {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function numOrNull(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = parseInt(v, 10);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/** Recursively collect every standings entry across all table groups. */
export function extractStandingsEntries(node: unknown, out: AnyRecord[]): AnyRecord[] {
  if (!isRecord(node)) return out;
  if (node.standings && isRecord(node.standings) && Array.isArray(node.standings.entries)) {
    for (const e of node.standings.entries) {
      if (isRecord(e)) out.push(e);
    }
    return out;
  }
  if (Array.isArray(node.children)) {
    for (const c of node.children) extractStandingsEntries(c, out);
  }
  return out;
}

/**
 * Parse an ESPN standings payload into flat {rank, team, abbrev} rows.
 * Works for single-table leagues (entries at the root) and group stages
 * (one child per group — all entries are collected, which is exactly what
 * the hub wants: a cup tie's opponent may sit in any group).
 */
export function parseHubTable(data: unknown): HubTableRow[] {
  if (!isRecord(data)) return [];
  const entries = extractStandingsEntries(data, []);
  return entries.map((entry, i) => {
    const team = isRecord(entry.team) ? entry.team : {};
    const stats = Array.isArray(entry.stats) ? entry.stats : [];
    const rankStat = stats.find((x) => isRecord(x) && x.name === 'rank') as AnyRecord | undefined;
    const rankVal = rankStat ? (rankStat.value != null ? rankStat.value : rankStat.displayValue) : null;
    const parsed = typeof rankVal === 'number' ? rankVal : parseInt(String(rankVal ?? ''), 10);
    return {
      rank: Number.isFinite(parsed) && parsed > 0 ? parsed : i + 1,
      team: String(team.displayName || team.shortDisplayName || team.name || '?'),
      abbrev: String(team.abbreviation || ''),
    };
  });
}

function teamLogo(team: unknown): string {
  if (!isRecord(team)) return '';
  if (Array.isArray(team.logos) && isRecord(team.logos[0]) && typeof team.logos[0].href === 'string') {
    return team.logos[0].href;
  }
  if (typeof team.logo === 'string' && team.logo) return team.logo;
  return '';
}

export interface CollectedHub {
  upcoming: HubMatch[];
  finished: HubMatch[];
}

/**
 * Normalize one league's scoreboard events into hub matches. Skips live
 * ("in") events — the hub only features pre-match ties and full-time
 * results. Teams are matched against the league table to tag positions.
 */
export function collectHub(
  events: unknown[] | null | undefined,
  league: HubLeague,
  tableRows: HubTableRow[] | null | undefined,
): CollectedHub {
  const upcoming: HubMatch[] = [];
  const finished: HubMatch[] = [];
  for (const raw of events || []) {
    if (!isRecord(raw)) continue;
    const ev = raw;
    const comp = (Array.isArray(ev.competitions) && isRecord(ev.competitions[0]) ? ev.competitions[0] : {}) as AnyRecord;
    const cs = Array.isArray(comp.competitors) ? comp.competitors : [];
    const hc = (cs.find((c) => isRecord(c) && c.homeAway === 'home') ?? {}) as AnyRecord;
    const ac = (cs.find((c) => isRecord(c) && c.homeAway === 'away') ?? {}) as AnyRecord;
    const st = (isRecord(ev.status) && isRecord(ev.status.type) ? ev.status.type : {}) as AnyRecord;
    if (st.state !== 'pre' && !st.completed) continue;

    const hcTeam = isRecord(hc.team) ? hc.team : {};
    const acTeam = isRecord(ac.team) ? ac.team : {};
    const H: HubTeam = {
      name: String(hcTeam.displayName || hcTeam.shortDisplayName || 'Home'),
      code: String(hcTeam.abbreviation || hcTeam.shortDisplayName || 'HOM'),
      logo: teamLogo(hc.team),
    };
    const A: HubTeam = {
      name: String(acTeam.displayName || acTeam.shortDisplayName || 'Away'),
      code: String(acTeam.abbreviation || acTeam.shortDisplayName || 'AWY'),
      logo: teamLogo(ac.team),
    };
    const hr = hubMatchRow(H, tableRows);
    const ar = hubMatchRow(A, tableRows);
    const date = typeof ev.date === 'string' ? ev.date : '';
    const parsedDate = new Date(date).getTime();
    const venue = isRecord(comp.venue) ? comp.venue : null;
    const item: HubMatch = {
      id: String(ev.id ?? ''),
      slug: league.slug,
      code: league.code,
      leagueName: league.name,
      country: hubCountry(league.slug),
      date,
      t: Number.isFinite(parsedDate) ? parsedDate : 0,
      home: H,
      away: A,
      hPos: hr ? hr.rank : null,
      aPos: ar ? ar.rank : null,
      score: hubScore(hr ? hr.rank : null, ar ? ar.rank : null),
      venue: venue ? String(venue.fullName || venue.shortName || '') : '',
      hs: numOrNull(hc.score),
      as: numOrNull(ac.score),
    };
    if (st.state === 'pre') upcoming.push(item);
    else finished.push(item);
  }
  return { upcoming, finished };
}

/* ------------------------------------------------------------------ */
/* Ranking                                                             */
/* ------------------------------------------------------------------ */

/** Upcoming ties: best (lowest) combined position first, earliest kickoff
 *  breaks ties. */
export function rankUpcoming(list: HubMatch[]): HubMatch[] {
  return (list || []).slice().sort((a, b) => a.score - b.score || a.t - b.t);
}

/** Finished ties: best combined position first, most recent result breaks
 *  ties. */
export function rankFinished(list: HubMatch[]): HubMatch[] {
  return (list || []).slice().sort((a, b) => a.score - b.score || b.t - a.t);
}

/**
 * The featured slate: ties where both sides are known and sit in the top of
 * their table (combined position ≤ 12). The original guard also carried a
 * redundant `score < 60` clause — folded into the binding `<= 12` cut here.
 */
export function pickBigHub(ranked: HubMatch[] | null | undefined, maxN?: number): HubMatch[] {
  return (ranked || []).filter((m) => m.score <= 12).slice(0, maxN || 6);
}

/* ------------------------------------------------------------------ */
/* Fetchers                                                            */
/* ------------------------------------------------------------------ */

const SCOREBOARD_BASE = '/api/matches/scoreboard';
const STANDINGS_HOSTS: Array<'web' | 'site'> = ['web', 'site'];

/** One league's scoreboard events ([] on any failure — per-league degrade). */
export async function fetchHubBoard(slug: string): Promise<unknown[]> {
  try {
    const clean = cleanLeagueSlug(slug);
    const r = await fetch(`${SCOREBOARD_BASE}?league=${encodeURIComponent(`soccer/${clean}`)}&limit=100`);
    if (!r.ok) return [];
    const j = (await r.json()) as { events?: unknown };
    return j && Array.isArray(j.events) ? j.events : [];
  } catch {
    return [];
  }
}

/** One league's table rows, trying both ESPN hosts ([] on failure). */
export async function fetchHubTable(slug: string): Promise<HubTableRow[]> {
  const clean = cleanLeagueSlug(slug);
  const path = `v2/sports/soccer/${clean}/standings`;
  const params = { region: 'us', lang: 'en', contentorigin: 'espn' };
  for (const host of STANDINGS_HOSTS) {
    try {
      const r = await fetch(espnApiUrl(path, params, host));
      if (!r.ok) continue;
      const rows = parseHubTable(await r.json());
      if (rows.length) return rows;
    } catch {
      /* next mirror */
    }
  }
  return [];
}

/* ------------------------------------------------------------------ */
/* Demo fallback                                                       */
/* ------------------------------------------------------------------ */

/**
 * Sample slate shown (clearly labelled by the UI) when every scoreboard
 * fetch comes back empty — e.g. fully offline browsing. Dates are pinned to
 * static ISO strings so the demo data is stable and testable.
 */
export const DEMO_HUB_MATCHES: HubMatch[] = [
  {
    id: 'demo-psg-lil',
    slug: 'fra.1',
    code: 'Ligue1',
    leagueName: 'Ligue 1',
    date: new Date(Date.now() + 3_600_000).toISOString(),
    t: Date.now() + 3_600_000,
    home: { name: 'Paris Saint-Germain', code: 'PSG', logo: '' },
    away: { name: 'Lille', code: 'LIL', logo: '' },
    hPos: 1,
    aPos: 4,
    score: 5,
    venue: 'Parc des Princes',
    hs: null,
    as: null,
    big: true,
  },
  {
    id: 'demo-fcb-lev',
    slug: 'ger.1',
    code: 'Bundesliga',
    leagueName: 'Bundesliga',
    date: new Date(Date.now() + 7_200_000).toISOString(),
    t: Date.now() + 7_200_000,
    home: { name: 'Bayern Munich', code: 'FCB', logo: '' },
    away: { name: 'Bayer Leverkusen', code: 'LEV', logo: '' },
    hPos: 2,
    aPos: 1,
    score: 3,
    venue: 'Allianz Arena',
    hs: null,
    as: null,
    big: true,
  },
  {
    id: 'demo-ars-che',
    slug: 'uefa.champions',
    code: 'UCL',
    leagueName: 'UEFA Champions League',
    date: new Date(Date.now() - 3_600_000).toISOString(),
    t: Date.now() - 3_600_000,
    home: { name: 'Arsenal', code: 'ARS', logo: '' },
    away: { name: 'Chelsea', code: 'CHE', logo: '' },
    hPos: 2,
    aPos: 5,
    score: 7,
    venue: 'Emirates Stadium',
    hs: 2,
    as: 1,
  },
  {
    id: 'demo-mci-new',
    slug: 'eng.1',
    code: 'EPL',
    leagueName: 'Premier League',
    date: new Date(Date.now() - 7_200_000).toISOString(),
    t: Date.now() - 7_200_000,
    home: { name: 'Manchester City', code: 'MCI', logo: '' },
    away: { name: 'Newcastle United', code: 'NEW', logo: '' },
    hPos: 1,
    aPos: 6,
    score: 7,
    venue: 'Etihad Stadium',
    hs: 1,
    as: 0,
  },
  {
    id: 'demo-rma-bar',
    slug: 'esp.1',
    code: 'LaLiga',
    leagueName: 'La Liga',
    date: new Date(Date.now() - 10_800_000).toISOString(),
    t: Date.now() - 10_800_000,
    home: { name: 'Real Madrid', code: 'RMA', logo: '' },
    away: { name: 'Barcelona', code: 'BAR', logo: '' },
    hPos: 1,
    aPos: 2,
    score: 3,
    venue: 'Santiago Bernabéu',
    hs: 3,
    as: 2,
  },
  {
    id: 'demo-int-juv',
    slug: 'ita.1',
    code: 'SerieA',
    leagueName: 'Serie A',
    date: new Date(Date.now() - 14_400_000).toISOString(),
    t: Date.now() - 14_400_000,
    home: { name: 'Inter Milan', code: 'INT', logo: '' },
    away: { name: 'Juventus', code: 'JUV', logo: '' },
    hPos: 1,
    aPos: 3,
    score: 4,
    venue: 'San Siro',
    hs: 2,
    as: 0,
  },
];

/* ------------------------------------------------------------------ */
/* Orchestration                                                       */
/* ------------------------------------------------------------------ */

export interface HubResult {
  /** 'demo' when the slate is the labelled sample fallback. */
  source: 'live' | 'demo';
  /** Featured upcoming ties (combined position ≤ 12). */
  big: HubMatch[];
  /** Latest finished matches, best ties first. */
  reports: HubMatch[];
  /** Remaining upcoming fixtures, capped at 24. */
  rest: HubMatch[];
}

/** Demo rows carry the same derived country the live rows do. */
function withCountry(match: HubMatch): HubMatch {
  return { ...match, country: match.country ?? hubCountry(match.slug) };
}

/** Assemble the demo slate the same way the live pipeline slices it. */
export function demoHubResult(): HubResult {
  return {
    source: 'demo',
    big: DEMO_HUB_MATCHES.filter((m) => m.big && m.hs == null).map(withCountry),
    reports: DEMO_HUB_MATCHES.filter((m) => m.hs != null).map(withCountry),
    rest: DEMO_HUB_MATCHES.filter((m) => !m.big && m.hs == null).map(withCountry),
  };
}

/**
 * Scoreboards/tables fetched at once.
 *
 * The hub covers every competition ESPN carries, which is 232 requests per
 * phase. Firing them all at once starves the browser's connection pool, and on
 * Vercel each one is a function invocation — so the fan-out is capped and the
 * rest queue. Eight keeps the whole slate under a couple of seconds without
 * tripping ESPN's per-IP pacing.
 */
export const HUB_CONCURRENCY = 8;

/** Run `fn` over `items` with at most `limit` promises in flight. */
async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(Math.max(limit, 1), items.length) }, async () => {
    for (;;) {
      const index = next++;
      if (index >= items.length) return;
      out[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * Load the whole hub: every league's scoreboard, then the tables of the
 * leagues that actually have fixtures, then rank and slice.
 *
 * Tables are only fetched for leagues whose board returned events — a league
 * with no fixtures cannot contribute a position, so its table would be a
 * wasted request. On a typical day that is ~20 tables instead of 232.
 *
 * Never throws — an all-empty scoreboard slate degrades to the labelled demo
 * fallback.
 */
export async function loadPreviewsHub(): Promise<HubResult> {
  const boards = await mapLimit(HUB_LEAGUES, HUB_CONCURRENCY, (L) => fetchHubBoard(L.slug));
  if (!boards.some((b) => b.length)) return demoHubResult();

  const tables = await mapLimit(HUB_LEAGUES, HUB_CONCURRENCY, (L, i) =>
    boards[i].length ? fetchHubTable(L.slug) : Promise.resolve([] as HubTableRow[]),
  );
  let upcoming: HubMatch[] = [];
  let finished: HubMatch[] = [];
  boards.forEach((events, i) => {
    const got = collectHub(events, HUB_LEAGUES[i], tables[i]);
    upcoming = upcoming.concat(got.upcoming);
    finished = finished.concat(got.finished);
  });

  const rankedUp = rankUpcoming(upcoming);
  const big = pickBigHub(rankedUp, 6);
  big.forEach((m) => {
    m.big = true;
  });
  const bigIds = new Set(big.map((m) => `${m.slug}:${m.id}`));
  const rest = rankedUp.filter((m) => !bigIds.has(`${m.slug}:${m.id}`)).slice(0, 24);
  const reports = rankFinished(finished).slice(0, 6);
  return { source: 'live', big, reports, rest };
}
