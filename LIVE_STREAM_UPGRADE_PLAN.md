# Live stream — upgrade audit

**Date:** 24 Oct 2026 · **Branch:** `arena/5635718b-livescoredashboard2` (from `main` @ `c38db27`)
**Verdict:** the feature works, but it is sized for the ~70-match feed it was built against. Today the
same feed returns **438 live events across 239 competitions, in a 1.4 MB uncached payload**, and
nothing on the page ever refreshes. Two fixes are correctness bugs, three are scale ceilings, the
rest is polish.

> **Sprints 1 and 2 are done** — see §7 and §8 for what shipped and what is measured. Sprint 3
> (operations & player) is still open.

---

## 1. What I measured today

| Probe | Endpoint | Result |
|---|---|---|
| 188 | `/functions/v1/make-server-ed1dd9fb/streams/live` | `200`, **1,409,388 bytes**, **438** in-progress events, **239** distinct competitions |
| 189 | `/functions/v1/make-server-ed1dd9fb/stream/PdbsZdb` | `{"error":"Stream API request failed with status 500","details":"{\"url\":\"\"}"}` — primary provider still dead |
| 187 | `/functions/v1/stream-fallback` | `200`, 20,245 bytes, **17** matches, 17 playable, 1 page (it was 47 across 3 pages earlier the same day) |
| — | stream test suites (9 files) | **91 tests green** |

Payload detail: the 438 events alone are **1,545,046 bytes** ≈ **3,528 bytes per event**. That is the
upstream's full Sofascore-style object — team colours, country, `fieldTranslations` in four languages,
`uniqueTournament` duplicating `tournament`, `season`, `changes`, `eventFilters`, `subTeams: []` — none
of which the UI reads.

**Traffic cost per streams-page load:** 1 uncached listing call + up to 3 coverage-probe calls
(`PROBE_LIMIT = 3`, cached 5 min per tab). During an outage the fallback adds 1–3 more. Navigate away
and back, and the 1.4 MB listing is fetched again.

---

## 2. How it fits together today

```
StreamsPage ──useLiveStreams──> /streams/live (make-server, deployed v77)
                    │                   └─ probe: 3× /stream/:id  → "is the provider alive?"
                    │
                    └─ if provider-wide failure ──> /stream-fallback ──> 1xapi (key server-side)
                                                          └─ HlsPlayer (hls.js/light, lazy)
                    └─ else ──> iframe embed from the primary provider
```

Good bones, worth keeping: the backup is a true fallback (never replaces the primary), the key never
reaches the browser, coverage distinguishes *network failure* from *no video*, and the player fails
through a server list instead of dying on the first dead link.

---

## 3. Findings

### P0 — correctness (the page currently lies in two places)

**3.1 · "Stream listings refresh automatically" is false.**
`src/app/pages/StreamsPage.tsx:431` says so; there is no `setInterval`, `visibilitychange` listener or
polling anywhere in the streams code — `useLiveStreams` fetches once on mount
(`src/app/hooks/useLiveStreams.ts:350`). A live-scores page that never updates shows stale scores and
a stale minute for as long as the tab is open.

**3.2 · The hero CTA disagrees with the hero picker.**
`StreamsPage.tsx:218` and `:242` choose the featured card with `hasPlayableStream` (which understands
backup HLS links), but `HeroFeaturedMatch` at `StreamsPage.tsx:84` still computes
`streamReady = Boolean(match.streamId && !match.streamUnavailable)`. A backup-sourced hero — the exact
case the fallback exists for — renders a blue **"Open Demo Player"** while a fully playable stream sits
behind it.

**3.3 · The deployed `make-server-ed1dd9fb` is v77, older than the repo.**
Visible in the probe: the repo's `/stream/:matchId` returns the upstream status, the deployed one
returns `200` wrapping an error body. Bugs fixed in the repo since v77 are not live.

**3.4 · The fallback only engages when the *whole* provider fails.**
`useLiveStreams.ts` calls `applyFallback` only when `probeStreamCoverage` returns `unavailable` (or the
listing throws). If two of three probes succeed, coverage is `available` and the backup never loads —
every other card the primary cannot actually play keeps its "Watch" label. Per-match fallback is
missing.

### P1 — scale (what breaks first as traffic grows)

