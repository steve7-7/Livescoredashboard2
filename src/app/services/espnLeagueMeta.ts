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
//
// Competition strings arrive as "<competition_name> · <competition_cluster>"
// from the scores feed, or as free-form provider labels from the streams
// feed (e.g. "England Premier League", "Saudi Pro League"). First match wins.
//
// Slugs come from the Public-ESPN-API reference:
//   https://github.com/pseudo-r/Public-ESPN-API/blob/main/docs/sports/soccer.md
const SLUG_RULES: SlugRule[] = [
  // ── FIFA / global ─────────────────────────────────────────────────────────
  { match: /women'?s world cup/i, ref: { sportPath: 'soccer', slug: 'fifa.wwc', label: "Women's World Cup" } },
  { match: /club world cup/i, ref: { sportPath: 'soccer', slug: 'fifa.cwc', label: 'Club World Cup' } },
  { match: /world cup qualif/i, ref: { sportPath: 'soccer', slug: 'fifa.worldq', label: 'World Cup Qualifying' } },
  { match: /olympics? (men|women)?\s*football/i, ref: { sportPath: 'soccer', slug: 'fifa.olympics', label: 'Olympic Football' } },
  { match: /world cup/i, ref: { sportPath: 'soccer', slug: 'fifa.world', label: 'World Cup' } },

  // ── International tournaments.
  { match: /african? cup of nations|\bafcon\b/i, ref: { sportPath: 'soccer', slug: 'caf.nations', label: 'Africa Cup of Nations' } },
  { match: /caf confederations? cup|\bconfed\b/i, ref: { sportPath: 'soccer', slug: 'caf.confed', label: 'CAF Confederation Cup' } },
  { match: /libertadores/i, ref: { sportPath: 'soccer', slug: 'conmebol.libertadores', label: 'Copa Libertadores' } },
  { match: /sudamericana/i, ref: { sportPath: 'soccer', slug: 'conmebol.sudamericana', label: 'Copa Sudamericana' } },
  { match: /copa américa|copa america/i, ref: { sportPath: 'soccer', slug: 'conmebol.america', label: 'Copa América' } },
  { match: /concacaf nations league/i, ref: { sportPath: 'soccer', slug: 'concacaf.nations.league', label: 'CONCACAF Nations League' } },
  { match: /nations league/i, ref: { sportPath: 'soccer', slug: 'uefa.nations', label: 'Nations League' } },
  { match: /euro(pean championship)? qualif|\beuroq\b/i, ref: { sportPath: 'soccer', slug: 'uefa.euroq', label: 'Euro Qualifying' } },
  { match: /european championship|uefa euro\b|euros?\s*(?:20\d\d)/i, ref: { sportPath: 'soccer', slug: 'uefa.euro', label: 'European Championship' } },

  // ── Continental club competitions BEFORE generic "champions league" so AFC
  //    and CAF variants do not fall through to uefa.champions.
  { match: /women'?s champions league/i, ref: { sportPath: 'soccer', slug: 'uefa.wchampions', label: "Women's Champions League" } },
  { match: /afc champions league elite|afc elite/i, ref: { sportPath: 'soccer', slug: 'afc.champions', label: 'AFC Champions League Elite' } },
  { match: /afc cup|afc champions league two/i, ref: { sportPath: 'soccer', slug: 'afc.cup', label: 'AFC Champions League Two' } },
  { match: /afc champions/i, ref: { sportPath: 'soccer', slug: 'afc.champions', label: 'AFC Champions League Elite' } },
  { match: /caf champions|african champions/i, ref: { sportPath: 'soccer', slug: 'caf.champions', label: 'CAF Champions League' } },
  { match: /concacaf champions/i, ref: { sportPath: 'soccer', slug: 'concacaf.champions', label: 'CONCACAF Champions Cup' } },
  { match: /champions league|\bucl\b/i, ref: { sportPath: 'soccer', slug: 'uefa.champions', label: 'Champions League' } },
  { match: /conference league|\buecl\b/i, ref: { sportPath: 'soccer', slug: 'uefa.europa.conf', label: 'Conference League' } },
  { match: /europa league|\buel\b/i, ref: { sportPath: 'soccer', slug: 'uefa.europa', label: 'Europa League' } },
  { match: /uefa super cup/i, ref: { sportPath: 'soccer', slug: 'uefa.super_cup', label: 'UEFA Super Cup' } },
  { match: /concacaf gold cup|\bgold cup\b/i, ref: { sportPath: 'soccer', slug: 'concacaf.gold', label: 'Gold Cup' } },
  { match: /leagues cup/i, ref: { sportPath: 'soccer', slug: 'concacaf.leagues.cup', label: 'Leagues Cup' } },
  { match: /afc asian cup|\basian cup\b/i, ref: { sportPath: 'soccer', slug: 'afc.asian.cup', label: 'AFC Asian Cup' } },

  // ── Friendlies — club before international (both contain "friendly").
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
  { match: /scottish championship/i, ref: { sportPath: 'soccer', slug: 'sco.2', label: 'Scottish Championship' } },
  { match: /scottish league one/i, ref: { sportPath: 'soccer', slug: 'sco.3', label: 'Scottish League One' } },
  { match: /scottish league two/i, ref: { sportPath: 'soccer', slug: 'sco.4', label: 'Scottish League Two' } },

  // ── England. "Premier League" anchored so foreign premier leagues can't
  //    collide with the top flight (Kenya, Egypt etc are blocked above, but
  //    belt-and-braces for unknown ones like "Botswana Premier League").
  { match: /community shield/i, ref: { sportPath: 'soccer', slug: 'eng.charity', label: 'Community Shield' } },
  { match: /fa cup/i, ref: { sportPath: 'soccer', slug: 'eng.fa', label: 'FA Cup' } },
  { match: /carabao|efl cup|league cup/i, ref: { sportPath: 'soccer', slug: 'eng.league_cup', label: 'EFL Cup' } },
  { match: /league one|\befl 1\b/i, ref: { sportPath: 'soccer', slug: 'eng.3', label: 'League One' } },
  { match: /league two|\befl 2\b/i, ref: { sportPath: 'soccer', slug: 'eng.4', label: 'League Two' } },
  { match: /championship/i, ref: { sportPath: 'soccer', slug: 'eng.2', label: 'Championship' } },
  { match: /national league(?! cup)/i, ref: { sportPath: 'soccer', slug: 'eng.5', label: 'National League' } },
  { match: /^(premier league|epl)\b|english premier|england premier/i, ref: { sportPath: 'soccer', slug: 'eng.1', label: 'Premier League' } },

  // ── Iberia: cups and second tier before La Liga.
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

  // ── France: cup and Ligue 2 before Ligue 1.
  { match: /coupe de france|french cup/i, ref: { sportPath: 'soccer', slug: 'fra.coupe_de_france', label: 'Coupe de France' } },
  { match: /trophée des champions|trophee des champions|french super cup/i, ref: { sportPath: 'soccer', slug: 'fra.super_cup', label: 'Trophée des Champions' } },
  { match: /ligue 2/i, ref: { sportPath: 'soccer', slug: 'fra.2', label: 'Ligue 2' } },
  { match: /ligue 1|league 1 france|french ligue/i, ref: { sportPath: 'soccer', slug: 'fra.1', label: 'Ligue 1' } },

  // ── Netherlands, Portugal, Scotland (generic forms), rest of Europe.
  { match: /knvb (beker|cup)|dutch cup/i, ref: { sportPath: 'soccer', slug: 'ned.cup', label: 'KNVB Cup' } },
  { match: /keuken kampioen|eerste divisie/i, ref: { sportPath: 'soccer', slug: 'ned.2', label: 'Eerste Divisie' } },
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
  { match: /cypriot|cyprus/i, ref: { sportPath: 'soccer', slug: 'cyp.1', label: 'Cypriot First Division' } },
  { match: /league of ireland|irish premier|ireland premier|\bloi\b/i, ref: { sportPath: 'soccer', slug: 'irl.1', label: 'League of Ireland' } },
  { match: /russian premier|russia premier/i, ref: { sportPath: 'soccer', slug: 'rus.1', label: 'Russian Premier League' } },

  // ── North / Central America. Liga MX expansion is mex.2, not mex.1.
  { match: /liga de expansión|liga expansion/i, ref: { sportPath: 'soccer', slug: 'mex.2', label: 'Liga de Expansión MX' } },
  { match: /supercopa (mex|mx)/i, ref: { sportPath: 'soccer', slug: 'mex.supercopa', label: 'Supercopa MX' } },
  { match: /liga mx|\bligamx\b/i, ref: { sportPath: 'soccer', slug: 'mex.1', label: 'Liga MX' } },
  { match: /us open cup|u\.s\. open|\bopen cup\b/i, ref: { sportPath: 'soccer', slug: 'usa.open', label: 'U.S. Open Cup' } },
  { match: /usl championship|\busl\b|us league championship/i, ref: { sportPath: 'soccer', slug: 'usa.usl.1', label: 'USL Championship' } },
  { match: /nwsl|national women's soccer/i, ref: { sportPath: 'soccer', slug: 'usa.nwsl', label: 'NWSL' } },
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
  { match: /a-league|australian a.league|australia a.league/i, ref: { sportPath: 'soccer', slug: 'aus.1', label: 'A-League Men' } },
  { match: /australia(n)? cup|north queensland|queensland cup/i, ref: { sportPath: 'soccer', slug: 'aus.1', label: 'A-League Men' } },

  // ── North American US sports (NBA/NFL/NHL/MLB slugs are sport-top-level).
  { match: /\bwnba\b/i, ref: { sportPath: 'basketball', slug: 'wnba', label: 'WNBA' } },
  { match: /\bnba\b/i, ref: { sportPath: 'basketball', slug: 'nba', label: 'NBA' } },
  { match: /\bnfl\b/i, ref: { sportPath: 'football', slug: 'nfl', label: 'NFL' } },
  { match: /\bnhl\b/i, ref: { sportPath: 'hockey', slug: 'nhl', label: 'NHL' } },
  { match: /\bmlb\b/i, ref: { sportPath: 'baseball', slug: 'mlb', label: 'MLB' } },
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
  const text = (competition || '').trim();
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

export function clearLeagueMetaCache(): void {
  metaCache.clear();
}

export function fetchLeagueMeta(ref: EspnLeagueRef): Promise<EspnLeagueMeta | null> {
  const key = `${ref.sportPath}/${ref.slug}`;
  const cached = metaCache.get(key);
  if (cached) return cached;
  const pending = (async (): Promise<EspnLeagueMeta | null> => {
    try {
      const res = await fetch(`https://sports.core.api.espn.com/v2/sports/${key}?lang=en`);
      if (!res.ok) return null;
      const data = (await res.json()) as {
        displayName?: unknown;
        name?: unknown;
        season?: { year?: unknown };
        country?: { flag?: { href?: unknown } };
        logos?: Array<{ href?: unknown }>;
      };
      const seasonYear = data?.season?.year;
      if (typeof seasonYear !== 'number') return null;
      const flag = text(data?.country?.flag?.href);
      const logo = text(data?.logos?.[0]?.href);
      return {
        name: text(data?.displayName) || text(data?.name) || ref.label,
        seasonYear,
        flagUrl: flag ? toHttps(flag) : undefined,
        leagueLogoUrl: logo ? toHttps(logo) : undefined,
      };
    } catch {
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
