# ESPN Odds Integration
> **Protocol reference:** this file covers the product decisions around odds. For the
> wire-level detail — every ESPN endpoint, the two odds payload shapes, and what ESPN does
> and does not publish about predictions — see [`ESPN_ENDPOINTS.md`](./ESPN_ENDPOINTS.md).

ESPN's public scoreboards embed pre-match odds for most fixtures they cover,
and the core API publishes betting detail (probabilities, predictor, futures,
ATS records) behind the same keyless reads the rest of the app already uses.
This integration aggregates those prices server-side and serves them as the
app's default odds feed.

There is nothing unofficial here: no scraping, no bot-gated host, no
Terms-of-Service breach, no geo-gate and no kill switch. **ESPN is the app's
only odds source** — the previous DraftKings and Stake.com integrations have
been removed, so `fetchOdds()` always queries this feed.

One caveat worth knowing: ESPN's public board is, in practice, a DraftKings
feed. Every NFL/NBA/WNBA/NHL competition sampled on 2026-10-19 carried
provider `100` ("DraftKings") and nothing else, and the real ESPN BET
provider id (`68`) does not exist for those leagues; some soccer fixtures add
Bet365 (`2000`). Dropping those entries would leave the panel empty, so their
prices are shown under the neutral **ESPN** label (`NEUTRAL_BOOK_LABEL`) with
no book name, logo or deep link, and neutral entries always rank behind a
published book.

---

## What was built

| Path | Role |
| --- | --- |
| `shared/espnOdds.ts` | Pure core: league slate, `dayStamp`, `mapOdds`, provider ids, core-API path builders, probability parsing. Imported by both the Vercel handler and the browser client |
| `api/matches/odds.ts` | Vercel aggregator: `GET/POST /api/matches/odds`, fans out to ESPN scoreboards, caches 60s |
| `api/espn.ts` | Proxy allowlist extended with the six core-API betting shapes (odds, probabilities, predictor, futures, ATS, odds-records) |
| `src/app/services/espnOdds.ts` | Browser client: slate fetching, row mapping, core betting detail reads |
| `src/app/services/espnBoardQuotes.ts` | Odds-board reads: every book's quote per fixture (`listProviderQuotes`) plus ESPN's model read, behind a 4-slot queue and a 60s per-fixture cache |
| `src/app/services/matchOdds.ts` | Thin facade over the ESPN client: shared `MatchOdds` / `OddsPointMarkets` types and the join key |
| `src/app/components/OddsPanel.tsx` | Match-centre odds card: moneyline, spread and totals from ESPN |
| `src/app/hooks/useMatchOdds.ts` | Sport-page odds resolution over point markets |
| `src/app/services/espnProxy.ts` | Fixed: `espnApiUrl(..., 'core')` was dropping `host=core`, which 400d every core read (league meta, top scorers) against the site allowlist |

Nothing in the browser ever talks to ESPN directly: the slate goes through
`/api/matches/odds`, the detail reads through `/api/espn?host=core`.

---

## Endpoint contract

```
GET /api/matches/odds?sports=soccer,basketball&perLeague=6&days=3&limit=20
POST /api/matches/odds   { "sports": ["soccer"], "perLeague": 6, "days": 3, "limit": 20 }
```

(The dev mount passes query + method only, so POST bodies work in production
but the client always sends GET.)

| Parameter | Meaning |
| --- | --- |
| `sports` / `sport` | App `Sport` values (`soccer`, `basketball`, …) or `all` for the default slate |
| `leagues` | ESPN board paths (`football/nfl`) or short league keys (`nfl`, `epl`, …). Takes precedence over `sports` |
| `perLeague` | 1–12: cap rows per board, enabling multi-day backfill. 0/absent means today's boards only |
| `days` | 1–10: day offsets to scan when `perLeague` is set |
| `limit` | 1–48: cap total rows (default 48) |

Out-of-range numerics are clamped into range, not rejected — an over-eager
caller gets fewer rows, never a 400.

Response — a superset of the existing `OddsResponse`, so any consumer that
already reads `matches[].homeOdds/drawOdds/awayOdds` works after mapping:

