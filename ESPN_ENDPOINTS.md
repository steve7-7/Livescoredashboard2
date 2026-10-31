# The ESPN endpoints behind a live odds panel

A working reference for the keyless ESPN feeds this site reads — where each number on an
odds card comes from, how to fetch it yourself, and what ESPN does and does not publish
about predictions.

The screenshot that prompted this is the app's own odds panel for **Green Bay Packers vs
Carolina Panthers**: moneyline `1.54` / `2.54` with `-185` / `+154` and `65%` / `39%`, a
`-3.5` / `+3.5` spread at `1.89` / `1.93`, and a `47.5` total at `1.89` / `1.93`. Every one
of those numbers is accounted for below, with the exact JSON field it is read from.

**Verification legend** — used throughout, because guessing at payload shapes is how odds
panels end up showing a line where a price should be:

| Mark | Meaning |
| --- | --- |
| ✅ | Fetched live on **2026-10-28** while writing this; the field names below are copied from the response |
| 🧩 | Not re-fetched here, but pinned by this repo's parsers and their tests against live data |
| ⚠️ | Documented upstream but **not verified** — treat as unknown until you check it yourself |

---

## 1. The short version

ESPN publishes no API key, no SLA and no public contract. What it does have is a set of
undocumented JSON endpoints that its own web and mobile clients call, and that anyone with
a browser can read. They are stable enough to build on and unofficial enough that you must
code defensively: every one of them can return `403`, an empty body, or a shape you did not
expect, and none of that is an "error" you can escalate.

Three hosts matter:

| Host | Root | What lives there |
| --- | --- | --- |
| `site.api.espn.com` | `/apis/site/v2/sports/…` | **The board.** Scoreboards, news, teams, summaries. Everything, in the shape the site renders, odds included. |
| `site.web.api.espn.com` | `/apis/…` | Some traffic the site has since moved off `site.api` (search, some league meta). Same `/apis` root. |
| `sports.core.api.espn.com` | `/v2/sports/…` | **The detail layer.** No `/apis` prefix. Per-event betting detail, predictors, win-probability series, futures, ATS records, athlete and team resource lookups. |
| `content.core.api.espn.com` | `/v1/sports/…` | **The newsroom.** Full editorial articles, by id. The one host that serves prose rather than numbers — see §6.5, including the reason not to use it. |

The split matters: a fixture list comes from `site`, and the odds *markets* for a fixture
come from `core`. They overlap — the scoreboard embeds a summary of each game's odds — but
only `core` gives you opening lines, closing lines, every provider, and the probability
reads.

For the panel in the screenshot, one `site` scoreboard call produces the whole card. Two
optional `core` calls add the win-probability strip.

---

## 2. URL anatomy

```
https://site.api.espn.com / apis / site / v2 / sports / {sport} / {league} / {resource}
                                                        football      nfl       scoreboard

https://sports.core.api.espn.com / v2 / sports / {sport} / leagues / {league} / events / {eventId}
                                                                        / competitions / {compId} / {resource}
```

- `{sport}` — `football`, `basketball`, `baseball`, `hockey`, `soccer`, `tennis`, `golf`,
  `mma`, `racing`. Note `motorsport` is `racing` upstream; the app maps it.
- `{league}` — the ESPN slug: `nfl`, `nba`, `mlb`, `nhl`, `eng.1`, `esp.1`, `uefa.champions`,
  `mens-college-basketball`, `college-football`, `atp`, `wta`, `pga`.
- `{eventId}` — the game. On NFL/NBA this equals the competition id; on soccer it often does
  not, so read both from the scoreboard rather than assuming: `events[].id` and
  `events[].competitions[0].id`.

Useful query parameters (all optional):

| Param | Example | Effect |
| --- | --- | --- |
| `dates` | `20261025` | The board for one YYYYMMDD, in **US Eastern** |
| `limit` | `100` | Cap events (default is usually 100 anyway) |
| `region` / `lang` | `us` / `en` | Localisation; `region=us` is what the odds prices assume |
| `season` / `seasontype` | `2026` / `2` | Pin a season instead of "current" |

