/**
 * ISO 3166-1 alpha-2 country/territory codes for the country filter.
 *
 * Keeping the codes here means the filter can show the complete world list,
 * not just places with a match on today's feed. Country names are localized by
 * the platform's Unicode CLDR data in English; flags use these stable codes.
 * Kosovo (XK) is included as a commonly supported user-assigned region code.
 */
const COUNTRY_CODES = `
AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ
BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ
CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ
DE DJ DK DM DO DZ
EC EE EG EH ER ES ET
FI FJ FK FM FO FR
GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY
HK HM HN HR HT HU
ID IE IL IM IN IO IQ IR IS IT
JE JM JO JP
KE KG KH KI KM KN KP KR KW KY KZ
LA LB LC LI LK LR LS LT LU LV LY
MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ
NA NC NE NF NG NI NL NO NP NR NU NZ
OM
PA PE PF PG PH PK PL PM PN PR PS PT PW PY
QA
RE RO RS RU RW
SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ
TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ
UA UG UM US UY UZ
VA VC VE VG VI VN VU
WF WS
YE YT
ZA ZM ZW
XK
`.trim().split(/\s+/);

const REGION_NAMES = new Intl.DisplayNames(['en'], { type: 'region' });
const COUNTRY_COLLATOR = new Intl.Collator('en', { sensitivity: 'base' });

export interface WorldCountry {
  name: string;
  /** Lowercase ISO 3166 alpha-2 code, compatible with flagcdn URLs. */
  flagCode: string;
}

export const WORLD_COUNTRIES: WorldCountry[] = COUNTRY_CODES
  .map((code) => ({
    name: REGION_NAMES.of(code) ?? code,
    flagCode: code.toLowerCase(),
  }))
  .sort((a, b) => COUNTRY_COLLATOR.compare(a.name, b.name));