```jsonc
{
  "success": true,
  "bookmaker": "ESPN",
  "provider": "espn",
  "oddsType": "prematch",          // the scoreboard only carries pre-match odds
  "leagues": ["football/nfl"],     // boards that produced fixtures
  "requestedLeagues": ["football/nfl", "basketball/nba"],
  "matches": [
    {
      "event_id": "401000001",
      "competition_id": "401000001-comp",
      "sport": "football",
      "league": "National Football League",
      "league_path": "football/nfl",
      "home_team": "Seattle Seahawks",
      "away_team": "New England Patriots",
      "home_logo": "https://…/home.png",
      "away_logo": "https://…/away.png",
      "kickoff": "2026-10-20T17:00:00Z",
      "venue": "Lumen Field",
      "odds": {
        "home": 1.571,             // decimal
        "draw": null,
        "away": 2.45,
        "over_under": 44.5,        // line magnitude
        "over_odds": 1.909,
        "under_odds": 1.909,
        "spread": -3.5,            // home handicap
        "spread_home_odds": 1.909,
        "spread_away_odds": 1.909,
        "provider": "ESPN",         // neutral label: ESPN's board prices this
        "provider_id": null,        // fixture with DraftKings (id 100)
        "details": "Seattle Seahawks -3.5"
      },
      "is_premium": false          // flag-only: rows past the free allowance
    }
  ],
  "warnings": ["basketball/nba: ESPN scoreboard HTTP 500"],
  "fetchedAt": "2026-10-16T04:00:00.000Z"
}
```

An **empty slate returns HTTP 200 with `success: false`** — "no odds right
now" is a normal state (off-season, between rounds), and the client falls back
on `success` rather than on status. Non-200 is reserved for bad requests (400),
wrong methods (405) and aggregation crashes (500, never for upstream outages —
a failed board degrades to zero rows plus a warning).

### Freemium flag

Rows are sorted by kickoff and the first `FREE_MATCHES` (6) are free; the rest
carry `is_premium: true`. The flag is **advisory only**: the server never
withholds rows, and the UI decides what to show — today that is a `Premium`
badge on the odds panel, no blurring or locking anywhere.

---

## League table

`ODDS_LEAGUES` in `shared/espnOdds.ts`. The primary slate (the default when the
caller names nothing) is deliberately ten boards — one batch of upstream
requests per day offset.

| Board | Sport | Slate |
| --- | --- | --- |
| `football/nfl` | football | primary |
| `basketball/nba` | basketball | primary |
| `baseball/mlb` | baseball | primary |
| `hockey/nhl` | hockey | primary |
| `soccer/eng.1`, `esp.1`, `ger.1`, `ita.1`, `fra.1`, `uefa.champions` | soccer | primary |
| `football/college-football` | football | secondary |
| `basketball/wnba`, `basketball/mens-college-basketball` | basketball | secondary |
| `soccer/usa.1`, `ned.1`, `por.1`, `uefa.europa`, `mex.1`, `bra.1` | soccer | secondary |
| `tennis/atp`, `tennis/wta` | tennis | secondary |
| `golf/pga` | golf | secondary |
| `mma/ufc` | mma | secondary |
| `racing/f1` | motorsport | secondary |

Secondary boards ride along only when their sport (or board) is explicitly
requested. A wrong or dormant slug degrades to zero rows, never to an error.

---

## Normalization rules (`mapOdds`)

The parts most likely to need attention when ESPN reshapes something:

- **Prices** use `moneyLine`/`moneyline`/`odds`/`price`, accepting American
  (`-110`, `"+150"`, `"EV"`) or already-decimal (`1.91`) values. Magnitudes
  below even money (±100) are rejected — they are lines or garbage, and
  parsing one as odds would invent a price like 34.33 out of a `-3.5` spread.
- **Spread payouts** come only from unambiguous odds keys (`spreadOdds`) —
  never from `spread` itself, which is the line.
- **Books** are preferred in `BETTING_PROVIDER_PRIORITY` order (ESPN BET,
  FanDuel, BetMGM, Caesars, Bet365), then by ESPN's own `provider.priority`,
  then by payload order — and each market is first-non-null-wins across
  entries, so one book's moneyline can combine with another's over/under
  payout on the same fixture. DraftKings entries (ids `41` and `100`) are
  kept — ESPN rarely publishes anything else — but ranked last and labelled
  `ESPN`: the prices survive, the brand does not.
