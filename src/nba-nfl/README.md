# `src/nba-nfl` — the two sport centres

These files arrived as a standalone page set. Five of them are mounted in the
app; the rest are reference material from the original design and are **not
routed**.

## Live — imported by the app

| File | Used by | Notes |
|---|---|---|
| `BasketballPage.jsx` | `src/app/pages/SportCenterPage.tsx` → `/basketball-center` | Edited: imports point at this folder, renders a `<div>` rather than a second `<main>`, and lays out the dashboard. |
| `NFLPage.jsx` | same → `/nfl-center` | Same edits, NFL data. |
| `Shared.jsx` | both pages | Rail, spotlight, day strip, score cards, player cards, plus the board pieces (panels, game cards, standings table, filter bar, leader rows) and `CenterBadge`. |
| `sportsData.js` | both pages | Demonstration rows. Every page that shows them says so. |
| `styles.css` | `SportCenterPage.tsx` | Scoped to `.sh-root`; every colour, face and radius resolves from `src/styles/theme.css`. No colour literals. |

The layout is the dashboard reference: league rail on the left, live spotlight
and matchday score strip in the centre, player cards on the right, full fixture
board underneath. The pages carry no header of their own — `AppLayout` supplies
it, and each page states its identity with a `CenterBadge` beside its `<h1>`.

## Reference only — not imported anywhere

| File | Why it is not used |
|---|---|
| `Layout.jsx` | The standalone shell: its own header, sport strip and footer. Mounting it would draw a **second** ScoreHub header under the real one. It also imports `../data/data`, which does not exist in this repo. |
| `Pages.jsx` | The standalone router's page components (`Center`, `Details`, `Sport`, `Standings`, …). Their routes are served by the app's own pages. |
| `MatchCard.jsx` | Used only by `Pages.jsx`. Styled by classes (`.match`, `.teams`, `.matchfoot`) that this folder's `styles.css` does not define — they belong to the design's other stylesheet. |

Do not import these three. They are kept as the design reference they are; if
what you want is a page from them, build it in `src/app/pages` against the
app's data and tokens instead.

## Uploaded functional hubs (second page set)

The later `BasketballPage-2.jsx` / `NFLPage-2.jsx` uploads are adapted as
`pages/BasketballPage.jsx` / `pages/NFLPage.jsx`. They run at `/basketball` and
`/nfl`, with `/upcoming`, `/top-scorers`, `/news`, `/player/:playerKey`,
`/team/:teamKey`, and `/match/:league/:eventId/:matchSlug` below each hub.
Legacy `/match/:matchId?competition=...` and `/match/:league/:eventId` links
still work. The existing
centre routes link to these hubs; the SEO landing pages remain unchanged.

- `components/` now mounts the uploaded Icons, Scoreboard, Standings,
  PlayerDetails, SubNav and UI primitives. Missing sidebar/mobile-section
  components were implemented locally.
- `hooks/useEspnFeed.js` owns the selected query, 45-second polling, refresh,
  cancellation, healthy-empty and error/stale states. A new query never shows
  the previous query's scores. Live boards do not silently fall back to samples.
- `services/espn.js` retains the supplied normalisers, URL builders and caching.
  Its fetch boundary now passes through `services/transport.js` to the app's
  validated `/api/espn` endpoint. No browser-facing localhost URL and no
  dev-only proxy dependency. The leaders transport uses ESPN's working site-v3
  endpoint; athlete profiles use the supplied common-v3 endpoint.
- `utils/dates.js` is the supplied date/time-zone implementation. The missing
  dashboard/entity helpers were added. Player/team board snapshots are kept
  within the browser session so profile links survive a reload; this is not
  an authoritative roster service.
- `data/` holds the later supplied data/configuration, separate from the
  original centre demonstrations. Demo profile and team-directory values are
  explicitly labelled; live values are not combined with sample standings.
- Imports use this app's `react-router`, not a second router installation.
  Pages render a div because AppLayout owns the single main landmark.
- No hero/portrait image files were attached. Missing portrait imports were
  replaced with null fallbacks (monograms), and the hero uses token-based CSS
  artwork. ESPN images are used when supplied and working.