**3.5 · 1.4 MB listing, no cache, no projection.**
Every load pays for the full upstream object twice: once at the provider, once over the wire. A server
projection to the ~12 fields the UI reads should land around **150 KB (est., ~10× smaller)**, and a
30–60 s memo would collapse repeated loads to one upstream call.

**3.6 · Everything renders at once.**
`LiveStreams.tsx:208` maps every match into a `motion.div` (with a stagger), and
`StreamsPage.tsx:400` renders **239 league chips**. At today's peak that is 438 animated cards plus
239 chips on first paint, plus one ESPN metadata fetch per identified league, fired in an unbounded
`Promise.all` (`streamLeagueIdentity.ts:99`).

**3.7 · `stream-fallback` is callable by anyone.**
It is deployed with `verify_jwt: false` and `Access-Control-Allow-Origin: *`. The key stays safe, but
the 50 requests/minute plan is exposed to anyone who finds the URL — and this endpoint is the only
thing keeping video on the page.

**3.8 · The probe spends quota to confirm a known outage.**
Three calls per 5 minutes per tab, all of which currently return 500. Negative verdicts should be
cached longer (10–15 min) and the probe skipped entirely while the last verdict says "unavailable".

### P2 — resilience & operations

**3.9 · No monitoring.** Nothing checks that either provider is alive; the outage that started this
work was discovered by a user. An hourly scheduled probe that fails loudly (`playable === 0` for both
sources) is a few dozen lines.
**3.10 · No last-good cache.** A failed listing drops straight to demo cards; the previous successful
listing is not kept in `sessionStorage`/`localStorage`.
**3.11 · No abort on unmount / no pause when hidden.** In-flight fallback requests keep running after
navigation; polling (once added) must pause on `document.hidden`.
**3.12 · One backup source.** 1xapi is the single point of failure behind the fallback; it has its own
outages and only covers matches near kickoff.

### P3 — player & UX

**3.13 · `HlsPlayer` lacks**: quality/level selector, picture-in-picture button, `role="alert"` /
`aria-live` on the loading and error overlays (screen readers miss state changes today), and any
`crossOrigin` handling.
**3.14 · No feedback loop or telemetry.** A viewer whose stream dies has no "report broken" path, and
nothing records hls.js fatal errors — the same data would tell us which provider/server is degrading.
**3.15 · No retry backoff.** `failCurrent` walks the server list once; if every link is down the viewer
gets a Retry button and nothing else.

---

## 4. Recommended sequence

### Sprint 1 — truth & cost (≈half a day, highest value per line)
1. Project and cache the listing server-side (~350 KB → 60 s memo → `Cache-Control`).
2. Add auto-refresh: 60 s while visible, pause on `visibilitychange`, "updated 12 s ago" label — or
   delete the false copy.
3. Fix `HeroFeaturedMatch` to use `hasPlayableStream` (3.2).
4. Set `verify_jwt: true` on `stream-fallback` (the client already sends the anon key).
5. Redeploy `make-server-ed1dd9fb` from the repo (3.3).

### Sprint 2 — fit the real feed (≈1 day)
6. Cap the grid: "show more" pagination or windowing; collapse league chips to the top 12 + a filter.
7. Per-match fallback: try the backup for matches the probe marked dead, not only on provider-wide
   failure.
8. Probe budget: cache negative verdicts 15 min, skip while unavailable.
9. Cache the last good listing for instant paint and offline tolerance.

### Sprint 3 — operations & player (≈1–2 days)
10. Hourly health check for both providers with an alerting channel.
11. Playback telemetry (fatal hls.js errors, per-server success) + "report broken stream".
12. Player polish: quality menu, PiP, `aria-live` states, exponential retry.

---

## 5. Test gaps to close alongside

- No tests for the edge function itself (`stream-fallback`): key fall-through, cache hit/miss, 429.
- No test asserting the listing stays under a payload budget once projection lands.
- No test that the hero CTA label matches `hasPlayableStream` (regression for 3.2).
- No coverage for auto-refresh behaviour (fake timers, `visibilitychange`).
- No end-to-end check that a fallback card plays (jsdom stops at the `<video>` element).

---

## 6. Deliberately not proposed