- **Over/under payouts** are keyed by `details`: `O 224.5` prices the over,
  `U 224.5` the under, `O/U`/`Total`/bare lines price both (home money → over,
  away money → under). BTTS lines are skipped — they are not totals.
- **American labels** are derived back from the decimals client-side
  (`decimalToAmerican`), so the payload ships one format and the UI shows two.
- **Ambiguity is dropped, never guessed**: a fixture with no moneyline,
  spread line or total line is skipped, and the client drops rows that map to
  nothing.

### Team-name joining

ESPN odds usually join **exactly**: the prices and fixtures come from the same
ESPN boards, so `matchJoinKey` equality hits without fuzz. The fuzzy pass
(`fuzzyFindOdds` in the panel and sport-page hook, built on `teamFuzzyMatch`
in `services/teamMatch.ts`) still runs when ESPN abbreviates a side
("SEA Seahawks" ↔ "Seattle Seahawks").

---

## Betting providers

Core-API provider ids, shared by the scoreboard embeds and the detail
endpoints (`BETTING_PROVIDERS` in `shared/espnOdds.ts`):

| Provider | ID |
| --- | --- |
| Caesars | 38 |
| FanDuel | 37 |
| DraftKings | 41, 100 (prices shown under the neutral `ESPN` label) |
| BetMGM | 58 |
| ESPN BET | 68 |
| Bet365 | 2000 |

Unknown provider ids are kept verbatim — a new book must never be
misattributed to an old one.

## Core betting endpoints

Base: `sports.core.api.espn.com/v2/sports/{sport}/leagues/{league}`

| Path suffix | Reads |
| --- | --- |
| `/events/{eventId}/competitions/{competitionId}/odds` | Game odds |
| `/events/{eventId}/competitions/{competitionId}/probabilities` | Win probabilities |
| `/events/{eventId}/competitions/{competitionId}/predictor` | ESPN game predictor |
| `/seasons/{season}/futures` | Season futures |
| `/seasons/{season}/types/{type}/teams/{teamId}/ats` | ATS records |
| `/seasons/{season}/types/{type}/teams/{teamId}/odds-records` | Team odds records |

All six are allowlisted in `api/espn.ts` for `host=core`. Callers must build
paths with the `core*Path` builders in `shared/espnOdds.ts` — every builder
validates its segments and returns `null` for anything invalid, and
`shared/espnOdds.test.ts` asserts every builder output passes the proxy
allowlist (and is rejected by the site hosts), so the two can never drift.
The client exposes `fetchWinProbabilities()` (tolerant percent parsing) and
the thin `fetchCoreBetting()` raw read for the rest.

---

## Second opinions on the predictions page

Prediction cards (`PredictionCard`) show ESPN's read beneath the published
pick: the Matchup Predictor where ESPN publishes one, falling back to win
probabilities, compared against the pick with an *Agrees with pick* /
*Differs from pick* badge. The RapidAPI pick stays primary — ESPN is
displayed alongside, never blended into the confidence number.

Pipeline (`src/app/services/espnSecondOpinion.ts`, `useEspnSecondOpinion`):

1. `guessLeagueRef` maps the provider league name to an ESPN board.
2. The fixture resolves to an event id via that board's raw scoreboard
   (`/api/espn`, site `…/scoreboard` with `dates` — allowlisted for exactly
   this; normalized score reads stay on `/api/matches/scoreboard`). The
   kickoff day is tried first, then ±1 day, because ESPN buckets boards in
   US Eastern. Boards are cached per league+day, so a page of fixtures
   costs one scoreboard read per league.
3. Resolution is exact-first, then one conservative fuzzy pass, and
   duplicate pairings (postponed + rescheduled legs) resolve to nothing.
4. The event read tries `predictor`, then `probabilities`. Both parsers
   (`parsePredictor`, `parseWinProbabilities`) unwrap core collection
   envelopes and time series, tolerate 0-1 shares and `62%` strings, and
   never read a team id as a chance.
5. Agreement needs a single-outcome pick (classic `1`/`X`/`2` codes, or a
   label naming exactly one side) and an untied ESPN favourite — anything
   else shows the read with no badge.

Skip rules, all silent: no strip on locked cards (it would leak the pick's
direction), finished fixtures, post-kickoff fixtures, fixtures more than 7
days out, or anything ESPN has no read for. The strip labels its source
(*ESPN Predictor* vs *ESPN win probability*).