- `hub.css` is scoped under `.sh-hub`, uses the host theme tokens, and supplies
  the uploaded components' missing classes. No global font import or private
  palette was added.

Tests cover the supplied normalisers/dates, page controls, feed retry and
query isolation, and proxy allowlisting. Network availability in the sandbox
is not proof of production-feed availability: a blocked upstream shows an
honest unavailable state and retry control.


## Latest supplied detail-page set

The supplied `TeamPage`, `TopScorersPage`, and `MatchPage` now replace the
initial minimal hub screens. `LeagueSidebar`, `PlayerDetails`, and the mobile
section tabs in `Shell` are mounted on both hubs. The shared application header
is still the only header: the standalone shell's TopBar/IconRail exports remain
unmounted, avoiding duplicate branding and placeholder action buttons.

- Teams resolve ESPN numeric IDs from published metadata or the league's team
  directory before requesting info, schedule, and roster. The proxy is not
  widened to accept arbitrary team path segments. Roster links register player
  identities so their profiles work immediately and after a session reload.
- Top-scorer tables use the supplied design. A successful remote response
  replaces the entire demo board rather than appending demonstration categories
  to real results. Offline/sample values are explicitly labelled, and images
  fall back to initials because the portrait asset files were not uploaded.
- The supplied match design shows scoreline, phase, venue, and play-by-play.
  A live response wins over any overlapping sample ID. Sample commentary is
  never paired with a live summary. Errors have retry controls.
- `useEspnFeed` implements the supplied 45-second interval and explicit demo
  fallback option, plus the existing cancellation/query-isolation safeguards.
  The production hub pages request `fallbackDemo: false`; the supplied hook's
  standalone demo option remains available and its tests are retained.
- The supplied scroll helper handles reduced motion and clears the app's sticky
  header when the phone section tabs jump to scores, standings, filters, players.
- `dashboard.js`, `commentaryData.js`, and `scorersData.js` are now used by the
  active hub/detail pages. Router imports, image fallbacks, token colours, and
  single-main wrappers are integration adaptations, not byte-identical copies.

## In-card SportSRC playback

`components/FeaturedVideo.jsx` is mounted inside both featured-card designs.
It is an absolutely positioned layer: the parent card's existing score markup,
size constraints, border, and radius remain in place. The iframe replaces the
visible interior only after a click; Back to scores unmounts the player.

The SportSRC service is dynamically imported on demand. A fixture is matched by
sport, exact normalized team pair, and kickoff within four hours, with exactly
one candidate required. ESPN event IDs are never passed as SportSRC IDs. Missing
kickoff, ambiguous match, unavailable listing, or empty/invalid feed results
show an honest message. Only HTTPS embed URLs are accepted. Feed selection,
fullscreen permissions, cancellation, retries, and third-party-ad disclosure
are provided. SportSRC's returned iframe pages are used as supplied; the code
does not pretend they are direct HLS/MP4 URLs or guarantee third-party uptime.

No changes were made to `/streams`, stream hooks/services, or the existing
broadcast pages, and no edge function was deployed for this integration.

### Live fixture artwork

Live featured cards also request the cached SportSRC listing for a matched
fixture poster. This metadata-only lookup refreshes every minute (the service
keeps its existing five-minute cache); it never fetches player details or starts
an iframe. Only an unambiguous timed team-pair match and an HTTPS poster are
accepted. Artwork is decorative, confined to the card, and removed immediately
when the fixture changes or is no longer live. Broken/missing posters leave the
existing background and team crests visible. The centre mapping now preserves
ESPN home/away logo URLs as well. A fixture poster is not a live video frame.

## Match-detail H2H layout

`pages/MatchPage.jsx` retains its existing ESPN summary request, error/retry,
scoreline, and commentary. Its new header and `MatchInsights` sections follow
the supplied glass reference using scoped `match-h2h.css` and theme tokens;
there is no global body background override or duplicate Tailwind setup.
`services/summaryH2H.js` maps boxscore rows and player leaders by ESPN team ID.
Numeric comparison bars reflect actual relative values; compound values keep
the provider's original text without a misleading bar. Predictor gauges appear
only for a validated two-team pair and are explicitly pre-game projections,
not live odds. Missing panels have honest unavailable copy. Sample football
statistics, ratings and placeholder player numbers were not imported.

