# Netlify migration (parallel to Vercel)

This branch adds a hosting target, not a live migration. Vercel remains supported and `vercel.json` is unchanged. Supabase database, auth, edge functions, SportSRC V3 credentials and payment/referral processing remain where they are. No migrations or provider imports are needed or authorized by these files.

## What ships

- `netlify.toml`: Node 22 build, `npm run build:check`, publish `dist`, esbuild Node functions, immutable hashed assets, explicit API/SEO rewrites before the non-forced SPA fallback. Existing prerendered files are retained. Unknown `/api/*` routes return JSON 404 rather than the app shell. Unknown `/_vercel/*` and `/.well-known/*` paths do not become the app shell; existing well-known files may still be served.
- Eight small wrappers invoke the **same** existing API handlers. The adapter translates methods, headers, duplicate query parameters, JSON/base64 request bodies, status codes, redirects, JSON/HTML/XML and binary PNG responses. Existing provider validation, method guards and cache/error headers are retained. The odds endpoint's existing POST support is not removed.
- Match pages bundle `dist/index.html`, the theme stylesheet, Oswald font and the native Resvg dependency. Do not remove these just because frontend assets also exist on the CDN: the function reads them from disk.
- `npm run check:netlify` runs Netlify's function bundler after a production build. Generated bundles/state stay under ignored `.netlify/`.

## Set up a temporary site first

1. In Netlify, import `steve7-7/Livescoredashboard2` from GitHub. To test this PR, select `arena/384e3635-livescoredashboard2`; after merge, select the reviewed production branch in the dashboard. No new Git branch is required. Do not change production DNS yet.
2. Let the repository configuration set the build command, publish directory and functions directory. Keep the repository root as the base directory. Use Node 22 and a compatible Node function runtime. Do not disable dependency optional packages: PNG rendering needs the Linux Resvg binary.
3. Add environment variables through Netlify's secure dashboard, never chat, source files or logs. Copy **names and intended scopes** from `.env.example` and the existing deployment; do not blindly copy all secrets.
   - Build-visible public variables: `VITE_SITE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_PAYSTACK_PUBLIC_KEY`, any enabled `VITE_ENABLE_*` flags and optional `VITE_SOCIAL_*` URLs. Preserve existing flag values; do not enable paid upstreams as part of hosting migration.
   - `VITE_SITE_URL` is the canonical production origin. Keep the current custom domain if it will be retained, rather than changing canonical URLs to the temporary Netlify address. Also make this variable available to functions, which use it for canonical redirects.
   - Only if the existing optional ESPN server cache is enabled: runtime-only `ESPN_MATCH_CACHE_ENABLED`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`. Never use a `VITE_` prefix on server secrets. Do not rerun its migration. If no authorized server key is configured, leave the optional cache disabled.
   - RapidAPI/SportSRC secrets and Paystack webhook secrets remain in Supabase edge-function settings. Do not move service-role, webhook or provider secrets into browser build variables. Never enable the local test-signature bypass.
4. Deploy to the assigned Netlify address. Keep this staging address unadvertised/protected and verify that preview responses are not indexable before allowing public crawling. Netlify account/plan limits and eligibility have not been checked; a migration is not a promise of unlimited free hosting.
5. In Supabase Auth, explicitly allow the exact temporary site's callback URL(s) if login tests need them. Keep the production Site URL unchanged until cutover and avoid broad wildcard permissions. Check enabled OAuth-provider redirect settings as applicable. Existing Supabase edge-function endpoints and database need no move.

## Acceptance checklist before switching traffic

Run locally: `npm ci`, `npm test`, `npm run typecheck`, `npm run build:check`, `npm run check:netlify`, `npm run check:env`, all four SEO scripts, `node scripts/check-bundle-budget.mjs`, `node scripts/check-design-tokens.mjs` and `git diff --check`.

On the actual Netlify address, verify:

- Home and `/broadcasts` load and retain their prerendered title, H1, canonical and FAQ metadata in **view source**. Refresh a nested broadcast detail route and a team route; client navigation must not be the only working path.
- All eight API paths work: `/api/espn`, `/api/highlights/latest`, `/api/leaders`, `/api/matches/basketball`, `/api/matches/odds`, `/api/matches/scoreboard`, `/api/matches/trending`, `/api/sport-match-page`. Use valid existing app queries; unknown paths must be JSON 404, invalid inputs 400 and unsupported methods 405. Confirm query strings survive rewrites. Do not trigger paid imports or automatic jackpot calls for testing.
- Check a real verified NBA/NFL match's canonical and legacy routes, including slug redirects and `?from=center`; validate HTML, HEAD, `X-Robots-Tag`, cache headers and failure states. Check `/sport-match-sitemap.xml` and both sports' `/match-image/<league>/<eventId>` PNGs. Local bundling alone cannot prove live host rewrites or upstream availability.
- Check login/logout/reset links, public stored jackpot tabs and existing account restrictions. Test payment navigation only with approved test arrangements, never an unapproved real charge. Confirm Paystack's actual callback configuration if the public origin changes; Supabase webhook destinations should remain unchanged.
- Check `/sitemap.xml`, `/robots.txt`, assets' immutable caching and mobile/desktop rendering. Verify third-party iframe playback in a real browser; hosting migration cannot guarantee browser autoplay or provider access.

## Cutover and rollback

Only after acceptance, add the approved custom domain to Netlify and configure the exact DNS records Netlify provides. Do not remove Vercel first. Confirm TLS, redirects and canonical URLs before requesting indexing. If the public origin changes, review auth, payment-return and CORS allowlists individually; preserve existing restrictive checks rather than allowing every host. Retaining the public domain avoids an unnecessary SEO URL migration.

Rollback: restore the previous DNS target and production Git integration as appropriate. Retain the Vercel project, its environment variables and its configuration until the new host is proven. These commits do not switch DNS, deploy edge functions, change Supabase auth settings, merge the PR or deploy a Netlify site.

## Local validation for this change

2,994 tests / 282 files passed, including 17 Netlify adapter/configuration regressions. Typecheck, production build, environment/SEO checks, bundle/secret scan, design-token and whitespace checks passed. Netlify's official bundler packaged all nine functions; the extracted match-function bundle returned the expected offline HTML 503 and loaded the native Resvg PNG renderer. Shell, theme and font assets were present in the archive. The bundler reports the shared `siteUrl.ts` optional `import.meta.env` fallback in CJS; runtime match canonical handling reads `process.env.VITE_SITE_URL` and the packaged smoke test passed. No host deployment, live DNS/TLS, real upstream success or browser playback is claimed by these results.
