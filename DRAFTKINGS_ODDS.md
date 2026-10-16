# DraftKings Odds Integration

> ## ⚠️ Read this before enabling it in production
>
> **This is an unofficial, unlicensed feed.** DraftKings has no public API — no
> developer portal, no key application, no documentation. This integration reads
> the same undocumented JSON that powers `sportsbook.draftkings.com`, which:
>
> - **breaches DraftKings' Terms of Service**, and therefore carries real risk for
>   a product that takes payments (Paystack) and sells a Premium tier;
> - **changes without notice** — endpoint versions, event-group ids and payload
>   shapes have all moved before;
> - **is geo-gated to US IPs** and sits behind **Akamai bot detection**, so it can
>   start returning 403/451 for everyone at any moment;
> - may raise **data-licensing and gambling-advertising** obligations in the
>   jurisdictions you serve.
>
> It is behind a flag that is **off by default** and it degrades silently to the
> existing Stake.com feed. If DraftKings' business team or legal asks for it to
> stop, flip `DK_ODDS_DISABLED=true` — no redeploy needed. See
> [Swapping to a licensed provider](#swapping-to-a-licensed-provider-later) for
> the exit route.

---

## What was built

| Path | Role |
| --- | --- |
| `supabase/functions/draftkings-odds/index.ts` | Deno edge function: fetches DraftKings, caches, merges leagues, maps errors |
| `supabase/functions/draftkings-odds/normalize.ts` | Pure normalizer — DraftKings JSON → the app's `MatchOdds` shape. No Deno globals |
| `src/app/services/draftKingsOdds.ts` | Browser client for the function, plus the fuzzy team-name join |
| `src/app/services/matchOdds.ts` | Provider dispatch + merge (`draftkings` then `stake`), unchanged Stake path |
| `src/app/hooks/useMatchOdds.ts` | Sport-page odds resolution, now with a fuzzy fallback join |
| `src/app/components/OddsPanel.tsx` | Bookmaker switcher + spread/total/American detail |
| `src/app/services/__fixtures__/draftkings-*-v5.json` | Recorded payloads in both shapes DraftKings serves |

Nothing in the browser ever talks to DraftKings directly.

### Why an edge function

1. **CORS.** DraftKings sends no `Access-Control-Allow-Origin`, so a browser
   `fetch` is blocked outright — this is not a configuration problem you can fix.
2. **Geo-gating.** The host serves US IPs. Supabase edge functions run on US
   infrastructure; most of your visitors' browsers do not.
3. **Rate limiting.** One cached upstream call per league per minute for *all*
   visitors, instead of one per page view. This is the single most important
   reason: DraftKings rate-limits by IP, and the function's IP is shared.
4. **Payload size.** An event-group response is hundreds of KB of markets we do
   not want. Normalizing server-side sends the browser a few KB.

This mirrors the existing `supabase/functions/rapidapi/index.ts` pattern, with one
difference: **there is no API key**, because there is no API to get a key for.

---

## Deploy

```bash
supabase functions deploy draftkings-odds
```

No secrets are required. Optional function environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `DK_ODDS_DISABLED` | unset | `true` = operator kill switch, returns 503 immediately |
| `DK_SPORTSBOOK_SITE` | `US-SB` | State feed override, e.g. `US-NJ-SB`, `US-CO-SB` |
| `DK_CACHE_TTL_SECONDS` | `60` | Per-league cache TTL |
| `DK_TIMEOUT_MS` | `12000` | Upstream timeout |
| `DK_USER_AGENT` | Chrome 126 UA | DraftKings rejects the default `Deno/x.y` agent with 403 |

Then switch the client on:

```bash
VITE_ENABLE_DRAFTKINGS_ODDS=true   # .env locally, Vercel env var in production
```

Until **both** are done the app behaves exactly as it did before this change:
`defaultOddsProviders()` returns `['espn', 'stake']` (see ESPN_ODDS.md for the
always-on ESPN feed) and no DraftKings request is made. With the flag on, the
order is `['espn', 'draftkings', 'stake']`.

---

## Endpoint contract

```
GET https://<project>.supabase.co/functions/v1/draftkings-odds
    ?leagues=nfl,nba          # or ?sport=football (app Sport value)
    &markets=moneyline,spread,total
    &limit=50                 # per league, max 200
    &oddsType=prematch        # or live
    &site=US-SB               # optional, allowlisted
    &eventGroupId=88808       # optional escape hatch, numeric, single league only
Authorization: Bearer <anon key>
```

Response — a superset of the existing `OddsResponse`, so any consumer that
already reads `matches[].homeOdds/drawOdds/awayOdds` works unchanged:

```jsonc
{
  "success": true,
  "bookmaker": "DraftKings",
  "provider": "draftkings",
  "source": "unofficial",          // never mistake this for a licensed feed
  "oddsType": "prematch",
  "site": "US-SB",
  "leagues": ["nfl"],              // leagues that produced fixtures
  "requestedLeagues": ["nfl", "nba"],
  "matches": [
    {
      "id": "34118042",
      "dkEventId": "34118042",
      "homeTeam": "Seattle Seahawks",
      "awayTeam": "New England Patriots",
      "league": "NFL",
      "kickoffAt": "2026-09-25T00:15:00Z",
      "homeOdds": 1.571,            // decimal, what the existing UI renders
      "drawOdds": null,
      "awayOdds": 2.45,
      "american": { "home": "-175", "draw": null, "away": "+145" },
      "spread": { "line": -3.5, "homeOdds": 1.847, "awayOdds": 1.98,
                  "homeAmerican": "-118", "awayAmerican": "-102" },
      "total": { "line": 44.5, "overOdds": 1.909, "underOdds": 1.909,
                 "overAmerican": "-110", "underAmerican": "-110" },
      "markets": ["moneyline", "spread", "total"],
      "deepLink": "https://sportsbook.draftkings.com/event/34118042"
    }
  ],
  "warnings": ["nba: no fixtures survived normalization"],
  "failedLeagues": [],
  "fetchedAt": "2026-09-22T18:40:00.000Z"
}
```

An **empty slate returns HTTP 200 with `success: false`** — "no odds right now" is
a normal state (off-season, between rounds), and the client falls back on
`success` rather than on status. Non-200 is reserved for "DraftKings is refusing
us" or "this function is misconfigured".

### League table

Event-group ids live in `DK_LEAGUES` (`normalize.ts`). They are **not** stable
identifiers.

| Key | Event group | League | Sport |
| --- | --- | --- | --- |
| `nfl` | 88808 | NFL | football |
| `nba` | 42648 | NBA | basketball |
| `nhl` | 42133 | NHL | hockey |
| `mlb` | 84240 | MLB | baseball |
| `epl` | 40253 | Premier League | soccer |
| `ucl` | 40685 | Champions League | soccer |
| `laliga` | 40031 | La Liga | soccer |
| `bundesliga` | 40481 | Bundesliga | soccer |
| `seriea` | 40030 | Serie A | soccer |

Default slate when the caller names nothing: `nfl, nba, nhl, mlb, epl, ucl` — kept
short on purpose, since every entry is one request to a bot-gated host.

**To find or verify an id:** open the league on `sportsbook.draftkings.com` in a
browser (US IP), open DevTools → Network, filter for `eventgroups`, and read the
number out of the request URL. Test it without redeploying via
`?league=nfl&eventGroupId=<candidate>`.

Tennis has no confirmed event-group id and is therefore unmapped — the app's
tennis pages keep using the Stake.com feed.

---

## Normalization rules

The parts most likely to need attention when DraftKings reshapes something:

- **Payload root.** `findEventGroup()` searches for the node carrying both
  `events` and `offerCategories`/`offers`, because DraftKings has served this
  bare *and* nested under `eventGroupsResp`.
- **Two offer shapes.** Flat offers carry their own `eventId`; the shape the live
  endpoint actually returns is `offerSubcategory.offers` as an **array of arrays**
  whose outer index is the event's position in `eventGroup.events`. Both are
  handled, and the positional join is only used when an offer has no id.
- **Market classification reads the offer label first, alone.** DraftKings wraps
  moneyline, spread and total in one category called "Game Lines" — matching
  `label + category` would classify a *Total* as a moneyline because "Game Lines"
  contains "line". `classifyMarket` has a regression test for exactly this.
- **Player props are rejected** on `label + category` (`Player Props`, `Passing
  Yards`, `Player Total Points`, …) *before* market matching, because props carry
  event ids too and would otherwise arrive as game markets.
- **Numeric category ids are the last resort** (487 moneyline, 488 spread, 489
  total). They have moved before — props have been 492, then 583, then 1215.
- **Home/away** comes from the fixture title: US leagues read "Away **at** Home",
  soccer reads "Home **v** Away". `teamName1`/`teamName2` are preferred for
  *spelling* (they are the canonical names the rest of the app joins on) but never
  for ordering.
- **Prices** use `oddsDecimal` when it is > 1, else convert the American string
  (`-175` → 1.571, `+145` → 2.45). A `0` decimal — DraftKings' value for a
  suspended selection — is never treated as a price.
- **Suspended / closed offers are dropped**, as are started, ended, settled and
  cancelled fixtures when `oddsType=prematch`.
- **Ambiguity is dropped, never guessed.** If both sides resolve to the same name,
  or a fixture has no usable moneyline, it is skipped and reported in `warnings`.
  A missing price is recoverable; an inverted one is not.

### Team-name joining (client side)

DraftKings says "SEA Seahawks"; the fixtures this app joins against come from ESPN
and the seed data and say "Seattle Seahawks". Exact `matchJoinKey` equality
therefore misses most DraftKings rows, so `useMatchOdds` and the provider merge
also try `teamFuzzyMatch`.

That helper is **duplicated** from `sameTeam()` in `normalize.ts` — a Supabase
deploy uploads only the function's own folder, so the function cannot import from
`src/`. `draftKingsOdds.test.ts` asserts the two implementations agree on every
case, including the one that matters most: `Los Angeles Lakers` must **not** match
`Los Angeles Clippers`. If you change one, change both.

---

## Failure modes

| Symptom | Cause | What the user sees |
| --- | --- | --- |
| `HTTP 403 / 451 / 429` | Geo-block, bot detection, rate limit | Stake.com prices (merged mode) or an error with a "try the other book" hint (panel) |
| `HTTP 404` | Event-group id renumbered | That league is missing; others still work; warning names the league |
| Non-JSON body | Akamai/WAF challenge page | Treated as a failure, never parsed as odds |
| Timeout > 12s | Upstream slow | Falls back to the next provider |
| `success: false`, 200 | Off-season / empty slate | "No odds are posted for this match yet" |
| `DK_ODDS_DISABLED=true` | Operator kill switch | Immediate fallback to the next provider |

The merge order is `['espn', 'draftkings', 'stake']`: ESPN wins a contested
fixture (its rows carry spread and total detail and join exactly), DraftKings
fills the fixtures ESPN did not cover, and Stake.com fills the rest.
**A total DraftKings outage is invisible** — that behaviour is a test, not a
hope (`matchOdds.providers.test.ts` → "makes a total DraftKings outage invisible").

### Kill switches, fastest first

1. `DK_ODDS_DISABLED=true` in the Supabase dashboard — stops every upstream
   request immediately, no redeploy.
2. `VITE_ENABLE_DRAFTKINGS_ODDS=false` + redeploy — the browser stops asking.
3. Revert the flag default in `draftKingsEnabled()`.

---

## Testing

```bash
npm test          # 82 files / 566 tests
npm run typecheck # normalize.ts is pulled into the src program via type-only imports
```

Covered: American↔decimal conversion, both payload shapes, positional and
`eventId` joins, label-first market classification, prop rejection, suspended
offers, `oddsType` and `limit`, three-way draws, "Away at Home" vs "Home v Away",
abbreviated side names, `Lakers ≠ Clippers`, degradation on junk payloads,
provider dispatch and merge, fuzzy-dedupe without over-merging, request shape and
headers, timeouts, and in-flight de-duplication.

The fixtures are **hand-built from the documented shape, not captured** — this
sandbox has no outbound network. To refresh them from the real endpoint (US IP
required):

```bash
curl -s -H 'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36' \
  -H 'Accept: application/json' \
  'https://sportsbook.draftkings.com//sites/US-SB/api/v5/eventgroups/88808?format=json' \
  | jq '{eventGroup: {name: .eventGroup.name, events: .eventGroup.events[0:3], offerCategories: .eventGroup.offerCategories[0:1]}}'
```

Trim it to a few events before committing — a full payload is hundreds of KB.
Then check whether the tests still pass: **if they fail, DraftKings has changed
shape, which is the point of having them.**

Note that `supabase/functions/draftkings-odds/index.ts` (the Deno half) is not
executed by any test, consistent with `apiContract.test.ts`'s existing note that
the proxy side is "verified by reading, not executed". The normalizer it calls is
fully covered.

---

## Swapping to a licensed provider later

`fetchOdds({ providers: [...] })` and `OddsProvider` are the seam. To move to a
licensed aggregator that sells DraftKings odds (The Odds API documents
`bookmakers=draftkings`; SharpAPI, OddsPapi and OddsJam do the same):

1. Add `theoddsapi` to `OddsProvider` and a `fetchTheOddsApiOdds()` service
   mirroring `draftKingsOdds.ts`.
2. Add a route to `supabase/functions/rapidapi/index.ts` (or a sibling function)
   holding `THE_ODDS_API_KEY` — keys stay server-side, as everywhere else here.
3. Map its `bookmakers[].markets[].outcomes[].price` into the same `MatchOdds`
   shape; `americanToDecimal()` already exists if it returns American.
4. Put it **ahead of ESPN** in `defaultOddsProviders()` and keep DraftKings as
   fallback while you compare coverage, then delete this integration.

No UI, hook or test other than the provider list has to change — that is the whole
reason the seam exists.

---

## Responsible gambling

The existing copy is preserved unchanged: every odds surface carries
*"Odds are for informational purposes only and may shift before kick-off. Must be
18+. Please gamble responsibly."* DraftKings prices are attributed as
`bookmaker: "DraftKings"` wherever they are shown, and the panel's merged label
joins every contributing feed in provider order (e.g.
`ESPN BET + DraftKings + Stake.com`).