Real centre cards now link to the existing league-aware match route with the
actual ESPN event ID. `?from=center` preserves the correct centre back link.
The centre featured card, fixture cards, and score-strip card dimensions and
borders are unchanged; navigation hit areas are positioned overlays.

## Match-only indexing and HTTPS URLs

Verified ESPN fixtures on `/basketball/match/:league/:eventId/:matchSlug` and
`/nfl/match/:league/:eventId/:matchSlug` own their title, description, robots, canonical,
Open Graph/Twitter tags, and WebPage/BreadcrumbList JSON-LD. Query parameters
(including `from=center`) are excluded from the canonical. Demo, failed,
missing, mismatched, and malformed fixtures are not indexable. Existing SEO
keys for centres, hubs, league pages and front pages were not changed.

`api/sport-match-page.ts` serves the existing built app shell with match-specific
metadata and an escaped match snapshot on direct production requests. It is
not user-agent dependent. Its HTML keeps the normal Vite assets so the same
React match page replaces the snapshot on load. It verifies the ESPN event ID
and both team identities, uses a fixed upstream host/league allowlist, returns
404 for absent fixtures, and retryable noindex 503 for outages. HEAD is
supported; aliases redirect to the league-qualified canonical and HTTP match
requests redirect to HTTPS. Vercel routing and the packaged `dist/index.html`
are configured in `vercel.json`; these production changes require deployment.
The development preview continues to use Vite and client-side metadata.

`/sport-match-sitemap.xml` is a separate dynamic sitemap of current available
ESPN scoreboard fixtures for these sports; it does not invent future IDs or
promise an archive of every past game. A new robots.txt Sitemap line discovers
it without changing the existing sitemap's entries. Index eligibility does not
guarantee Google crawling, indexing, or rankings. No external backlinks are
created by this code; the links here are internal breadcrumbs and return links.

## Centre functionality audit fixes

- Centre headlines reuse `useSportNews`, the ESPN news registry, and the shared
  article-reader cards. NFL maps to American football; unrelated sport stories
  are not substituted. Loading and demo fallback are labelled independently of
  the scores feed.
- `useCentreMatchdays` rolls the local-calendar rail forward at midnight and
  catches up on focus/visibility changes. It follows today by default, preserves
  a selected date within the window, and removes its timer/listeners on unmount.
- Selected-day partial scoreboard failures carry successful rows plus the
  unavailable league names. A partial empty answer is unavailable, not an honest
  empty schedule. Successful partial rows remain visible with a warning.
- Real competition geography survives centre mapping (including EuroLeague in
  Europe). Live continent controls reflect the regions in returned rows. The
  coverage directory describes configured scoreboard feeds, not unsupported
  worldwide leagues; this does not fabricate new provider coverage.
- The SportSRC edge proxy forwards its legacy V2 client contract to `/v3/` while
  preserving `SPORTSRC_V2_KEY`, response source labels, validation and caches.
  The keyless V1 fallback stays unchanged. This endpoint migration needs live
  auth/payload verification and edge-function redeployment before it is live.

These changes do not alter `/streams`, other pages' SEO, or the existing centre
card dimensions/borders. The match SEO test waits for its passive head effect
before asserting the same title/canonical/robots/breadcrumb requirements.


### Shared hub entry points

`/basketball` and `/basketball-center` now render `pages/Hub.jsx` with
`pages/BasketballPage.jsx`; `/nfl` and `/nfl-center` render the same hub with
`pages/NFLPage.jsx`. Centre URLs stay in place (no redirect), with Live selected
and navigation pointing to the existing base detail routes. The original
`SportCenterPage.tsx` and top-level JSX remain as unmounted legacy components;
their regression tests are retained, not evidence of the public route layout.
Hub live pages include the shared sport news section. Basketball's default day
follows local midnight/focus while explicit historical selections are preserved.
Partial hub scoreboard failures name failed leagues, retain successful games,
and never label an incomplete empty slate as a healthy live result. Continent
controls on live basketball are limited to configured hub leagues; this does not
add worldwide provider coverage. NFL keeps its week/season rail.


