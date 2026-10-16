# ESPN Odds Integration

ESPN's public scoreboards embed pre-match odds for most fixtures they cover,
and the core API publishes betting detail (probabilities, predictor, futures,
ATS records) behind the same keyless reads the rest of the app already uses.
This integration aggregates those prices server-side and serves them as the
app's default odds feed.

Unlike the DraftKings integration (see DRAFTKINGS_ODDS.md) there is nothing
unofficial here: no scraping, no bot-gated host, no Terms-of-Service breach,
no geo-gate, no kill switch. It is **on by default** — `defaultOddsProviders()`
returns `['espn', 'stake']`, or `['espn', 'draftkings', 'stake']` when
`VITE_ENABLE_DRAFTKINGS_ODDS=true` — and every other provider fills the gaps
it leaves.

---

## What was built

| Path | Role |
| --- | --- |
| `shared/espnOdds.ts` | Pure core: league slate, `dayStamp`, `mapOdds`, provider ids, core-API path builders, probability parsing. Imported by both the Vercel handler and the browser client |
| `api/matches/odds.ts` | Vercel aggregator: `GET/POST /api/matches/odds`, fans out to ESPN scoreboards, caches 60s |
| `api/espn.ts` | Proxy allowlist extended with the six core-API betting shapes (odds, probabilities, predictor, futures, ATS, odds-records) |
| `src/app/services/espnOdds.ts` | Browser client: slate fetching, row mapping, core betting detail reads |
| `src/app/services/matchOdds.ts` | Provider dispatch + merge, now with `espn` first and the shared `OddsPointMarkets` seam |
| `src/app/components/OddsPanel.tsx` | Bookmaker switcher leads with ESPN BET; sequential fallback across every book |
| `src/app/hooks/useMatchOdds.ts` | Sport-page odds resolution, now provider-agnostic over point markets |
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
| `leagues` | ESPN board paths (`football/nfl`) or DraftKings keys (`nfl`, `epl`, …). Takes precedence over `sports` |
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
  "bookmaker": "ESPN BET",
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
        "provider": "ESPN BET",
        "provider_id": "68",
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
  DraftKings, FanDuel, BetMGM, Caesars, Bet365), then by ESPN's own
  `provider.priority`, then by payload order — and each market is
  first-non-null-wins across entries, so an ESPN BET moneyline can combine
  with a FanDuel over/under payout on the same fixture.
- **Over/under payouts** are keyed by `details`: `O 224.5` prices the over,
  `U 224.5` the under, `O/U`/`Total`/bare lines price both (home money → over,
  away money → under). BTTS lines are skipped — they are not totals.
- **American labels** are derived back from the decimals client-side
  (`decimalToAmerican`), so the payload ships one format and the UI shows two.
- **Ambiguity is dropped, never guessed**, exactly like the DraftKings
  normalizer: a fixture with no moneyline, spread line or total line is
  skipped, and the client drops rows that map to nothing.

### Team-name joining

ESPN odds join **exactly**: the prices and most fixtures come from the same
ESPN boards, so `matchJoinKey` equality hits without fuzz. The fuzzy pass
(`teamFuzzyMatch` in the merge, `fuzzyFindOdds` in the panel) still runs for
the DraftKings and Stake rows, whose spellings differ.

---

## Betting providers

Core-API provider ids, shared by the scoreboard embeds and the detail
endpoints (`BETTING_PROVIDERS` in `shared/espnOdds.ts`):

| Provider | ID |
| --- | --- |
| Caesars | 38 |
| FanDuel | 37 |
| DraftKings | 41 |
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

Coverage caveat: this lights up where ESPN publishes predictor or
probability data. The parsers are verified against documented shapes with
hand-built fixtures, but soccer predictor coverage should be confirmed
against live ESPN — where there is no read, cards render exactly as before.

## Failure modes

| Symptom | Cause | What the user sees |
| --- | --- | --- |
| Board 4xx/5xx or timeout | ESPN outage, dormant board | That board's rows missing; others still work; warning names the board |
| `success: false`, 200 | Off-season / empty slate | Next provider's prices (merged) or "no odds posted" (panel) |
| Aggregator unreachable | Deploy/network | Next provider's prices — an ESPN outage is invisible |
| Reshaped ESPN payload | ESPN changed shape | Fewer rows (client drops unmappable ones), never a crash |

The merge order is ESPN → DraftKings → Stake: ESPN wins a contested fixture,
DraftKings fills what ESPN missed, Stake.com fills the rest. Attribution joins
every contributing feed in order (`ESPN BET + DraftKings + Stake.com`).

---

## Testing

```bash
npm test          # 168 files / 1487 tests
npm run typecheck # both programs (src + api); shared/espnOdds.ts is checked under each
```

Covered: American↔decimal conversion and round-trips, sub-100 magnitude
rejection, provider resolution and priority, multi-entry market combining,
over/under details classification (including the `O/U`-means-both case), BTTS
rejection, spread-line-vs-payout separation, slate resolution (sports, DK keys,
explicit paths), per-league backfill and its stop condition, day clamping,
freemium flags, per-board degradation, caching and in-flight de-duplication,
proxy allowlisting (including cross-host replay rejection), builder/proxy
parity, probability parsing, client mapping and never-throw behaviour,
provider dispatch and merge, fuzzy-dedupe without over-merging, the panel
switcher, sequential fallback, premium badging, predictor/probability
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
`bookmaker: "ESPN BET"` wherever they are shown.