- **DRM (`.mpd`) support** — the backup provider's DRM links need a licence server we do not have.
- **A custom player skin / FLV support** — 2 of 17 matches at most, and hls.js already covers the rest.
- **A third provider right now** — quota, not source count, is the binding constraint; fix 3.5/3.8 first.
- **Server-side proxying of video bytes** — bandwidth cost with no user-visible gain; the links send
  `access-control-allow-origin: *`.

---

## 7. Sprint 1 — shipped

| Item | Before | After |
|---|---|---|
| Listing payload | 1,409,388 B (438 events, ~3.5 KB each) | **15,419 B** (35 live cards, ~440 B each) |
| Upstream calls | one per page load | one per 45 s (`X-Cache: HIT`) |
| Refresh | none, despite copy promising it | 60 s while visible, paused when hidden |
| Hero CTA | "Open Demo Player" over a working backup stream | uses `hasPlayableStream`, so it reads "Watch Live Now" |
| `stream-fallback` auth | `verify_jwt: false`, CORS `*` | `verify_jwt: true` — no key = `401`, quota protected |
| Listing route | `/make-server-ed1dd9fb/streams/live` (deployed v77, older than the repo) | new single-file `streams-live` function, deployable on its own |

**Measurement note:** the provider switched payload shape between the audit and the deploy. The
1.4 MB sample was a Sofascore-style `{ matches: { events: [...] } }` feed; the current one is a flat
`{ events: [...] }` list of ~350 B rows with opaque ids (`1l4rjnhnyd9vm7v`) — the ones `/stream/:id`
resolves. Both shapes are handled by the projection, so the win holds either way; the 15 KB figure is
the flat shape and would be ~280 KB (est.) for a 438-event Sofascore day.

Still open from §3: per-match backup fallback (3.4), grid/chip pagination (3.6), probe budget (3.8),
monitoring (3.9), last-good cache (3.10), player polish (3.13–3.15).

---

## 8. Sprint 2 — shipped

| Item | Before | After |
|---|---|---|
| Grid | every match rendered, 40+ animated cards at peak | **16** cards + "Show all N live matches" |
| Competition chips | every league (200+ on a big day) | **12** + "Show all N competitions" |
| ESPN metadata | unbounded `Promise.all` over every league | **6 at a time** (`LEAGUE_META_CONCURRENCY`) |
| Per-match fallback | backup consulted only on a *total* outage | dead cards are rescued individually, and only fixtures already on the page are eligible |
| Probe budget | every verdict cached 5 min | outage verdicts cached **15 min**; a known outage costs zero calls until it expires or Retry is pressed |
| Failed listing | dropped straight to demo cards | **last good listing** kept in `localStorage` (30 min window, 120-card cap), painted instantly on the next visit |

Two bugs found while wiring this, both now covered by tests:

1. **A background refresh would have undone the fallback.** The 60 s poll replaced the merged
   backup cards with a fresh primary listing — which, during the outage, has no playable links. The
   next poll a minute after load would have quietly stripped video off the page. The backup listing
   is now remembered and re-merged on refresh.
2. **`normalizeTeamName` did not strip accents,** so "Làzio" never paired with "Lazio" and those
   fixtures could never be matched or rescued. It now normalises NFD and drops combining marks.

Test status: **175 files / 1,581 tests** (was 174 / 1,543). New suites: `streamListingCache` (14),
plus 9 for rescue/cached paint, 5 for probe budget, 4 for the grid cap, 4 for concurrency and 1
page-level chip-strip test.

Still open (§3): monitoring (3.9), abort-on-unmount (3.11), player polish (3.13–3.15), a second
backup source (3.12).

## 9. Upcoming fixtures — shipped

**The problem.** The Watch page could only ever show matches that had already kicked off. Nothing
server-side distinguished a fixture from a live one, so the client dropped every scheduled row on
arrival (`liveOnly`) and the page showed an "Upcoming" *count chip* for fixtures it never listed.

**Why it is not just "show the other rows".** A scheduled fixture has no stream link — the provider
publishes the servers array 5–15 minutes before kick-off. Listing one in the live grid means a
"Watch" button that either 404s or opens the demo player over a match nobody can watch yet. So the
two kinds are separated all the way down:

| Layer | Change |
|---|---|
| `streams-live` | `matches` is now **always** live-only; not-yet-kicked-off rows go to a new `upcoming` array (6 h window, 12 rows, sorted by kick-off). The old "send everything when nothing is live" escape hatch is gone. |
| `stream-fallback` | takes `?status=upcoming` (provider word `vs`), with its own cache per status. |
| `streamApi` | `extractUpcomingStreamMatches` reads only `upcoming` — never falls back to `matches`, so a mixed payload cannot leak into the live grid. |
| `useLiveStreams` | keeps `upcoming` in its own state; uses the primary list when present, otherwise asks the backup provider (5-minute TTL — fixtures do not move every minute). Carried through the last-good cache. |
| `LiveStreams` | new **Coming up** section: kick-off clock + "in 40 min", league, and **no Watch/Preview button at all**. Fixtures whose kick-off has passed while the page was open are filtered at render time. |

The card type (`UpcomingMatch`) carries no `streamUrl`/`streamServers`/`streamId`, so it is not
possible to hand one to the player by accident — the guarantee is in the type, not in a UI check.

Test status: **176 files / 1,630 tests**. New: 8 for the upcoming mapping/loading, 3 for the hook's
primary→backup fall-through, 8 for the section and `describeKickoff`, 4 for the cache round-trip,
2 for the payload extractor, plus the `streams-live`/`stream-fallback` suites (23 / 16).

**Provider note (2026-10-25):** the primary provider's `/all-match` is answering **429 — daily
quota exhausted on the BASIC plan**, so `streams-live` returns 502 and the page is currently served
entirely by `stream-fallback`. Everything above degrades correctly in that state, but the primary
listing will not return until the plan resets or is upgraded.

## 10. Broadcasts — a second provider on its own page

The Watch page answers *"which live match can I watch right now?"*. The second provider
(`sportsrc.org`) answers a different question — *"which matches have a broadcast, and on what
feeds?"* — and its payload cannot answer the first one: no minute-by-minute commentary, and its
feeds are embed pages rather than HLS files. Putting that on the Watch page would mean one of the
two lying about what it knows, so it lives at **`/broadcasts`**.

The provider ships two APIs, and the page reads both:

| | V2 (`api.sportsrc.org/v2/`) | V1 (`api.sportsrc.org/?data=…`) |
|---|---|---|
| Auth | `X-API-KEY` header | none |
| Listing | fixtures grouped by league, with country, flag, round | flat rows, no competition |
| Status / score | `inprogress`/`notstarted`, `1st half`, live score | none — inferred from kick-off |
| Feeds | 2–4 per fixture, `language` usually `"Unknown"` | 10–17 per fixture, labelled (`English - ESPN+`) |
| Quota | 1,000 requests/day free, every call counts | unmetered |

**V2 is primary — for football only.** It is the only one that can group by competition or show a
live score, and the competition is most of the page. **V1 is the outage path**: when the proxy fails
— allowance spent, key rejected, function cold — the page falls back to the keyless list and says so
in a notice, instead of showing "nothing is on".

### Other sports: V1 only, and why

V2 advertises a `sport` parameter and **ignores it**. Probed 2026-10-26:

| request | bytes | leagues | matches |
|---|---|---|---|
| `?sport=basketball&status=upcoming` | 46,526 | 34 | 54 |
| `?sport=hockey&status=upcoming` | 46,522 | 34 | 54 |
| `?sport=tennis&status=upcoming` | 46,522 | 34 | 54 |

The four-byte spread is exactly the length difference of the echoed filter string between
`basketball` (10) and `hockey`/`tennis` (6): the payloads are otherwise identical, and the first
league is "Championnat National, Benin" — football. V2's own catalog agrees: `?type=sports`
returns **one** sport. So a Basketball tab reading V2 would have listed football fixtures under a
Basketball heading.

Every other sport therefore reads V1 directly (no fallback banner — V1 is the intended source
there, not a downgrade), and the proxy refuses `sport != football` with a 400 rather than
forwarding a request whose answer would be mislabelled. That is the last line of defence: the
client branch prevents it, the proxy guarantees it.

V1 carries all fifteen categories. Football, basketball, hockey and baseball list real fixtures; the
rest list **channels** — rows with `teams.home.name: null` and everything in `title` ("Fox Cricket",
"Sky Sports Golf", "2026 European Championship | Day 4 S2"). Those are not a degraded case: they
carry the same language-labelled feeds (`English - Kayo`) as a fixture, so the page renders them as
channel cards. A row with `date: 0` is a 24/7 channel and is always live; one with a future `date`
is a scheduled event. Dropping the team-less rows — the obvious reading of "a match needs two
teams" — would have emptied tennis, cricket, golf, darts and rugby completely.