### Team-name slugs and verification
New hub/center links and the live match sitemap include ESPN-backed team names,
for example `/basketball/match/nba/401999/boston-celtics-vs-new-york-knicks`.
The event ID, not the names, remains the only summary lookup key. Repeat
fixtures keep distinct URLs through their event IDs. Accents/punctuation are
normalized; Unicode names are supported and path segments are URL-encoded.
Only basketball and NFL-family match routes are changed; football's separate
`/match/:id` route and stream endpoints are untouched.

Legacy ID-only links still resolve and publish the named canonical after ESPN
verification. Existing league-less aliases retain their competition-preserving
redirect. Incorrect/stale supplied slugs redirect to provider-derived names,
not names parsed out of the request. `from=center` navigation survives those
redirects but never enters canonicals or sitemap URLs. Direct HTML and client
navigation share the URL builder.

The server HTML endpoint and browser summary loader verify matching event and
competition IDs, two distinct team identities with home/away roles, nonblank
names, and league identity when supplied by ESPN. Invalid responses do not
become real match data. Outages return retryable noindex 503 responses, invalid
or mismatched events return noindex 404s, and later successful requests can
become indexable without any manual flag override. Sitemap candidates require
real scoreboard IDs and team identities; listing a fixture there does not
replace the page's independent summary verification.

Tests use provider-shaped fixtures, not live verification. Sandbox network
restrictions prevent an ESPN/production page audit here; deployment, live
provider responses and search-engine indexing must be checked separately.


### Complete match metadata and crest previews
Verified summary facts now drive one shared description in the visible match
page, server-rendered HTML, meta description and Open Graph/Twitter tags.
Descriptions use scheduled/live/final progress, kickoff in UTC, venue and a final
score only when supplied and applicable. They do not advertise predictions,
confirmed lineups or streams merely because a match exists.

The existing JSON-LD graph adds one linked `SportsEvent` only when the match
identity AND a timezone-qualified, valid kickoff are verified. It includes real
teams, optional safe ESPN crest URLs, sport and known location/address fields.
Scheduled/live/final events use `EventScheduled` with a separate textual
`eventProgress`; cancellation/postponement use the corresponding Schema.org
values. Unknown facts are omitted. ScoreHub is the WebPage publisher, never a
fabricated organizer. Missing kickoff omits the event entity, not otherwise
verified page content. JSON embedded in scripts is escaped against script
termination; no separate competing schema injector is introduced.

Open Graph and Twitter use `/basketball/match-image/:league/:eventId` or
`/nfl/match-image/:league/:eventId`. These serve real **1200×630 PNGs** through the
existing `api/sport-match-page.ts` function (`mode=image`), preserving the eight
API entrypoints/Hobby limit. The endpoint independently verifies the ESPN
summary and never accepts caller-supplied names or image URLs as facts. PNGs
show provider crests when available, team names, competition and match progress;
missing/broken crests fall back to team initials, not invented artwork.

The server-only renderer uses `satori` and `@resvg/resvg-js`, bundled local
Oswald WOFF and the existing theme CSS tokens. No browser renderer, external
font loader, new page font, or hardcoded brand palette is introduced. Logo
requests are limited to HTTPS ESPN team-logo raster paths, with credentials and
redirects blocked, a four-second timeout and a 512 KiB streamed size cap. No
arbitrary-URL image proxy is exposed. Successful previews have a five-minute CDN
cache; outages/invalid matches return no-store 503/404 and never produce a fake
match preview. HEAD verifies identity without rasterizing or downloading crests.

Deploy the updated server dependency lockfile, Vercel rewrite/config changes and
frontend together. `includeFiles` packages the app shell, theme and font; the
native resvg dependency must be installed for the production platform. Tests
exercise real PNG rendering, logo failures, identity checks and metadata parity,
not live ESPN or social crawler behavior. Search thumbnails, rich results and
third-party preview cache refreshes are not guaranteed.