---

## 3. Endpoint catalogue

The ones this project actually reads. `Repo` points at the code that consumes each.

| Resource | Host | Path | Returns | Repo |
| --- | --- | --- | --- | --- |
| League scoreboard | site | `/apis/site/v2/sports/{sport}/{league}/scoreboard` | Events with status, competitors, scores, broadcasts, and an embedded `odds[]` | `api/matches/odds.ts`, `src/app/services/espnMatches.ts` |
| Game summary | site | `…/{league}/summary?event={id}` | Header, boxscore, plays, and per-competition `odds[]` | `src/app/services/espnSummary.ts` |
| League news | site | `…/{league}/news?limit=40` | Articles with `categories[].team` tags | `src/app/services/espnNews.ts` |
| Teams | site | `…/{league}/teams` | Every club: id, abbreviation, colour, crest URLs | `src/app/services/espnTeams.ts` |
| Team schedule | site | `…/{league}/teams/{teamId}/schedule` | One club's season: results + fixtures | `src/utils/teamSnapshot.ts` |
| Standings | core | `/v2/sports/{sport}/{league}/standings` | Table groups and entries | `src/app/services/espnStandings.ts` |
| **Game odds** | core | `…/events/{eventId}/competitions/{compId}/odds` | One item **per book**, with open/close/current | `shared/espnOdds.ts` |
| **Win probabilities** | core | `…/competitions/{compId}/probabilities` | One item **per play** — a time series | `src/app/services/espnSecondOpinion.ts` |
| **Game predictor** | core | `…/competitions/{compId}/predictor` | ESPN's BPI projection for the game | `src/app/services/espnSecondOpinion.ts` |
| **Season futures** | core | `/v2/…/seasons/{season}/futures` | Award and championship markets | `shared/espnOdds.ts` (builder only) |
| ATS records | core | `…/seasons/{s}/{t}/types/{type}/teams/{id}/ats` | Against-the-spread record | `shared/espnOdds.ts` (builder only) |
| Team odds records | core | `…/teams/{id}/odds-records` | Over/under and totals records | `shared/espnOdds.ts` (builder only) |
| Athlete | core | `/v2/sports/{sport}/athletes/{id}` | Name, position, headshot | `src/app/services/espnScorers.ts` |
| Article body | content | `/v1/sports/news/{id}` | Full editorial text, related stories, keywords | **not used** — see §6.5 |

Everything above is server-side in this app. The browser only ever calls same-origin
`/api/...` routes — see §8 for why.

---

## 4. Reading the screenshot

### 4.1 The card, decoded

Assuming ESPN's core odds shape (which is the flattest and most complete of the two — §5.2),
each element maps like this:

| On the card | Value | Field | Host |
| --- | --- | --- | --- |
| Match line | Green Bay Packers vs Carolina Panthers | `events[].name`, `competitions[].competitors[]` | site |
| Competition | NATIONAL FOOTBALL LEAGUE | `leagues[0].name` | site |
| Provider chip | `ESPN` | `odds[].provider.name` (unrecognised brand → neutral label) | site / core |
| **Favourite:** Green Bay | Packers | `homeTeamOdds.favorite: true` | core |
| HOME price | `1.54` | `decimal(odds[0].homeTeamOdds.moneyLine)` where `moneyLine: -185` | core |
| AWAY price | `2.54` | `decimal(odds[0].awayTeamOdds.moneyLine)` where `moneyLine: 154` | core |
| HOME American | `-185` | `homeTeamOdds.moneyLine` | core |
| AWAY American | `+154` | `awayTeamOdds.moneyLine` | core |
| HOME implied | `65%` | `round(100 / 1.54)` — **computed, not sent** | — |
| AWAY implied | `39%` | `round(100 / 2.54)` — **computed, not sent** | — |
| Spread | `-3.5` / `+3.5` | `odds[0].spread` (`details: "GB -3.5"`) | core |
| Spread price | `1.89` / `1.93` | `homeTeamOdds.spreadOdds` / `awayTeamOdds.spreadOdds` | core |
| Total line | `47.5` | `odds[0].overUnder` | core |
| Total price | `1.89` / `1.93` | `odds[0].overOdds` / `odds[0].underOdds` | core |