| Concern | Decision |
|---|---|
| Proxy | `supabase/functions/sportsrc/index.ts` — the only place `SPORTSRC_V2_KEY` is read. Whitelists `type` ∈ {`matches`,`detail`,`account`}, the statuses, the ten sports, `date`/`id` shapes; `scores` is blocked because it is premium (403) *and still bills the quota*. |
| Caching | In the proxy: 5 min listings / 10 min detail / 1 min account, plus in-flight coalescing so concurrent visitors make one upstream call. In the client: the same TTLs, so a tab left open costs 12 calls/hour, not one per visitor. |
| Client | `src/app/services/sportSrcStreams.ts` normalizes both APIs into one card shape. Each match remembers which API its `id` came from; detail calls follow it, because the two id spaces are **not** interchangeable (a V1 id sent to V2 404s, and vice versa). |
| Player | The provider's embed page in a plain `<iframe>`, **without a `sandbox` attribute** — their integration note says sandboxing breaks their scripts and anti-bot checks. `allow="autoplay; fullscreen; encrypted-media; picture-in-picture"`. |
| Safety | `embedUrl` and badge URLs are accepted only when they parse as `https:`; a `javascript:`/`data:` value from the provider is dropped rather than rendered. |
| Honesty | A failed request shows the error, not the empty state — "we could not ask" and "nothing is on" must never look the same. When V2 fails and V1 answers, the page says it is on the backup list and that scores/venues are missing. |
| Cost | No keys in the bundle. The proxy is deployed with `verify_jwt`, so callers send the public anon key; the browser's CORS preflight is answered 200 by the gateway *before* JWT verification, so a keyed request still works cross-origin. |

Quota discipline is the constraint that shapes the rest: 1,000 calls/day is roughly one every 90
seconds, so nothing is fetched until it is needed and nothing is fetched twice. The listing loads on
paint; a fixture's feeds load only when it is picked.

### The matchday filter

The Upcoming tab carries a day filter. What it can do is dictated entirely by the two APIs:

| | V2 (football) | V1 (everything else) |
|---|---|---|
| `date=` honoured | yes — the response is that day's fixtures | **no** — two distant dates returned byte-identical payloads |
| Reach | today plus three days; +4 and beyond return `total_matches: 0` | only what the curated list holds, usually a day or two |
| So the filter is | a request parameter | a client-side filter over the rows |

Two consequences shaped the UI:

- **The undated call is not enough for football.** It returns two days (84 matches); day three is
  only reachable with `date=`. So the day is part of the proxy call, and part of the cache key —
  one cached listing per (sport, status, day).
- **The chips come from the source, not from a guess.** V2 publishes four days, so it offers four.
  V1 cannot be asked about a day at all, so offering four would mean offering pages that are empty
  because the question was unanswerable, not because nothing is on. V1 offers the days its rows
  actually fall on, and the filter row hides entirely when that is a single day.

Days are the provider's **UTC** days, because that is what `date=` filters on — `date=2026-10-27`
returns exactly the fixtures between 00:00Z and 23:59Z. Bucketing client-side by the local day would
file a fixture under a different date than the filter that fetched it. Kick-off times are still shown
in the viewer's timezone, and the strip says so. A 24/7 channel has no kick-off, so it belongs to
every day rather than being hidden from all of them.

When football falls back to V1, the chosen day is applied client-side there too — the whole list
under a single day's chip would quietly show the wrong day's fixtures.

### League marks as page social images

Every page that is about exactly one league now declares that league's crest as its social image —
`og:image`, `twitter:image` and the `CollectionPage.image` in JSON-LD:

| page | mark |
|---|---|
| `/nfl-scores` · `/nba-scores` · `/mlb-scores` · `/nhl-scores` | the league shield |
| `/tennis-scores` (ATP) · `/golf-scores` (PGA) · `/mma-scores` (UFC) · `/f1-scores` (F1) | the tour/organisation mark |
| `/premier-league-live-scores` · `/premier-league-table` | the Premier League lion |