Coverage caveat — **now answered for soccer (probed 2026-10-31)**: ESPN
publishes no model for the sport. Both core endpoints return `400` with
`Predictor is not supported for sport: soccer, league: eng.1` and
`Probabilities are not supported for sport: soccer, league: eng.1`. So the
strip never resolves on a football fixture, and `draw` in `espnSecondOpinion`
is unreachable there. Derive soccer chances from `odds[]` instead (next
section) rather than reading those endpoints.

---

## No-vig chances and line movement

The match-centre panel (`OddsPanel`) shows the price **and** what the price
claims, using the same two feeds everything else uses — no extra request.

| Element | Field chain | Rule |
| --- | --- | --- |
| Fair 1 / X / 2 | `homeOdds` · `drawOdds` · `awayOdds` | `marketVig()` in `utils/oddsValue.ts`: implied = `1/decimal`, divided by their sum |
| Book margin | same | `(sum − 1) × 100`, one decimal — reported, never hidden |
| Fair over/under | `total.overOdds` · `total.underOdds` | same renormalisation across the two legs |
| Opening line | `odds.over_under_open` → `EspnTotal.openLine` | shown as `Line opened 3.5 → now 2.5` |
| Price drift | `odds.over_odds_open` → `EspnTotal.openOverOdds` | `Over 2.25 → 1.60`, only when the decimals differ |

Three honesty rules hold the strip together:

- **No-vig is a renormalisation, not a model.** It removes this book's margin
  proportionally from prices it published; it is not a forecast, and a second
  book would give a slightly different answer.
- **No snapshot, no movement.** Without an opening line or price the panel
  renders nothing — a zero drift would be a claim the feed never made.
- **One side is not a market.** `marketVig()` returns `null` below two priced
  sides, so a lone moneyline shows no percentages.

### What the opening snapshot looks like

Verified live on the scoreboard the aggregator reads (soccer `eng.1`, event
`401879246`, 2026-11-01). `open` sits **inside each leg**, next to `close`:

```jsonc
"odds": [{
  "provider": { "id": "100", "name": "DraftKings" },
  "overUnder": 2.5,
  "drawOdds": { "moneyLine": 245 },
  "total": {
    "over":  { "open": { "line": "o2.5", "odds": "-145" }, "close": { "line": "o2.5", "odds": "-115" } },
    "under": { "open": { "line": "u2.5", "odds": "+105" }, "close": { "line": "u2.5", "odds": "-105" } }
  },
  "moneyline": { "home": { "open": { "odds": "+220" }, "close": { "odds": "+190" } } }
}]
```

`mapOdds` reads this shape **and** the core shape's single `open` block
(`{ over: { decimal }, under: { decimal }, total: { alternateDisplayValue } }`),
because `/api/matches/odds` serves the first and the detail endpoints serve
the second. Where a book publishes no snapshot, all three fields stay `null`.

### Markets ESPN does not publish for soccer

- **Correct score** exists as a prop type — `284`, "Correct Score", inside
  `…/competitions/{id}/odds/100/propBets` — but each item carries only
  `{ team, type, current.over.decimal, open.over.decimal }`. There is **no
  scoreline label** anywhere in the payload (`/markets` and `/propBets/types`
  both 404), so the app does not render it: a price with no score attached
  cannot be shown honestly.
- **Draw probability** is published nowhere for soccer; it is derived from
  `drawOdds.moneyLine` by the strip above.

---

## Odds board: prices as cards

The predictions page's *Matches with odds* section (`OddsMatchBoard` →
`OddsCard`) uses the same per-event core reads as the pick cards, but for the
opposite purpose: not a second opinion on a pick, but the price itself.

| Card element | Source | Notes |
| --- | --- | --- |
| Crests, kickoff, venue, league | `/api/matches/odds` (aggregator) | Already in `EspnMatchOdds` |
| 1 / X / 2 prices + implied % | aggregator | Implied is `100 / decimal`, so the three sum above 100 — the card states the margin rather than hiding it |
| Spread / over-under lines | aggregator | Rendered only when the feed shipped them |
| ESPN model read (`1 58% · X 22% · 2 20%`) | core `/predictor`, then `/probabilities` | `fetchOpinionForEvent` — the board row already names the event, so there is **no scoreboard scan to resolve teams to ids** |
| Form chips + season record | aggregator (scoreboard `competitors[]`) | `form` is a `W`/`D`/`L` string, **oldest first** — verified against the schedule feed: Chelsea's `DLWWL` ends on the 0-2 home defeat that is their latest result |
| Book comparison, movement, fair price | core `/odds` | `listProviderQuotes` keeps *every* book instead of `mapOdds`' first-wins |