Two of those deserve a second look, because they are where odds UIs usually go wrong.

### 4.2 The percentages are ours, not ESPN's

`1/1.54 = 0.6494 → 65%` and `1/2.54 = 0.3937 → 39%`. They sum to **104%**, not 100%.

That extra 4% is the bookmaker's margin — the *overround*, or vig. It is not an error, and
it is not "win probability". A de-vigged read divides each implied probability by the sum:

```
home = 0.6494 / 1.0431 = 62.3%
away = 0.3937 / 1.0431 = 37.7%   ← now sums to 100%
```

The panel shows the raw implied prices, which is the honest thing for a *price* display: it
says what the odds imply, including the margin. If you ever label a number "chance" or
"probability", de-vig it first, and say which you did. The spread and total markets carry a
similar margin — `1.89/1.93` implies `52.9% + 51.8% = 104.7%`.

### 4.3 Decimal and American are the same number

The card shows both, and people assume one is fetched and one computed. In practice ESPN
sends **American** on the core shape (`moneyLine: -185`, `overOdds: -112.0`) and **decimal**
inside the nested `open`/`close`/`current` blocks (`"decimal": 1.89`), so a client usually
converts in one direction and displays both.

```
american → decimal:   -185 → 1 + 100/185 = 1.5405 → 1.54
                      +154 → 1 + 154/100 = 2.54

decimal → american:   d ≥ 2      → (d − 1) × 100        → +100 × (d − 1)
                      d < 2      → −100 / (d − 1)       → 1.89 → −112
```

Round to two places for display; never round before computing an implied probability.

---

## 5. Odds: the two shapes you will meet

ESPN serves game odds in **two different structures**. They look similar and are not.
Confusing them is the single most common bug in this area — this repo shipped a version that
read only the line and left every price `null` because of it.

### 5.1 Scoreboard-embedded (host `site`) 🧩

`…/scoreboard` → `events[].competitions[].odds[]` — one entry per book, each market nested
one level deeper and carrying its payouts inside:

```jsonc
{
  "provider": { "id": "68", "name": "ESPN BET", "priority": 1 },
  "details": "GB -3.5",
  "overUnder": 47.5,
  "spread": -3.5,
  "moneyline": {
    "home": { "open": { "odds": "-170" }, "close": { "odds": "-185" } },
    "away": { "open": { "odds": "+145" }, "close": { "odds": "+154" } }
  },
  "pointSpread": {
    "home": { "close": { "line": "-3.5", "odds": "-112" } },
    "away": { "close": { "line": "+3.5", "odds": "-108" } }
  },
  "total": {
    "over":  { "close": { "line": "o47.5", "odds": "-112" } },
    "under": { "close": { "line": "u47.5", "odds": "-108" } }
  }
}
```

Four traps in that snippet:

1. **`spread` is the line, not the price.** `-3.5` is a handicap. The price is
   `pointSpread.home.close.odds` (`-112`). This repo refuses to read a price from `spread`
   at all, and has a test pinning that.
2. **Prices are American strings here** (`"-112"`), not numbers.
3. **Total lines are prefixed**: `"o47.5"` / `"u47.5"`. Strip the prefix before parsing, or
   you get `NaN`.
4. **`close` is the current price** on this shape — not "the price at kickoff". The core
   shape also uses `current`; accept either.

Advantage: one request returns odds for every game on the board, which is why the panel in
the screenshot can be built from a single call.

### 5.2 Core per-event (host `core`) ✅

`/v2/sports/football/leagues/nfl/events/{eventId}/competitions/{compId}/odds`

Response is a **collection envelope**, and each item is one provider:

```jsonc
{
  "count": 1, "pageIndex": 1, "pageSize": 25, "pageCount": 1,
  "items": [{
    "provider": { "id": "100", "name": "DraftKings", "priority": 1 },
    "details": "KC -2.5",
    "overUnder": 42.5,
    "spread": -2.5,
    "overOdds": -110.0,
    "underOdds": -110.0,
    "homeTeamOdds": {
      "favorite": true, "underdog": false,
      "moneyLine": -130,          // American, and present *here*
      "spreadOdds": -108.0,       // the spread price
      "open":    { "moneyLine": { "value": 1.64, "american": "-155" } },
      "close":   { "moneyLine": { "value": 1.76, "american": "-130" } },
      "current": { "moneyLine": { "value": 1.76, "american": "-130" },
                   "spread":   { "value": 1.92, "american": "-108" },
                   "pointSpread": { "alternateDisplayValue": "-2.5" } }
    },
    "awayTeamOdds": { "favorite": false, "moneyLine": 110, "spreadOdds": -112.0, "...": "..." },
    "open":    { "over": { "value": 1.9 }, "under": { "value": 1.9 }, "total": { "alternateDisplayValue": "42.5" } },
    "close":   { "over": { "value": 1.9 }, "under": { "value": 1.9 } },
    "current": { "over": { "value": 1.9 }, "under": { "value": 1.9 } },
    "moneylineWinner": false, "spreadWinner": false,
    "links": [ { "rel": ["home","desktop","bets","draftkings"], "href": "https://sportsbook…" } ],
    "propBets": { "$ref": "…/odds/100/propBets?lang=en&region=us" }
  }]
}
```

What this shape gives you that the scoreboard does not:

- **`open` / `close` / `current` per market.** Line movement is `current − open`, and it is
  the only honest way to show "the line moved from -2.5 to -3.5 overnight".
- **Every provider.** `count: 1` for this game; it can be several. Choose one book and stay
  with it, or you will mix prices from different books into one implied-probability sum and
  produce a number that means nothing.
- **Settlement flags** — `moneylineWinner`, `spreadWinner` — for a finished game.
- **Deep links** to the book's betslip, keyed by `rel`: `home`, `away`, `homeSpread`,
  `awaySpread`, `over`, `under`, `game`.

Still traps:

- `homeTeamOdds.moneyLine` is a **number** (American), while
  `homeTeamOdds.current.moneyLine.value` is **decimal** and `.american` is the same American
  price as a string. Pick one axis; don't average them.
- `pointSpread` appears inside `open`/`close`/`current` as
  `{ alternateDisplayValue: "-2.5", american: "-2.5" }` — that `american` field holds the
  *handicap*, not a price. It is the single most misleading key in the payload.
- `propBets` is a `$ref`, not inline data. **Verified 2026-10-31** on `soccer/eng.1` event
  `401879248`: `…/odds/100/propBets` resolves the whole market list (863 items, `pageSize`
  25, `pageCount` 35) — goalscorer, card, corner, total-band and correct-score types. It is
  still not allowlisted in this app and no surface reads it; see §7.

### 5.3 Provider ids 🧩

`odds[].provider.id` is stable across both shapes.

| id | Book |
| --- | --- |
| `68` | ESPN BET |
| `100` | DraftKings |
| `37` | FanDuel |
| `58` | BetMGM |
| `38` | Caesars |
| `2000` | Bet365 |

When one fixture carries several, pick by preference rather than by array order — this repo
prefers `68` → `37` → `58` → `38` → `2000`, because ESPN BET is the board's own display
price and is the most consistently present.

**Why the chip in your screenshot says "ESPN".** ESPN's public board is effectively a
single-book feed, and the brand it names is not always one of the six above. Rather than
print an unknown sportsbook's name — or hide prices to avoid naming a book — the app labels
those rows with the neutral `ESPN`. That is a deliberate display decision, not a missing
field.

---

## 6. Predictions and analysis: what ESPN actually publishes

"Predictions" covers four different things on ESPN, with very different reliability — and
"analysis" is a fifth, arriving as prose rather than numbers. The model outputs were all
verified live on 2026-10-28 for `DEN @ KC` (event `401872931`); the editorial material was
verified against NFL articles the same day.

### 6.1 The game predictor ✅ — one number per side

`…/competitions/{compId}/predictor`