Three rules hold it together:

- **The marks come from `POPULAR_LEAGUES`**, the same registry the dashboard rail renders from, so a
  page's preview can never show a different crest from the one on the site. `leagueMarks.ts` derives
  the route map from it rather than repeating the URLs.
- **A shared route gets no mark.** `/football-live-scores` is the href of La Liga, Serie A and
  Bundesliga at once, so it keeps the site card. Captioning it with one of the three would be a
  claim the page cannot support. WNBA and college basketball keep the purpose-built 1200×630
  basketball card for the same reason — they span many competitions.
- **The card type follows the image's shape.** The crests are square; declared as
  `summary_large_image` they get centre-cropped to 1.91:1 and lose their edges, so league pages emit
  `twitter:card = summary` while the 1200×630 cards keep `summary_large_image`.

**What this does and does not do for search.** `og:image` is for link previews — WhatsApp, Facebook,
X, LinkedIn, Slack, Telegram. Google's *result listing* shows the site favicon, which is one image
for the whole site and cannot be set per page; the surface Google actually reads for page imagery is
structured data, which is why the same URL is written into `CollectionPage.image`.

The crests are hosted on the ESPN CDN, the same files the site already displays. Probed from the
database (the sandbox has no egress): `a.espncdn.com` answers an anonymous GET with
`content-type: image/png` and no `Referer` — 18,178 bytes for the NFL shield, 23,552 for the Premier
League lion, 6,395 for UFC — which is what a preview crawler asks for. The risk to watch is ESPN
changing its hotlink policy: if previews suddenly go blank, that is the first thing to check. Moving
the files into `public/league-logos/` would remove the dependency (the ATP mark is already served
from there), and needs a machine that can reach the CDN.

### Sport chips

The sport filter is a row of pills, each carrying a glyph and its name. The glyphs are emoji, keyed
by the provider's own category id (`american-football`, `motor-sports`) in
`src/app/data/sportCategoryIcons.ts`, and every one is `aria-hidden` so the button's accessible name
stays exactly its label — `getByRole('button', { name: 'Basketball' })` still finds it.

Emoji rather than an icon font because the catalogue is discovered at runtime (`?data=sports`): a
category added by the provider must still render a chip with a face rather than an empty square, so
the map is total with a fallback for anything unlisted. A contract test walks
`SPORTSRC_FALLBACK_CATEGORIES` and fails if a shipped sport has no hand-picked glyph — the fallback
covers the unknown, it is not a place to leave a known sport. The glyphs are single characters, no
ZWJ sequences or flags, which are the ones that break across platforms.

The header's sport tabs use the same vocabulary, by way of a **second** map keyed by the app's own
`Sport` union. That duplication is deliberate: the two vocabularies disagree on the one word that
matters. In the provider's catalogue `football` is association football (⚽) and
`american-football` is the NFL (🏈); in the app's `Sport` union those are exactly inverted —
`soccer` is ⚽ and `football` is the NFL. Sharing one key space would silently put a soccer ball on
the NFL tab, so a test pins the inversion from both directions. `all` has no glyph in either map:
"All Sports" keeps its grid icon, because it is navigation rather than a competition.

### Artwork and play cards

Neither API reliably supplies a match photo, so the visual cannot be `<img src={poster}>`:

| | match image | detail |
|---|---|---|
| V2 (football) | **none** — team badges and a league crest only | `venue.image` and `referee.photo` are `""` |
| V1 | a `poster` field, often `""` | Toulouse vs Troyes empty; Galatasaray vs Fenerbahçe populated, same response |

So `MatchArtwork` **composes** a plate from what every row does carry — both crests plus the
competition's mark as a watermark — and lets a real poster replace the backdrop when one exists
(falling back to the plate again if it fails to load). A naive `poster` binding would leave most
cards as broken-image rectangles.

Three placements, chosen by how many of each there are:

| Where | Component | Why |
|---|---|---|
| Live fixtures in the listing | `PlayCard` — artwork, status pill, play affordance, names beneath | a handful, high intent; this is the grid the stream sites lead with |
| Upcoming fixtures | compact row (unchanged) | dozens at a time; 42 image cards would halve what fits on screen |
| Selected broadcast, before playback | `MatchArtwork` hero with a **Watch now** button | the player slot, filled properly instead of grey text |
| Channels | `MatchArtwork` thumbnail | a poster or a television, never an invented crest pair |