Two behaviours are deliberate:

- **One book is not a comparison.** ESPN's public board is usually a single
  provider, so the dialog says so and shows the market as-is rather than
  rendering a one-row table. `comparableBooks()` gates it on two *named* books.
- **Movement needs an opening price.** `listProviderQuotes` reads
  `homeTeamOdds.open.moneyLine.value` (decimal) from the core snapshot blocks;
  where the payload has none, the card shows no drift rather than a zero.

### Form and record

`api/matches/odds.ts` reads two fields the scoreboard already carries on every
competitor, so a form strip costs **no extra request**:

```jsonc
"competitors": [{
  "homeAway": "home",
  "form": "DLWWL",                                        // oldest → newest
  "records": [{ "type": "total", "summary": "4-1-3" }]    // verbatim
}]
```

`normalizeForm` keeps only `W`/`D`/`L` and the five most recent; `normalizeRecord`
validates the `N-N[-N]` shape and otherwise passes the string through untouched.
The record is deliberately **not** split into parts: `4-1-3` is W-D-L in soccer,
W-L-OTL in hockey and W-L in basketball, so any caption on the components would
be wrong in at least two of those. The card prints it under "Record" and lets the
tally next to the chips carry the meaning.

Order was not assumed. The schedule feed for Chelsea on 2026-10-28 showed their
latest completed match as a 0-2 home defeat to Tottenham; the board's `form` for
the same club was `DLWWL`, which only ends on that loss if the string runs
oldest-first.

Cost control: each card asks for one model read on mount and nothing else.
The per-book comparison is fetched **only when the dialog opens**, so an
untouched board costs one upstream read per fixture, not two. Reads go through
a four-slot queue (`espnBoardQuotes.ts`) and a 60 s per-fixture cache that
remembers misses too — a fixture ESPN has no data for is not retried on every
render. The proxy's own 30 s edge cache sits behind that.

---

## Failure modes

| Symptom | Cause | What the user sees |
| --- | --- | --- |
| Board 4xx/5xx or timeout | ESPN outage, dormant board | That board's rows missing; others still work; warning names the board |
| `success: false`, 200 | Off-season / empty slate | "No odds are posted" |
| Aggregator unreachable | Deploy/network | The panel says odds are temporarily unavailable; sport pages simply omit prices |
| Reshaped ESPN payload | ESPN changed shape | Fewer rows (client drops unmappable ones), never a crash |

ESPN is the only feed, so there is no merge and no cross-book fallback: the
response is either ESPN's prices or an honest unavailable state.

---

## Testing

```bash
npm test          # 167 files / 1442 tests
npm run typecheck # both programs (src + api); shared/espnOdds.ts is checked under each
```

Covered: American↔decimal conversion and round-trips, sub-100 magnitude
rejection, provider resolution and priority, multi-entry market combining,
over/under details classification (including the `O/U`-means-both case), BTTS
rejection, spread-line-vs-payout separation, slate resolution (sports, short
league keys, explicit paths), per-league backfill and its stop condition, day clamping,
freemium flags, per-board degradation, caching and in-flight de-duplication,
proxy allowlisting (including cross-host replay rejection), builder/proxy
parity, probability parsing, client mapping and never-throw behaviour,
the neutral-book relabelling, fuzzy joins without over-merging, premium badging,
predictor/probability
envelope parsing, fixture→event resolution (exact, fuzzy, duplicate
rejection, neighbour days), pick-outcome parsing and agreement, and the
card strip (sources, badges, locked-card hiding).

The ESPN payloads in these tests are **hand-built from the documented shape,
not captured** — this sandbox has no ESPN network route. If ESPN reshapes a
board, add the new shape to `mapOdds` and its tests first.

---

## Responsible gambling

The existing copy is preserved unchanged: every odds surface carries
*"Odds are for informational purposes only and may shift before kick-off. Must
be 18+. Please gamble responsibly."* ESPN prices are attributed as
`bookmaker: "ESPN"` wherever they are shown.