```jsonc
{
  "name": "Denver Broncos at Kansas City Chiefs",
  "lastModified": "2026-10-28T09:00Z",
  "homeTeam": { "statistics": [
    { "name": "gameProjection", "displayName": "WIN PROB", "value": 59.572 },
    { "name": "matchupQuality", "value": 74.7 },
    { "name": "teamChanceTie",  "value": 0.322 },
    { "name": "teamPredPtDiff","value": 2.393 },
    { "name": "teamOffEff",    "value": 81.658 }
  ]},
  "awayTeam": { "statistics": [ { "name": "gameProjection", "value": 40.106 }, "…" ] }
}
```

- The number you want is `statistics[].name === "gameProjection"` → **percentage** (0–100).
  Home `59.572` + away `40.106` + tie `0.322` = `100.000` exactly. That is your receipt that
  you parsed it right.
- Same figure appears in the summary payload's `predictor` block for many sports.
- **Coverage:** strong for NFL and college football (it is ESPN's BPI), thinner or absent
  elsewhere. Absent is normal, not an error — fall back to §6.2 or show nothing.
- **Soccer: absent.** Probed 2026-10-31 on `eng.1` — this endpoint and §6.2 both answer
  `400 Predictor is not supported for sport: soccer, league: eng.1`. Do not build a soccer
  "win probability" from them; de-vig `odds[]` instead (see `ESPN_ODDS.md` → *No-vig
  chances and line movement*).

### 6.2 Win probabilities ✅ — a per-play time series, not a single number

`…/competitions/{compId}/probabilities`

```jsonc
{
  "count": 172, "pageIndex": 1, "pageSize": 25, "pageCount": 7,
  "items": [{
    "homeWinPercentage": 0.5973,        // share, 0–1
    "awayWinPercentage": 0.4027,
    "tiePercentage": 0.0,
    "spreadCoverProbHome": 0.5,
    "spreadPushProb": 0.0,
    "totalOverProb": 0.5,
    "totalPushProb": 0.0,
    "sequenceNumber": "100",
    "secondsLeft": 0,
    "lastModified": "2026-09-15T05:50Z",
    "source": { "id": "2", "description": "feed", "state": "full" }
  }]
}
```

This is the part people get wrong. **The response is one item per play** — 172 items across 7
pages for a completed game — not a pregame prediction:

- **Pregame read** = the first item (`sequenceNumber: "100"`; `spreadCoverProbHome: 0.5`
  means ESPN's model gave the home side a coin-flip *against the spread* at the closing
  line — not that the game itself was a pick'em). Page 1, first element. This is what a
  "who wins?" badge should use.
- **Live graph** = the series itself: `sequenceNumber` on the x-axis, `homeWinPercentage` on
  the y-axis.
- **Final read** = the last item on the last page (`pageCount: 7`), not the first.
- Values are **shares 0–1**, not percentages. `0.5973` is 59.7%. Some payloads use `62%`
  strings; a tolerant parser should accept `0.5973`, `59.73` and `"62%"`.
- It also carries market probabilities the book doesn't publish as a market:
  `spreadCoverProbHome`, `spreadPushProb`, `totalOverProb`, `totalPushProb`.

Practical caveat: pagination here is real. If your client cannot pass `page`/`pageIndex`
upstream (this app's proxy forwards only `limit`), you are reading page 1 — which is the
pregame window and exactly what a pre-match badge needs, but *not* the final result. Don't
label page 1 "final".

### 6.3 Season futures ✅ — 22 markets for the NFL

`/v2/sports/football/leagues/nfl/seasons/2026/futures`

```jsonc
{
  "count": 22,
  "items": [{
    "id": 1208, "name": "Regular Season MVP", "displayName": "Regular Season MVP",
    "futures": [{
      "provider": { "id": "100", "name": "DraftKings", "active": 1, "priority": 1 },
      "books": [
        { "athlete": { "$ref": "…/athletes/3918298" }, "value": "+170" },
        { "athlete": { "$ref": "…/athletes/4361741" }, "value": "+350" }
      ]
    }]
  }]
}
```

- `items[]` = one entry per market (MVP, Offensive Player of the Year, Super Bowl winner, …).
- `value` is an **American string**; convert before display. Prices are sorted by the book,
  not necessarily ascending — sort yourself.
- `athlete`/`team` entries are `$ref`s. Each one is another request, so hydrate lazily and
  cache — 40 athletes per market adds up fast.

### 6.4 ATS and odds records ⚠️

`…/seasons/{season}/types/{type}/teams/{teamId}/ats` and `…/odds-records`

Present and used by ESPN's own betting pages: a team's against-the-spread and over/under
records. This repo builds and allowlists the paths but has no parser, so **the shapes are
unverified**. Fetch one before building a UI on it — and treat a `404` as "no record", not
as a bug.

### 6.5 Editorial analysis — prose, and why we do not use it ✅

Yes. ESPN publishes its own written analysis, and it is retrievable in two tiers.

**Tier one — what we use: headline + standfirst (`site`) ✅**

`/apis/site/v2/sports/{sport}/{league}/news` returns, per article: `headline`, `description`
(one-sentence standfirst), `byline`, `published`, `premium`, image assets, `links.web.href`,
and `categories[]` tagging the league, teams and athletes. No body.

Two fields do real work here:

- **`type`** distinguishes `"Story"` (a written piece — analysis, feature, ranking, mailbag)
  from `"HeadlineNews"` (a short wire item). The NFL feed on 2026-10-28 mixed them: a
  1,200-word 49ers trade-deadline analysis came back as `Story`, a four-players-ruled-out
  injury note as `HeadlineNews`. If you want analysis specifically, that is the filter.
- **`premium`** marks ESPN+ gating. A `true` here means the headline is public and the piece
  is not; never surface more than the teaser.

This tier is what every headline on the site is built from: headline, standfirst, byline,
*Reported by ESPN*, and a link out.

**Tier two — full article text (`content`) ✅**

Every article carries its own `links.api.self`, pointing at a different host:

```
GET https://content.core.api.espn.com/v1/sports/news/{id}
```

Verified on 2026-10-28 against two NFL pieces. Beyond the headline fields above, it returns:

| Field | Contents |
| --- | --- |
| `story` | **The complete article body**, as text with `\n` paragraph breaks |
| `related[]` | Further pieces on the same subject — id, headline, byline, image, link |
| `keywords[]` | `["NFL", "DeForest Buckner", "San Francisco 49ers", "Nick Wagoner"]` |
| `isLiveBlog` | Whether the "article" is actually a running live file |
| `tracking.coverageType` | e.g. `"InstantAnalysis"`; also appears as an `editorialindicator` category |
| `video`, `images` | Ready-made assets, including HLS and progressive sources |

So the technical answer is unambiguous: **yes, ESPN serves full analysis** — a real
1,200-word column came back intact, quotes and all.

**And here is why this app does not read that field.**

ESPN's terms prohibit republishing their editorial content. "The endpoint returns it" and
"we may publish it" are different questions, and only the second one matters on a live site.
The `story` field is listed above so that nobody re-discovers it and assumes the omission was
an oversight: it is a licensing boundary, not a technical one. What the site does instead is
the thing that is both allowed and durable — a short attributed teaser plus a link to the
original, so ESPN gets the pageview and we get the context.

If you ever want more analysis on a page, the levers that do not cross that line are:
`related[]` (for "more on this story" links), `type: "Story"` (to prefer analysis over wire
copy in a feed), and the model outputs in §6.1–6.4, which are ESPN's *numbers*, not its
prose.

**Not verified:** the match-summary payload is widely reported to carry an `article` block
(recap in the past tense, preview before kickoff). This repo's summary parser does not read
one, and the payload is ~50 pages of JSON, so it was not chased down here. Treat it as ⚠️
until you fetch a summary for a finished game and find the key yourself.

### 6.6 What is *not* available

Worth writing down, because it stops people building on sand:

- **No live in-play odds** on the public board. ESPN's `odds` blocks are pre-match
  (`status.type.state === "pre"`). The aggregator filters to pre-match for exactly this
  reason: a "live odds" panel built on this feed is either stale or wrong.
- **Props are behind a `$ref`, never inline.** `propBets` does resolve (verified
  2026-10-31: 863 items for one EPL fixture), but only via an extra call per provider, and
  no surface here reads it. Correct score is type `284` and carries **no scoreline label**,
  so it cannot be rendered from this feed.
- **No historical odds archive.** You get `open`, `close` and `current` for the current
  fixture — not a timestamped history. If you want line movement over time, you must record
  it yourself.
- **No "expert picks" contract.** Some summary payloads carry a `pickcenter` block; coverage
  varies by sport and season and ESPN has moved away from it. Don't promise picks from it.
- **No prediction for props, margins, or player markets.** `gameProjection` is a win
  probability. Anything fancier is a different product.

---

## 7. Feasibility: what you could build

| Feature | Data | Verdict |
| --- | --- | --- |
| Odds panel like your screenshot | scoreboard `odds[]` | ✅ Shipped — one request builds the whole card |
| Line movement ("opened -2.5, now -3.5") | core `open` vs `current` | ✅ Available, one request per event |
| "Who wins?" badge | predictor `gameProjection`, else first probability item | ✅ Shipped on the predictions page |
| Live win-probability chart | `probabilities` series + pagination | ⚠️ Possible; needs 7 pages, and the series is per play, so cache hard |
| Championship / award board | `futures` | ✅ Data verified; needs athlete hydration and caching |
| ATS / O-U records table | `ats`, `odds-records` | ⚠️ Unverified shape — fetch before designing |
| Player props | `propBets` (`$ref`) | ✅ Reachable, 1 call per book; correct score is unlabelled |
| In-play odds | — | ❌ Does not exist publicly |
| Analysis teaser (headline, standfirst, byline, link) | site `news` | ✅ Shipped — every headline on the site |
| "More on this story" links | content `related[]` | ✅ Available, unused |
| Full article text | content `story` | ❌ Retrievable, **not licensed for republication** |
| Match recap / preview copy | summary `article` | ⚠️ Reported, unverified here |

---

## 8. Calling it without getting blocked

**Keyless does not mean unowned.** These are undocumented endpoints serving a commercial
site; the polite assumptions are: identify yourself, cache, time out, and do not fan out.

What this repo does, and would do again:

1. **Don't call ESPN from every visitor's browser.** This is *not* a CORS problem — the
   public hosts mostly do send `Access-Control-Allow-Origin: *`, which is exactly why a
   direct call is tempting. But it puts a third-party origin on every page load (they see
   your visitors' IPs, and you inherit their latency with no cache of your own), and it
   leaves no single place to enforce a timeout or an allowlist. Every read here goes through
   a same-origin route (`/api/matches/odds`, `/api/espn`) instead: one controlled egress
   point, one cache, one set of bounds.
2. **Allowlist paths server-side.** `/api/espn` accepts a `path` plus a `host`, and validates
   it against a per-host regex list (`api/espn.ts`). A caller cannot pass
   `../../admin` because no pattern matches it. Query params are allowlisted too —
   including `dates`, `limit`, `region`, `season`, `seasontype`.
3. **Bound every request.** 8 s timeout on the proxy, 10 s per board fetch in the odds
   aggregator, `AbortSignal.timeout` throughout. A hung ESPN socket must not become a hung
   page.
4. **Cache.** 30 s on `/api/espn`, 60 s on odds boards, with a bounded map (40–250 entries).
   Cache *misses* too — a 403 hammered 200 times is how a keyless feed becomes a blocked IP.
5. **Treat every failure as "no data".** Non-OK upstream → empty rows, never an exception
   that blanks a page. The odds aggregator returns `warnings[]` alongside rows so a partial
   failure is visible without being fatal.

A minimal, respectful client:

```ts
// One game's full market, straight from the core layer.
const eventId = '401872931';
const compId  = eventId;               // NFL: same id. Soccer: read competitions[0].id.
const url =
  `https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/` +
  `events/${eventId}/competitions/${compId}/odds?region=us&lang=en`;

const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
const { items = [] } = res.ok ? await res.json() : {};

const toDecimal = (american: number) =>
  american > 0 ? 1 + american / 100 : 1 + 100 / Math.abs(american);

const book = items[0];                 // or pick by provider.id preference
const panel = {
  provider: book?.provider?.name ?? 'ESPN',
  home:  toDecimal(book?.homeTeamOdds?.moneyLine),   // -185 → 1.54
  away:  toDecimal(book?.awayTeamOdds?.moneyLine),   // +154 → 2.54
  spread: book?.spread,                             // -3.5  (the line)
  spreadHomePrice: toDecimal(book?.homeTeamOdds?.spreadOdds),
  total: book?.overUnder,                           // 47.5
  over:  toDecimal(book?.overOdds),                 // -112 → 1.89
  under: toDecimal(book?.underOdds),                // -108 → 1.93
};
```

```python
# Same panel in Python, plus the de-vigged read.
import requests

r = requests.get(
    "https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/"
    "events/401872931/competitions/401872931/odds",
    params={"region": "us", "lang": "en"},
    timeout=8,
)
book = r.json()["items"][0]

def dec(a):                    # American → decimal
    return round(1 + a / 100, 2) if a > 0 else round(1 + 100 / abs(a), 2)

home, away = dec(book["homeTeamOdds"]["moneyLine"]), dec(book["awayTeamOdds"]["moneyLine"])
raw = [1 / home, 1 / away]
fair = [p / sum(raw) for p in raw]          # de-vig: sums to 1

print(f"{home:.2f} / {away:.2f}")           # 1.54 / 2.54
print([f"{p:.1%}" for p in raw])            # ['64.9%', '39.4%']  ← includes the vig
print([f"{p:.1%}" for p in fair])           # ['62.3%', '37.7%']  ← sums to 100%
```

**To find an event id** — one scoreboard call, then read both ids from the event:

```bash
curl -s 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard' | jq -r '
  .events[] | [.id, .competitions[0].id, .name] | @tsv'
```

---

## 9. Map of this repo

| File | Responsibility |
| --- | --- |
| `api/espn.ts` | Same-origin proxy. Allowlists `path` per host, validates params, 30 s cache |
| `api/matches/odds.ts` | Odds aggregator: reads boards ×N days, filters pre-match, maps, flags premium |
| `shared/espnOdds.ts` | Pure helpers both sides import: provider table, `mapOdds`, decimal maths, core path builders, parsers. Runtime-free on purpose |
| `src/app/services/espnOdds.ts` | Browser client for the aggregator + core betting reads |
| `src/app/services/espnSecondOpinion.ts` | Resolves a fixture to an ESPN event, then reads predictor → probabilities |
| `src/app/services/espnSummary.ts` | Match summary: header, boxscore, plays, embedded `odds[]` |
| `src/utils/nflSnapshot.ts` | Build-time NFL board snapshot for the prerendered page |
| `ESPN_ODDS.md` | The *product* decisions around odds (freemium flag, joining, responsible gambling) — this file is the *protocol* reference |

The two documents are deliberately separate: `ESPN_ODDS.md` answers "what does the app do
with odds", this one answers "what does ESPN actually send".

---

## 10. Ground rules

- **Attribution.** ESPN's terms do not grant redistribution rights to their data or their
  journalism. This app links back to ESPN-sourced surfaces and never re-publishes their
  editorial content as its own — including the `story` field in §6.5, which is technically
  retrievable and not licensed for republication.
- **A price is not a promise.** Odds move up to kickoff and are void or adjusted after the
  fact. Any panel showing them should say so — the one in the screenshot does.
- **A prediction is not a price.** `gameProjection` is a model output. Displaying it beside a
  market is useful context; blending the two into one "confidence" number is not, and this
  app deliberately keeps the published pick primary and ESPN's read labelled alongside it.
- **18+ and responsible gambling.** Any surface that shows odds carries the age line and a
  responsible-gambling notice. That is not decoration; it is the reason the odds surfaces can
  exist at all.

---

*Verified against live ESPN responses on 2026-10-28. Endpoints are undocumented and can
change without notice — when a shape looks wrong, fetch it again before assuming the parser
broke.*