Two details that came out of writing the tests: the league name and the score were each rendered
twice (group header + card, plate + footer), so the card takes `showLeague={false}` inside a grouped
list and keeps the score only on the plate — where it is also written into the card's accessible
name, since the plate itself is decorative. The round stays on the card because, unlike the league,
it varies within a group.

#### The tint

A flat plate made every football card look the same, so each side gets a hue: home on the left, away
on the right, blended through a seam. Three possible sources, in the order they are tried:

1. **The provider's colour.** V2 has `teams.home.color` — but it is `""` for every team probed on
   2026-10-26, and V1 has no colour field. It is read anyway, via a hex-only validator, so the day
   the field is populated the plate follows with no code change.
2. **Sampling the badge.** Rejected. The crests are cross-origin PNGs on `img.sportsrc.org`, so a
   canvas read taints unless that host sends CORS headers we do not control; and crest art is
   commonly white or transparent around a small mark, so "dominant colour" is often white — the
   grey plate this was meant to fix.
3. **A hue derived from the name.** FNV-1a over the normalised name modulo 360. Stable per team
   across renders, sessions and visitors; no network, no canvas, no layout shift; works for names
   with no badge at all.

The derived hue is decoration, not a claim: it says which half of the plate belongs to which side,
and the crest remains the real identity. Saturation carries the identity at 62%, lightness is held at
38% so legibility never depends on the hue — the worst case over all 360 hues, white text over the
tint plus its scrim, measures **9.94:1**, against the 4.5:1 AA needs. A grey provider colour is
refused rather than mapped to hue 0, which would paint every grey-clad team red.

Channels keep the neutral accent plate: a 24/7 feed has no two sides to tint.

### A page per broadcast

The listing used to hold the player: pick a card and its feeds appeared in the right-hand column.
That made a broadcast impossible to link to — the selection lived in React, so every URL opened the
same list. Cards are links now, and `/broadcasts/:source/:sport/:id` owns the player.

The URL shape is not cosmetic; it carries exactly the three things the detail call needs:

| segment | why it has to be in the URL |
|---|---|
| `source` | V1 and V2 ids are not interchangeable. A fixture listed while the proxy was down has a V1 id, and `loadBroadcastDetail` follows `source` to pick the endpoint. |
| `sport` | V1 needs `category` **and** `id`. `SportSrcMatch` has no separate category field — `sport` *is* the category — so a cold V1 link cannot fetch without it. |
| `id` | the provider's own id. |

Two findings made this cheap rather than fragile:

- `loadBroadcastDetail` only ever needed `{ id, source, sport }` — three scalars, all present in the
  path. The earlier worry that it needed a whole `SportSrcMatch` was wrong.
- **Both** detail endpoints return the entire fixture row next to the feeds — V1 under `data`, V2
  under `data.match_info` — so the page renders a real header from a single request. No listing
  fetch, no synthesised card. `BroadcastDetail.match` carries it, and `normalizeV2Row` is now shared
  by the listing and the detail, so the two shapes cannot drift apart.

What the page is careful about:

- **A 404 is not an outage.** The provider prunes a fixture from its catalogue once it ends, so an
  old link genuinely stops existing. That state explains itself and offers the listing; only a
  network or provider failure gets a retry.
- **Nothing is claimed before it is known.** Until the detail answers the button reads "Preparing…"
  and is disabled, and no feed count is shown.
- **No duplicated facts.** Competition, round and kick-off appear once, in the header. The right-hand
  "about this broadcast" card, which repeated them, was deleted before it shipped.
- **Browsing spends no detail calls.** The listing used to fetch feeds for whatever was selected; now
  it costs exactly one request.

Consequences elsewhere: cards are `<a>` elements (middle-click and "open in new tab" work),
`PlayCard` lost its `selected`/`onSelect` props, `FeedList` moved to `components/broadcasts/`, and
`useBroadcastDetail` takes a `{ id, source, sport }` pick and now reports the HTTP status so the page
can tell a pruned fixture from a dead connection.

