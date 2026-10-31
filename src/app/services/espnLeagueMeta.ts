import { espnApiUrl } from './espnProxy';
// ESPN league metadata: country flag, league crest, and current season year.
//
// The core-API league object is the only ESPN surface that carries a league's
// country flag (`country.flag.href`) and crest (`logos[0].href`), plus the
// current `season.year` the leaders endpoint requires. Everything is cached
// for the session — none of it changes mid-season. Never throws: leagues the
// mapping doesn't know (or fetches that fail) resolve to null and the UI
// falls back to text-only league labels.

export interface EspnLeagueRef {
  sportPath: string;
  slug: string;
  label: string;
}

interface SlugRule {
  match: RegExp;
  /** Null explicitly blocks a false-positive mapping (see the "blocked"
   * section): a league ESPN does not carry must stay unidentified rather
   * than be labelled with the wrong competition's flag and crest. */
  ref: EspnLeagueRef | null;
}

// Ordered: specific competitions before their generic substrings — the order
// below is load-bearing. Traps it has to survive:
//   • AFC/CAF/CONCACAF "Champions League" must beat plain "champions league"
//     ("AFC Champions League Elite" would otherwise map to uefa.champions).
//   • "FIFA Club World Cup" must beat "World Cup".
//   • "(UEFA Europa) Conference League" must beat "europa league".
//   • South American leagues that reuse European division names must beat
//     them ("Chile Primera División" is not La Liga, "Brasileirão Série A"
//     is not Serie A), so they sit above the Iberia/Italy sections.
//   • "Scottish Championship" must beat the generic "Championship" (eng.2);
//     likewise Scottish cups/divisions before "FA Cup", "League One", ….
//   • "Austrian Bundesliga" must beat "Bundesliga" — and its slug is aut.1
//     (aus.1 is the Australian A-League Men, a pre-existing mistake that
//     showed the Australia flag/crest next to Austrian fixtures).
//   • South Africa's "Betway Premiership" must beat the generic Scottish
//     "premiership" rule.
//   • "Premier League" is anchored so "Kenyan/Egyptian Premier League" do
//     not become eng.1 (see the blocked section for what ESPN has no league
//     for).
//   • Cups before their parent leagues ("Copa del Rey" before La Liga).
//   • Qualifying boards before their parent competitions ("Women's World
//     Cup Qualifying" before the Women's World Cup; "Conference League
//     Qualifying" before Conference/Europa League; "AFCON Qualifying"
//     before AFCON).
//   • "USL League One"/"USL Super League" before the English "League One"
//     and generic "USL" rules, and \bcaf\b anchors so "Concacaf" never
//     resolves to CAF boards.
//
// Competition strings arrive as "<competition_name> · <competition_cluster>"
// from the scores feed, or as free-form provider labels from the streams
// feed (e.g. "England Premier League", "Saudi Pro League"). First match wins.
//
// Slugs come from the Public-ESPN-API reference:
//   https://github.com/pseudo-r/Public-ESPN-API/blob/main/docs/sports/soccer.md
const SLUG_RULES: SlugRule[] = [
  // ── FIFA / global ─────────────────────────────────────────────────────────
  { match: /women'?s world cup qual.*(uefa)\b|uefa women'?s world cup qual/i, ref: { sportPath: 'soccer', slug: 'fifa.wworldq.uefa', label: "Women's WC Qualifying UEFA" } },
  { match: /women'?s world cup qual|\bwwcq\b|wwc qual.*playoff/i, ref: { sportPath: 'soccer', slug: 'fifa.wwcq.ply', label: "Women's WC Qualifying Playoff" } },
  { match: /women'?s world cup/i, ref: { sportPath: 'soccer', slug: 'fifa.wwc', label: "Women's World Cup" } },
  { match: /club world cup/i, ref: { sportPath: 'soccer', slug: 'fifa.cwc', label: 'Club World Cup' } },
  // ── FIFA women's & youth surfaces BEFORE the generic world-cup rules they
  //    are substrings of ("Women's World Cup Qualifying" contains
  //    "world cup qualif", "U-20 World Cup" contains "World Cup").
  { match: /women'?s olympic|olympic(s)? women/i, ref: { sportPath: 'soccer', slug: 'fifa.w.olympics', label: "Women's Olympic Football" } },
  { match: /women'?s.*u[- ]?17|u[- ]?17 women/i, ref: { sportPath: 'soccer', slug: 'fifa.wworld.u17', label: "FIFA U-17 Women's World Cup" } },
  { match: /u[- ]?20 world cup|under[- ]?20 world cup/i, ref: { sportPath: 'soccer', slug: 'fifa.world.u20', label: 'FIFA U-20 World Cup' } },
  { match: /u[- ]?17 world cup|under[- ]?17 world cup/i, ref: { sportPath: 'soccer', slug: 'fifa.world.u17', label: 'FIFA U-17 World Cup' } },
  { match: /shebelieves/i, ref: { sportPath: 'soccer', slug: 'fifa.shebelieves', label: 'SheBelieves Cup' } },
  { match: /fifa women'?s champions cup|women'?s champions cup/i, ref: { sportPath: 'soccer', slug: 'fifa.w.champions_cup', label: "FIFA Women's Champions Cup" } },
  { match: /intercontinental cup/i, ref: { sportPath: 'soccer', slug: 'fifa.intercontinental_cup', label: 'FIFA Intercontinental Cup' } },
  // Confederation-prefixed WC qualifying strings land on the zone-specific
  // board (the app now polls each confederation slate directly).
  { match: /world cup qual.*(uefa|europe)/i, ref: { sportPath: 'soccer', slug: 'fifa.worldq.uefa', label: 'WC Qualifying UEFA' } },
  { match: /world cup qual.*(caf|africa)/i, ref: { sportPath: 'soccer', slug: 'fifa.worldq.caf', label: 'WC Qualifying CAF' } },
  { match: /world cup qual.*(afc|asia)/i, ref: { sportPath: 'soccer', slug: 'fifa.worldq.afc', label: 'WC Qualifying AFC' } },
  { match: /world cup qual.*(concacaf|north america|central america|caribbea)/i, ref: { sportPath: 'soccer', slug: 'fifa.worldq.concacaf', label: 'WC Qualifying Concacaf' } },
  { match: /world cup qual.*(conmebol|south america)/i, ref: { sportPath: 'soccer', slug: 'fifa.worldq.conmebol', label: 'WC Qualifying CONMEBOL' } },
  { match: /world cup qual.*(ofc|oceani)/i, ref: { sportPath: 'soccer', slug: 'fifa.worldq.ofc', label: 'WC Qualifying OFC' } },
  { match: /world cup qualif/i, ref: { sportPath: 'soccer', slug: 'fifa.worldq', label: 'World Cup Qualifying' } },
  { match: /olympics? (men|women)?\s*football/i, ref: { sportPath: 'soccer', slug: 'fifa.olympics', label: 'Olympic Football' } },
  { match: /world cup/i, ref: { sportPath: 'soccer', slug: 'fifa.world', label: 'World Cup' } },

  // ── International tournaments.
  { match: /afcon.*qual|african? cup of nations qual|african? nations cup qual/i, ref: { sportPath: 'soccer', slug: 'caf.nations_qual', label: 'Africa Cup of Nations Qualifying' } },
  { match: /african? cup of nations|\bafcon\b/i, ref: { sportPath: 'soccer', slug: 'caf.nations', label: 'Africa Cup of Nations' } },
  { match: /caf confederations? cup|\bconfed\b/i, ref: { sportPath: 'soccer', slug: 'caf.confed', label: 'CAF Confederation Cup' } },
  { match: /libertadores/i, ref: { sportPath: 'soccer', slug: 'conmebol.libertadores', label: 'Copa Libertadores' } },
  { match: /recopa sudamericana|\brecopa\b/i, ref: { sportPath: 'soccer', slug: 'conmebol.recopa', label: 'CONMEBOL Recopa' } },
  { match: /sudamericana/i, ref: { sportPath: 'soccer', slug: 'conmebol.sudamericana', label: 'Copa Sudamericana' } },
  { match: /copa (am[eé]rica|america) femenina|women'?s copa (am[eé]rica|america)/i, ref: { sportPath: 'soccer', slug: 'conmebol.america.femenina', label: 'Copa América Femenina' } },
  { match: /copa américa qual|copa america qual/i, ref: { sportPath: 'soccer', slug: 'conmebol.america_qual', label: 'Copa América Qualifying' } },
  { match: /copa américa|copa america/i, ref: { sportPath: 'soccer', slug: 'conmebol.america', label: 'Copa América' } },
  { match: /finalissima/i, ref: { sportPath: 'soccer', slug: 'global.finalissima', label: 'Finalissima' } },
  { match: /concacaf nations league/i, ref: { sportPath: 'soccer', slug: 'concacaf.nations.league', label: 'CONCACAF Nations League' } },
  { match: /women'?s nations league/i, ref: { sportPath: 'soccer', slug: 'uefa.w.nations', label: "UEFA Women's Nations League" } },
  { match: /nations league/i, ref: { sportPath: 'soccer', slug: 'uefa.nations', label: 'Nations League' } },
  // Scoped to the UEFA youth championships so club "U21 League"/
  // "Under-21 Cup" labels don't collide with the national-team boards.
  { match: /(european )?under[- ]?21 champ.*qual|euro(opean)? u[- ]?21 qual|u[- ]?21 euro qual/i, ref: { sportPath: 'soccer', slug: 'uefa.euro_u21_qual', label: 'Euro U-21 Qualifying' } },
  { match: /(uefa )?(european )?under[- ]?21 champ|euro(opean)? u[- ]?21$|\bu21\b.*euro|euro.*\bu21\b/i, ref: { sportPath: 'soccer', slug: 'uefa.euro_u21', label: 'Euro Under-21 Championship' } },
  { match: /(uefa )?(european )?under[- ]?19 champ|euro(opean)? u[- ]?19|\bu19\b.*euro|euro.*\bu19\b/i, ref: { sportPath: 'soccer', slug: 'uefa.euro.u19', label: 'Euro Under-19 Championship' } },
  { match: /women'?s euro|uefa women'?s (euro|champ)|\bweuro\b/i, ref: { sportPath: 'soccer', slug: 'uefa.weuro', label: "UEFA Women's European Championship" } },
  { match: /euro(pean championship)? qualif|\beuroq\b/i, ref: { sportPath: 'soccer', slug: 'uefa.euroq', label: 'Euro Qualifying' } },
  { match: /european championship|uefa euro\b|euros?\s*(?:20\d\d)/i, ref: { sportPath: 'soccer', slug: 'uefa.euro', label: 'European Championship' } },

  // ── Continental club competitions BEFORE generic "champions league" so AFC
  //    and CAF variants do not fall through to uefa.champions.
  { match: /women'?s champions league/i, ref: { sportPath: 'soccer', slug: 'uefa.wchampions', label: "Women's Champions League" } },
  { match: /afc champions league elite|afc elite/i, ref: { sportPath: 'soccer', slug: 'afc.champions', label: 'AFC Champions League Elite' } },
  { match: /afc cup|afc champions league two/i, ref: { sportPath: 'soccer', slug: 'afc.cup', label: 'AFC Champions League Two' } },
  { match: /afc champions/i, ref: { sportPath: 'soccer', slug: 'afc.champions', label: 'AFC Champions League Elite' } },
  // \bcaf\b so "Concacaf Champions" can't hit the CAF board via the
  // "…ca|caf champions" substring.
  { match: /\bcaf\b champions|african champions/i, ref: { sportPath: 'soccer', slug: 'caf.champions', label: 'CAF Champions League' } },
  { match: /concacaf w champions/i, ref: { sportPath: 'soccer', slug: 'concacaf.w.champions_cup', label: 'CONCACAF W Champions Cup' } },
  { match: /concacaf champions/i, ref: { sportPath: 'soccer', slug: 'concacaf.champions', label: 'CONCACAF Champions Cup' } },
  // UEFA qualifying boards before their parent competitions —
  // "Conference League Qualifying" contains both "conference league" and
  // "europa league", so it must win first; same for UCL/UEL qualifying.
  { match: /conference league qual|uecl qual/i, ref: { sportPath: 'soccer', slug: 'uefa.europa.conf_qual', label: 'Conference League Qualifying' } },
  { match: /champions league qual|ucl qual/i, ref: { sportPath: 'soccer', slug: 'uefa.champions_qual', label: 'Champions League Qualifying' } },
  { match: /europa league qual|uel qual/i, ref: { sportPath: 'soccer', slug: 'uefa.europa_qual', label: 'Europa League Qualifying' } },
  { match: /champions league|\bucl\b/i, ref: { sportPath: 'soccer', slug: 'uefa.champions', label: 'Champions League' } },
  { match: /conference league|\buecl\b/i, ref: { sportPath: 'soccer', slug: 'uefa.europa.conf', label: 'Conference League' } },
  { match: /europa league|\buel\b/i, ref: { sportPath: 'soccer', slug: 'uefa.europa', label: 'Europa League' } },
  { match: /uefa super cup/i, ref: { sportPath: 'soccer', slug: 'uefa.super_cup', label: 'UEFA Super Cup' } },
  { match: /concacaf w gold|women'?s gold cup/i, ref: { sportPath: 'soccer', slug: 'concacaf.w.gold', label: 'CONCACAF W Gold Cup' } },
  { match: /concacaf gold cup|\bgold cup\b/i, ref: { sportPath: 'soccer', slug: 'concacaf.gold', label: 'Gold Cup' } },
  { match: /leagues cup/i, ref: { sportPath: 'soccer', slug: 'concacaf.leagues.cup', label: 'Leagues Cup' } },
  { match: /campeones cup/i, ref: { sportPath: 'soccer', slug: 'campeones.cup', label: 'Campeones Cup' } },
  { match: /afc asian cup|\basian cup\b/i, ref: { sportPath: 'soccer', slug: 'afc.asian.cup', label: 'AFC Asian Cup' } },

  // ── Friendlies — club before international (both contain "friendly").
  // Non-FIFA and gender/age-specific friendly slates first: "Non-FIFA
  // Friendly" contains "fifa friendly", and youth/women's slugs share the
  // plain "international friendly" wording.
  { match: /non-?fifa/i, ref: { sportPath: 'soccer', slug: 'nonfifa', label: 'Non-FIFA Friendly' } },
  { match: /u[- ]?20.*friendl|under[- ]?20.*friendl/i, ref: { sportPath: 'soccer', slug: 'fifa.u20.friendly', label: 'International U20 Friendly' } },
  { match: /u[- ]?21.*friendl|under[- ]?21.*friendl/i, ref: { sportPath: 'soccer', slug: 'fifa.friendly_u21', label: 'Under-21 International Friendly' } },
  { match: /women'?s international friendl|international women'?s friendl/i, ref: { sportPath: 'soccer', slug: 'fifa.friendly.w', label: "Women's International Friendly" } },
  { match: /emirates cup/i, ref: { sportPath: 'soccer', slug: 'friendly.emirates_cup', label: 'Emirates Cup' } },
  { match: /international champions cup/i, ref: { sportPath: 'soccer', slug: 'global.champs_cup', label: 'International Champions Cup' } },
  { match: /u\.s\. soccer games|us soccer games|\bussf\b/i, ref: { sportPath: 'soccer', slug: 'generic.ussf', label: 'U.S. Soccer Games' } },
  { match: /club[- ]friendly|club friendlies/i, ref: { sportPath: 'soccer', slug: 'club.friendly', label: 'Club Friendly' } },
  { match: /international friendly|international friendlies|fifa friendly|\bfriendlies\b/i, ref: { sportPath: 'soccer', slug: 'fifa.friendly', label: 'International Friendly' } },

  // ── Explicit blocks: competitions ESPN has no league surface for must NOT
  //    fall through to a partially matching rule — unidentified beats
  //    mislabelled (e.g. "Egyptian Premier League" contains "premier league";
  //    "Serbia SuperLiga" contains "superliga"; "Tunisia Ligue 1" contains
  //    "ligue 1").
  { match: /egypt(ian)? premier/i, ref: null },
  { match: /qatar stars|qatari stars|\bqsl\b/i, ref: null },
  { match: /uae pro|arabian gulf|uae league/i, ref: null },
  { match: /botola|moroccan premier/i, ref: null },
  { match: /tunisia(n)? ligue|algeri[ae]n? ligue|ivory coast|côte d'ivoire/i, ref: null },
  { match: /kenya(n)? premier|zambia(n)? super|uganda(n)? premier|tanzania(n)? premier|zimbabwe(n)? premier|rwanda/i, ref: null },
  { match: /ukrainian premier|vyshcha liha|ukraine/i, ref: null },
  { match: /belarus(ian)? premier|vysshaya liga/i, ref: null },
  { match: /kazakhstan premier|kazakh premier|\bkpl\b/i, ref: null },
  { match: /vietnam v.?league|v.league/i, ref: null },
  { match: /uzbekistan super|uzbek super/i, ref: null },
  { match: /serbia(n)? super|srpska liga|northern ireland|nifl|danske/i, ref: null },

  // ── South American domestic leagues BEFORE the European ones they steal
  //    names from ("Primera División"/Chile, "Serie A"/Brazil, "Primera A").
  { match: /copa do brasil|brazilian cup/i, ref: { sportPath: 'soccer', slug: 'bra.copa_do_brazil', label: 'Copa do Brasil' } },
  { match: /brasileir[aã]o?[ -]?s[eé]rie b|brazilian serie b|brazil serie b/i, ref: { sportPath: 'soccer', slug: 'bra.2', label: 'Brasileirão Série B' } },
  { match: /brasileir|campeonato brasileiro|brazil(ian)? serie a1?|brazil campeonato/i, ref: { sportPath: 'soccer', slug: 'bra.1', label: 'Brasileirão' } },
  { match: /copa argentina/i, ref: { sportPath: 'soccer', slug: 'arg.copa', label: 'Copa Argentina' } },
  { match: /argentina|argentine|liga profesional/i, ref: { sportPath: 'soccer', slug: 'arg.1', label: 'Liga Profesional' } },
  { match: /chilean|chile/i, ref: { sportPath: 'soccer', slug: 'chi.1', label: 'Chilean Primera División' } },
  { match: /colombia|categoría primera|liga betplay/i, ref: { sportPath: 'soccer', slug: 'col.1', label: 'Colombian Primera A' } },
  { match: /peruvian|\bperu\b/i, ref: { sportPath: 'soccer', slug: 'per.1', label: 'Peruvian Liga 1' } },
  { match: /uruguay/i, ref: { sportPath: 'soccer', slug: 'uru.1', label: 'Liga AUF Uruguaya' } },
  { match: /ecuador/i, ref: { sportPath: 'soccer', slug: 'ecu.1', label: 'LigaPro Ecuador' } },
  { match: /venezuelan|\bvenezuela\b/i, ref: { sportPath: 'soccer', slug: 'ven.1', label: 'Venezuelan Primera División' } },
  { match: /bolivia/i, ref: { sportPath: 'soccer', slug: 'bol.1', label: 'Bolivian Liga Profesional' } },
  { match: /paraguay/i, ref: { sportPath: 'soccer', slug: 'par.1', label: 'Paraguayan Primera División' } },

  // ── Africa: South Africa's sponsored "Betway Premiership" must beat the
  //    generic Scottish "premiership" rule below.
  { match: /south african premier(ship)?|south africa premier|\bbetway\b/i, ref: { sportPath: 'soccer', slug: 'rsa.1', label: 'South African Premiership' } },
  { match: /nigerian professional|nigeria premier(ship)?|\bnpfl\b/i, ref: { sportPath: 'soccer', slug: 'nga.1', label: 'Nigerian Premier League' } },
  { match: /ghana(ian)? premier/i, ref: { sportPath: 'soccer', slug: 'gha.1', label: 'Ghanaian Premier League' } },

  // ── Scotland: specific Scottish competitions BEFORE the English ones they
  //    share words with ("Scottish Cup" must not become "FA Cup", …).
  { match: /scottish cup|scottish fa cup/i, ref: { sportPath: 'soccer', slug: 'sco.tennents', label: 'Scottish Cup' } },
  { match: /scottish league cup|\bcis cup\b/i, ref: { sportPath: 'soccer', slug: 'sco.cis', label: 'Scottish League Cup' } },
  { match: /scottish (league )?challenge cup|spfl trust/i, ref: { sportPath: 'soccer', slug: 'sco.challenge', label: 'Scottish League Challenge Cup' } },
  { match: /scottish championship/i, ref: { sportPath: 'soccer', slug: 'sco.2', label: 'Scottish Championship' } },
  { match: /scottish league one/i, ref: { sportPath: 'soccer', slug: 'sco.3', label: 'Scottish League One' } },
  { match: /scottish league two/i, ref: { sportPath: 'soccer', slug: 'sco.4', label: 'Scottish League Two' } },

  // ── England. "Premier League" anchored so foreign premier leagues can't
  //    collide with the top flight (Kenya, Egypt etc are blocked above, but
  //    belt-and-braces for unknown ones like "Botswana Premier League").
  { match: /women'?s (fa )?community shield/i, ref: { sportPath: 'soccer', slug: 'eng.w.charity', label: "Women's FA Community Shield" } },
  { match: /community shield/i, ref: { sportPath: 'soccer', slug: 'eng.charity', label: 'Community Shield' } },
  { match: /women'?s fa cup/i, ref: { sportPath: 'soccer', slug: 'eng.w.fa', label: "Women's FA Cup" } },
  { match: /fa cup/i, ref: { sportPath: 'soccer', slug: 'eng.fa', label: 'FA Cup' } },
  { match: /carabao|efl cup|league cup/i, ref: { sportPath: 'soccer', slug: 'eng.league_cup', label: 'EFL Cup' } },
  { match: /efl trophy|bristol street/i, ref: { sportPath: 'soccer', slug: 'eng.trophy', label: 'EFL Trophy' } },
  // USL's "League One" tier must be claimed before the English "/league one/"
  // rule (and its "Super League" before the "\busl\b" rule further down).
  { match: /usl league one|usl l1/i, ref: { sportPath: 'soccer', slug: 'usa.usl.l1', label: 'USL League One' } },
  { match: /usl super league/i, ref: { sportPath: 'soccer', slug: 'usa.w.usl.1', label: 'USL Super League' } },
  { match: /league one|\befl 1\b/i, ref: { sportPath: 'soccer', slug: 'eng.3', label: 'League One' } },
  { match: /league two|\befl 2\b/i, ref: { sportPath: 'soccer', slug: 'eng.4', label: 'League Two' } },
  { match: /championship/i, ref: { sportPath: 'soccer', slug: 'eng.2', label: 'Championship' } },
  { match: /national league(?! cup)/i, ref: { sportPath: 'soccer', slug: 'eng.5', label: 'National League' } },
  { match: /premier league asia|\basia trophy\b/i, ref: { sportPath: 'soccer', slug: 'eng.asia_trophy', label: 'Premier League Asia Trophy' } },
  { match: /^(premier league|epl)\b|english premier|england premier/i, ref: { sportPath: 'soccer', slug: 'eng.1', label: 'Premier League' } },

  // ── Iberia: women's Liga F and the Queen's Cup before their men's
  //    parents; Joan Gamper is a pre-season one-off.
  { match: /\bliga f\b|spanish women'?s league/i, ref: { sportPath: 'soccer', slug: 'esp.w.1', label: 'Liga F' } },
  { match: /copa de la reina/i, ref: { sportPath: 'soccer', slug: 'esp.copa_de_la_reina', label: 'Copa de la Reina' } },
  { match: /joan gamper/i, ref: { sportPath: 'soccer', slug: 'esp.joan_gamper', label: 'Trofeo Joan Gamper' } },
  { match: /copa del rey/i, ref: { sportPath: 'soccer', slug: 'esp.copa_del_rey', label: 'Copa del Rey' } },
  { match: /supercopa de espa|supercopa espa|spanish super/i, ref: { sportPath: 'soccer', slug: 'esp.super_cup', label: 'Supercopa' } },
  { match: /laliga 2|la liga 2|segunda divis|hyper ?motion/i, ref: { sportPath: 'soccer', slug: 'esp.2', label: 'La Liga 2' } },
  { match: /laliga|la liga|primera divisi/i, ref: { sportPath: 'soccer', slug: 'esp.1', label: 'La Liga' } },

  // ── Germany: cup and second tier before Bundesliga; Austria must beat the
  //    generic "bundesliga" — aut.1, because aus.1 is the Australian
  //    A-League Men.
  { match: /dfb[ -]?pokal|deutscher pokal|german cup/i, ref: { sportPath: 'soccer', slug: 'ger.dfb_pokal', label: 'DFB-Pokal' } },
  { match: /german super(supercup| cup)|dfl[- ]supercup/i, ref: { sportPath: 'soccer', slug: 'ger.super_cup', label: 'German Supercup' } },
  { match: /2\.?\s*bundesliga|bundesliga 2|bundesliga ii|zweite bundesliga/i, ref: { sportPath: 'soccer', slug: 'ger.2', label: '2. Bundesliga' } },
  { match: /austrian bundesliga|austria bundesliga/i, ref: { sportPath: 'soccer', slug: 'aut.1', label: 'Austrian Bundesliga' } },
  { match: /bundesliga/i, ref: { sportPath: 'soccer', slug: 'ger.1', label: 'Bundesliga' } },

  // ── Italy: cups and Serie B before Serie A.
  { match: /coppa italia/i, ref: { sportPath: 'soccer', slug: 'ita.coppa_italia', label: 'Coppa Italia' } },
  { match: /supercoppa|italian super cup/i, ref: { sportPath: 'soccer', slug: 'ita.super_cup', label: 'Supercoppa' } },
  { match: /serie b|\bserie bkt\b/i, ref: { sportPath: 'soccer', slug: 'ita.2', label: 'Serie B' } },
  { match: /serie a|\bserie a tim\b/i, ref: { sportPath: 'soccer', slug: 'ita.1', label: 'Serie A' } },

  // ── France: women's Première Ligue before Ligue 2 / Ligue 1 (its older
  //    "D1 Arkema" and "Ligue 1 Féminine" spellings would otherwise hit
  //    /coupe de france/ - adjacent rules - or /french ligue/ for Ligue 1).
  { match: /premi(er|ère)e? ligue|ligue 1 f[ée]min|french ligue.*f[ée]min|d1 arkema/i, ref: { sportPath: 'soccer', slug: 'fra.w.1', label: 'French Première Ligue' } },
  { match: /coupe de france|french cup/i, ref: { sportPath: 'soccer', slug: 'fra.coupe_de_france', label: 'Coupe de France' } },
  { match: /trophée des champions|trophee des champions|french super cup/i, ref: { sportPath: 'soccer', slug: 'fra.super_cup', label: 'Trophée des Champions' } },
  { match: /ligue 2/i, ref: { sportPath: 'soccer', slug: 'fra.2', label: 'Ligue 2' } },
  { match: /ligue 1|league 1 france|french ligue/i, ref: { sportPath: 'soccer', slug: 'fra.1', label: 'Ligue 1' } },

  // ── Netherlands, Portugal, Scotland (generic forms), rest of Europe.
  // The Dutch women's competitions sit before their men's parents so
  // "KNVB Beker Vrouwen" doesn't collapse into the men's cup, etc.
  { match: /vrouw(en)? beker|knvb beker vrouwen|dutch women'?s cup/i, ref: { sportPath: 'soccer', slug: 'ned.w.knvb_cup', label: "Dutch Women's KNVB Beker" } },
  { match: /knvb (beker|cup)|dutch cup/i, ref: { sportPath: 'soccer', slug: 'ned.cup', label: 'KNVB Cup' } },
  { match: /johan cruyff/i, ref: { sportPath: 'soccer', slug: 'ned.supercup', label: 'Johan Cruijff Schaal' } },
  { match: /keuken kampioen|eerste divisie/i, ref: { sportPath: 'soccer', slug: 'ned.2', label: 'Eerste Divisie' } },
  { match: /tweede divisie/i, ref: { sportPath: 'soccer', slug: 'ned.3', label: 'Tweede Divisie' } },
  { match: /vrouwen eredivisie|eredivisie vrouwen|dutch women'?s (soccer|league)/i, ref: { sportPath: 'soccer', slug: 'ned.w.1', label: 'Vrouwen Eredivisie' } },
  { match: /eredivisie/i, ref: { sportPath: 'soccer', slug: 'ned.1', label: 'Eredivisie' } },
  { match: /taça de portugal|taca de portugal|portuguese cup/i, ref: { sportPath: 'soccer', slug: 'por.taca.portugal', label: 'Taça de Portugal' } },
  { match: /primeira liga|liga portugal|portuguese primeira|portugal/i, ref: { sportPath: 'soccer', slug: 'por.1', label: 'Primeira Liga' } },
  { match: /premiership|scottish/i, ref: { sportPath: 'soccer', slug: 'sco.1', label: 'Scottish Premiership' } },
  { match: /jupiler|belgian|belgium/i, ref: { sportPath: 'soccer', slug: 'bel.1', label: 'Belgian Pro League' } },
  { match: /süper lig|super lig|turkish|türkiye|turkiye/i, ref: { sportPath: 'soccer', slug: 'tur.1', label: 'Süper Lig' } },
  { match: /greek|greece/i, ref: { sportPath: 'soccer', slug: 'gre.1', label: 'Greek Super League' } },
  { match: /danish|sas ?ligaen|denmark|superliga/i, ref: { sportPath: 'soccer', slug: 'den.1', label: 'Danish Superliga' } },
  { match: /eliteserien|norwegian|\bnorway\b/i, ref: { sportPath: 'soccer', slug: 'nor.1', label: 'Norwegian Eliteserien' } },
  { match: /allsvenskan|swedish|\bsweden\b/i, ref: { sportPath: 'soccer', slug: 'swe.1', label: 'Swedish Allsvenskan' } },
  { match: /finnish 1\. division|ykk[óo]sliiga/i, ref: { sportPath: 'soccer', slug: 'fin.2', label: 'Finnish 1. Division' } },
  { match: /cypriot|cyprus/i, ref: { sportPath: 'soccer', slug: 'cyp.1', label: 'Cypriot First Division' } },
  { match: /league of ireland|irish premier|ireland premier|\bloi\b/i, ref: { sportPath: 'soccer', slug: 'irl.1', label: 'League of Ireland' } },
  { match: /russian premier|russia premier/i, ref: { sportPath: 'soccer', slug: 'rus.1', label: 'Russian Premier League' } },

  // ── North / Central America. Liga MX expansion is mex.2, not mex.1.
  { match: /liga de expansión|liga expansion/i, ref: { sportPath: 'soccer', slug: 'mex.2', label: 'Liga de Expansión MX' } },
  { match: /supercopa (mex|mx)/i, ref: { sportPath: 'soccer', slug: 'mex.supercopa', label: 'Supercopa MX' } },
  { match: /campe[oó]n de campeones|champions? of champions/i, ref: { sportPath: 'soccer', slug: 'mex.campeon', label: 'Campeón de Campeones' } },
  { match: /liga mx|\bligamx\b/i, ref: { sportPath: 'soccer', slug: 'mex.1', label: 'Liga MX' } },
  { match: /us open cup|u\.s\. open|\bopen cup\b/i, ref: { sportPath: 'soccer', slug: 'usa.open', label: 'U.S. Open Cup' } },
  { match: /usl championship|\busl\b|us league championship/i, ref: { sportPath: 'soccer', slug: 'usa.usl.1', label: 'USL Championship' } },
  { match: /nwsl challenge cup/i, ref: { sportPath: 'soccer', slug: 'usa.nwsl.cup', label: 'NWSL Challenge Cup' } },
  { match: /nwsl.*summer cup|summer cup/i, ref: { sportPath: 'soccer', slug: 'usa.nwsl.summer.cup', label: 'NWSL Summer Cup' } },
  { match: /nwsl|national women's soccer/i, ref: { sportPath: 'soccer', slug: 'usa.nwsl', label: 'NWSL' } },
  { match: /ncaa women'?s? soccer|women'?s? college soccer/i, ref: { sportPath: 'soccer', slug: 'usa.ncaa.w.1', label: "NCAA Women's Soccer" } },
  { match: /ncaa (men'?s? )?soccer|college soccer/i, ref: { sportPath: 'soccer', slug: 'usa.ncaa.m.1', label: "NCAA Men's Soccer" } },
  { match: /northern super league/i, ref: { sportPath: 'soccer', slug: 'can.w.nsl', label: 'Northern Super League' } },
  { match: /major league soccer|\bmls\b/i, ref: { sportPath: 'soccer', slug: 'usa.1', label: 'MLS' } },

  // ── Asia / Middle East / Oceania.
  { match: /king'?s cup/i, ref: { sportPath: 'soccer', slug: 'ksa.kings.cup', label: "King's Cup" } },
  { match: /saudi pro(league| league|fessional)?(\sf?eague)?|saudi professional|saudi premier league|\bspl\b/i, ref: { sportPath: 'soccer', slug: 'ksa.1', label: 'Saudi Pro League' } },
  { match: /chinese super league|china super|\bcsl\b/i, ref: { sportPath: 'soccer', slug: 'chn.1', label: 'Chinese Super League' } },
  { match: /j1 league|j.league|j-league|japan(ese)? league/i, ref: { sportPath: 'soccer', slug: 'jpn.1', label: 'J.League' } },
  { match: /indian super league|\bisl\b/i, ref: { sportPath: 'soccer', slug: 'ind.1', label: 'Indian Super League' } },
  { match: /thai (league|prem)|thailand/i, ref: { sportPath: 'soccer', slug: 'tha.1', label: 'Thai League 1' } },
  { match: /malaysia(n)? super/i, ref: { sportPath: 'soccer', slug: 'mys.1', label: 'Malaysian Super League' } },
  { match: /indonesia(n)? super|liga 1 indonesia/i, ref: { sportPath: 'soccer', slug: 'idn.1', label: 'Indonesian Super League' } },
  { match: /singapore/i, ref: { sportPath: 'soccer', slug: 'sgp.1', label: 'Singapore Premier League' } },
  { match: /a-league women|women'?s a-league|alogue women/i, ref: { sportPath: 'soccer', slug: 'aus.w.1', label: 'A-League Women' } },
  { match: /a-league|australian a.league|australia a.league/i, ref: { sportPath: 'soccer', slug: 'aus.1', label: 'A-League Men' } },
  { match: /australia(n)? cup|north queensland|queensland cup/i, ref: { sportPath: 'soccer', slug: 'aus.1', label: 'A-League Men' } },

  // ── North American US sports (NBA/NFL/NHL/MLB slugs are sport-top-level).
  { match: /\bwnba\b/i, ref: { sportPath: 'basketball', slug: 'wnba', label: 'WNBA' } },
  { match: /\bnba\b/i, ref: { sportPath: 'basketball', slug: 'nba', label: 'NBA' } },
  { match: /\bnfl\b/i, ref: { sportPath: 'football', slug: 'nfl', label: 'NFL' } },
  { match: /\bnhl\b/i, ref: { sportPath: 'hockey', slug: 'nhl', label: 'NHL' } },
  { match: /\bcwhoc\b|ncaa women'?s? hockey|women'?s? college hockey/i, ref: { sportPath: 'hockey', slug: 'womens-college-hockey', label: "NCAA Women's Hockey" } },
  { match: /\bncaah\b|ncaa (men'?s? )?(ice )?hockey|college hockey/i, ref: { sportPath: 'hockey', slug: 'mens-college-hockey', label: "NCAA Men's Hockey" } },
  { match: /\bmlb\b/i, ref: { sportPath: 'baseball', slug: 'mlb', label: 'MLB' } },
  { match: /\bwta\b/i, ref: { sportPath: 'tennis', slug: 'wta', label: 'WTA' } },
  { match: /\batp\b/i, ref: { sportPath: 'tennis', slug: 'atp', label: 'ATP' } },
  // Golf/MMA/F1 boards (first rule wins: LPGA before the bare-PGA rule).
  { match: /\blpga\b|ladies pro golf/i, ref: { sportPath: 'golf', slug: 'lpga', label: 'LPGA Tour' } },
  { match: /\bpga\b|presidents cup|ryder cup|tour championship|fedex cup/i, ref: { sportPath: 'golf', slug: 'pga', label: 'PGA Tour' } },
  { match: /\bufc\b|\bmma\b|fight night/i, ref: { sportPath: 'mma', slug: 'ufc', label: 'UFC' } },
  { match: /\bf1\b|formula 1|grand prix/i, ref: { sportPath: 'racing', slug: 'f1', label: 'Formula 1' } },
];

/**
 * Which competition does a provider's league label belong to?
 *
 * First rule to match wins. Competition labels arrive as
 * "<competition_name> · <competition_cluster>" from the scores feed or as
 * free-form provider labels from the streams feed ("England Premier League",
 * "Saudi Pro League"), so the regexes accept both punctuation-spiced and
 * plain spellings.
 *
 * A league ESPN has no surface for can also resolve to null via an explicit
 * block rule — the caller falls back to its own provider text rather than a
 * wrong badge.
 */
export function guessLeagueRef(competition: string): EspnLeagueRef | null {
  // Curly apostrophes are common in provider labels ("Women’s FA Cup") and
  // would defeat the women'?s patterns below — fold them to ASCII first.
  const text = (competition || '').replace(/[\u2018\u2019]/g, "'").trim();
  if (!text) return null;
  for (const { match, ref } of SLUG_RULES) {
    if (match.test(text)) return ref;
  }
  return null;
}

export interface EspnLeagueMeta {
  name: string;
  seasonYear: number;
  flagUrl?: string;
  leagueLogoUrl?: string;
}

function toHttps(url: string): string {
  return url.replace(/^http:\/\//i, 'https://');
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

const metaCache = new Map<string, Promise<EspnLeagueMeta | null>>();

/** A miss is remembered briefly, never for the session — see `espnTeams`. */
const FAILURE_TTL_MS = 30_000;
const failedAt = new Map<string, number>();

export function clearLeagueMetaCache(): void {
  metaCache.clear();
  failedAt.clear();
}

export function fetchLeagueMeta(ref: EspnLeagueRef): Promise<EspnLeagueMeta | null> {
  const key = `${ref.sportPath}/${ref.slug}`;
  const cached = metaCache.get(key);
  if (cached) return cached;
  const recentFailure = failedAt.get(key);
  if (recentFailure !== undefined && Date.now() - recentFailure < FAILURE_TTL_MS) {
    return Promise.resolve(null);
  }
  const pending = (async (): Promise<EspnLeagueMeta | null> => {
    try {
      // Core-API league object (the shape without `/leagues/` 404s upstream),
      // read through the same-origin proxy so the browser never talks to ESPN.
      const res = await fetch(
        espnApiUrl(`v2/sports/${ref.sportPath}/leagues/${ref.slug}`, { lang: 'en' }, 'core'),
      );
      if (!res.ok) throw new Error(`ESPN responded ${res.status}`);
      const data = (await res.json()) as {
        displayName?: unknown;
        name?: unknown;
        season?: { year?: unknown };
        country?: { flag?: { href?: unknown } };
        logos?: Array<{ href?: unknown }>;
      };
      const seasonYear = data?.season?.year;
      if (typeof seasonYear !== 'number') {
        // A shape we cannot read is a failure, not an empty league: retry it
        // rather than pinning "no metadata" for the session.
        throw new Error('ESPN league meta missing season');
      }
      const flag = text(data?.country?.flag?.href);
      const logo = text(data?.logos?.[0]?.href);
      return {
        name: text(data?.displayName) || text(data?.name) || ref.label,
        seasonYear,
        flagUrl: flag ? toHttps(flag) : undefined,
        leagueLogoUrl: logo ? toHttps(logo) : undefined,
      };
    } catch {
      metaCache.delete(key);
      failedAt.set(key, Date.now());
      return null;
    }
  })();
  metaCache.set(key, pending);
  return pending;
}

/**
 * Fallback season year when the league object is unreachable: European
 * seasons start in July, so September 2026 is season 2026 (2026/27).
 */
export function fallbackSeasonYear(now = new Date()): number {
  const year = now.getFullYear();
  return now.getMonth() >= 6 ? year : year - 1;
}
