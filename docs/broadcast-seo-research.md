# Broadcast SEO research and implementation

## Evidence and limits

This is a qualitative public search-result review, not a paid keyword-volume or competitor traffic report. No Search Console, analytics, Google Ads Keyword Planner, Ahrefs or Semrush dataset was supplied. Therefore **no search volume, traffic, impressions, difficulty, competitor ranking position or growth figure is claimed**. Search results can be personalized, stale or inconsistent; their dates, fixtures, prices and broadcaster-rights claims were not copied into ScoreHub.

Public examples inspected:

| Site/page | Observed title/search intent | Application |
| --- | --- | --- |
| Live Soccer TV — https://www.livesoccertv.com/schedules/ | Football games today; live streaming and TV schedule | Date + sport + broadcast intent, not vague “feeds” alone |
| Where's The Match — https://www.wheresthematch.com/en-us/sports-on-tv-today/ | Sports on TV today; live games tonight | Live/upcoming planning language; do not claim a verified TV-channel guide |
| 365Scores — https://www.365scores.com/where-to-watch | Where to watch; live sports on TV today | Help users find the next action and offer separate score coverage |
| FotMob — https://www.fotmob.com/tv-guide/us | Football TV schedules, country-specific channels | Region/rights queries need an actual verified rights dataset; excluded from our title promises |
| TVLander — https://tvlander.com/ | Live sports on TV and streaming today, sport/league groups | Multi-sport navigation and match-level intent |
| OddAlerts — https://www.oddalerts.com/tv-guide | Football on TV today and streaming | Today/upcoming filtering and useful fixture content |
| Kenya Times — https://thekenyatimes.com/football/premier-league-2026-27-broadcast-guide-supersport-sky-sports-espn-and-global-options/ | Where to watch EPL in Kenya | Local discovery opportunity, but not evidence our provider has Kenyan rights; no subscription prices or rights claims copied |

These pages demonstrate wording/content patterns, **not proof that a keyword produces many users**. The reviewed sample is not “most sites” or a market-wide ranking study.

Google explicitly does not use the meta-keywords tag for indexing/ranking: https://developers.google.com/search/docs/crawling-indexing/special-tags and https://developers.google.com/search/blog/2009/09/google-does-not-use-keywords-meta-tag. Existing keyword metadata stays aligned for consistency, but the implementation prioritizes titles, descriptions, real readable content, links and prerender parity rather than keyword stuffing.

## Candidate priorities (fit-based, not volume-ranked)

| Priority | Candidate query cluster | Backing / restriction |
| --- | --- | --- |
| Primary | live sports broadcasts today; upcoming sports broadcasts | Existing live/upcoming filters, matchdays and multi-sport listings; honest empty states |
| Secondary | football broadcasts today; basketball broadcasts; American football broadcasts; tennis live broadcasts | Existing sport selector and provider availability; not complete-league coverage guarantees |
| Long-tail | match broadcast feeds; match stream language; match feed quality | Match pages show only provider-returned feeds/languages/quality |
| Match-level | `[home] vs [away] live stream` | Existing dynamic match titles only when actual returned match metadata exists; no invented fixtures/keyword-doorway pages |
| Deferred | where to watch Premier League in Kenya; sports on TV/channel in a specific country | Requires independently verified regional broadcast rights and channels; our embeds are not such a guide |
| Excluded claims | guaranteed free HD streams; all matches; official broadcaster | Not established by the provider data; no such promises added |

`/broadcasts` owns broadcast discovery/live-upcoming intent. `/streams` remains a separate live-stream surface and score hubs remain score-led, reducing unnecessary search-intent overlap. No new thin sport/query landing pages, scraped competitor fixtures, tracking pixels, paid requests or subscriptions were added.

## Implemented

- Shared title, description, H1, introduction and keyword metadata in `src/utils/broadcastSeo.ts`, consumed by runtime metadata, prerender definitions and the visible page.
- Title: **Live Sports Broadcasts Today & Upcoming Games | ScoreHub**.
- Two readable guide sections explain today's listings, upcoming games, languages, playback and regional/provider limitations, using the same section content in prerendered HTML and React.
- Visible links to football/NBA/NFL/tennis scores, with honest score-vs-broadcast descriptions in prerender navigation.
- Seven visible FAQs match the shared FAQ data used for structured data. No promise of Google FAQ rich results is made.
- Canonical URL, sitemap membership, page rewrite and indexability remain protected. Existing broadcast loading, V1/V3 routing, player behavior and card sizing are unchanged by this SEO step.

## Measurement after deployment

In Search Console, filter performance to the exact `/broadcasts` page, then review queries and countries. Compare equal 28-day windows for impressions, clicks, CTR and average position; distinguish brand from non-brand and mobile from desktop. Look for the candidate clusters above and inspect indexed HTML/canonical in URL Inspection. Use real low-CTR/high-impression queries to refine copy, not assumed volumes. Verify deployment/indexing separately; a successful local build is not proof of a search-engine crawl or ranking improvement. Do not add analytics or connect accounts without authorization.

## Validation outcome

- Full suite: **2,974 tests across 281 files passed** after final copy changes.
- Typecheck, build/function/chunk budgets, environment contract, all four existing SEO gates, bundle secret scan, design-token guard and diff checks passed.
- Generated `dist/broadcasts/index.html` was independently parsed: title, H1, canonical and Open Graph title verified; guide sections and all four score links present; one FAQPage with seven questions whose question/answer text is also in the rendered HTML.
- The first build exceeded the existing entry-size limit. No budget was increased: eager title/description/keyword metadata was separated into `broadcastMeta.ts`, guide copy stayed lazy, and FAQ copy was made concise. Final build passed the unchanged 512,000-byte entry budget (511,936 bytes); this leaves very little raw-size headroom and future entry changes should recheck it. Gzip entry remains 142.5 kB against the separate 260 kB limit.
- No V3/edge deployment or changes to protected streams pages. No commit, push or production app deployment; production crawling, search rankings and traffic impact remain unverified.