Infrastructure needed no change: Vercel's catch-all rewrite serves `index.html` for any path, CI's
SPA-fallback step only asserts `index.html`, `robots.txt` and `sitemap.xml` ship, and the tab bar
matches by prefix so `/broadcasts/<…>` keeps the Broadcasts tab lit.

Deliberately not done: the page is client-rendered. `seo-prerenderer` emits a body only for
`/nba-scores`, so a broadcast page sets its title and description at runtime and gets no crawler
HTML — the same as `/previews/:league/:eventId`.

### The broadcast ticker

The global strip was fed by the football predictions and history endpoints on every route that had
one — including `/nba-scores` and `/nfl-scores`. Wrong sport, and nothing on it was watchable.

Basketball and NFL routes now get their own strip. It reads the same keyless catalogue as
`/broadcasts` (V1 is the intended source for every non-football sport; V2 serves football only), so
every tile is a match that actually has a feed, and each one links to its own broadcast page. Live
matches lead and upcoming ones follow, so the band is still useful when nothing is on.

Which sport a route reads is a path → provider category map (`BROADCAST_TICKER_SPORTS` in
`AppLayout.tsx`), not a ticker "mode": the categories are V1's names, so the NFL page asks for
`american-football` rather than the football feeds. Coverage is the provider's, and it varies by
sport — measured when each page was wired:

| page | category | what V1 carried |
|---|---|---|
| `/nba-scores`, `/wnba-scores`, `/college-basketball-scores` | `basketball` | a fixture slate |
| `/nfl-scores` | `american-football` | 41 rows: NFL Network plus every Week 9 NFL and college fixture |
| `/mlb-scores` | `baseball` | one scheduled game (Rays–Brewers) |
| `/tennis-scores` | `tennis` | one 24/7 channel (Tennis Channel) |

Thin coverage is real, not padded: a one-card catalogue renders still and centred rather than as a
single tile drifting through empty gradient for eighty seconds (`TICKER_SPARSE_LIMIT`, under four
cards, which is what a doubled marquee needs to fill a desktop band). Every tile in the table above
was opened against the provider and returned real `sources[].embedUrl` feeds.

The tiles are `PlayCard` itself rather than a lookalike — same composed artwork, same per-team tints,
same rule that a scheduled fixture shows `vs`. That is deliberate: the ticker cannot drift away from
the broadcasts page, because it uses the broadcasts page's component.

Two constraints the design has to live with:

- **V1 sends no score for any sport.** Its listing rows are exactly `id, title, category, date,
  teams, poster` — there is no score field to read. A live tile is therefore `vs` plus a live pill,
  never a guessed scoreline.
- **`upcoming` on V1 means `status !== finished`**, so it also returns what is live right now. Those
  rows are removed from the upcoming slots, or six live games would fill the whole strip.

Details that matter: the marquee's second pass uses `PlayCard decorative` — the same card with no
link, hidden from assistive tech — because a seamless loop must not add a second tab stop, or a
second name, for every match. Refresh is 60 s against the keyless endpoint, so it spends none of the
metered V2 allowance, and the two halves are fetched with `allSettled`, so one failing lookup still
shows the other. `prefers-reduced-motion` drops the animation and the duplicate pass, leaving a
swipeable rail.

Test status: **184 files / 1,817 tests** (was 183 / 1,804). New: 60 for the service (both
normalizers, the https-only guard, the V2→V1 fallback, per-source detail routing, the matchday
helpers, the TTLs, network-vs-provider classification, and the fixture row both detail payloads
carry), 11 for the URL contract (path building, the source whitelist, segment validation), 14 for the
match page (a cold link rendered from one request, V1's `category`, a pruned fixture versus a failed
request, invalid links, the player, feed switching), 20 for the artwork and play card (the card is a
link to the match page now), 21 for the tints (hashing, hue range and spread, hex parsing, grey
rejection, gradient shape) and 22 for the listing (league grouping, live score, the backup-list
notice, matchday chips, and links where the inline panel used to be), plus route smoke tests for
`/broadcasts` and `/broadcasts/:source/:sport/:id`, 10 for the basketball ticker (live first, tints on
the plate, no invented score, one link per match, per-half failure resilience) and 3 covering the
ticker's route routing and the decorative card pass. The proxy has its own 24 tests in
`supabase/functions/sportsrc/index.test.ts`, run with
`npx vitest run supabase/functions/sportsrc/index.test.ts`.

