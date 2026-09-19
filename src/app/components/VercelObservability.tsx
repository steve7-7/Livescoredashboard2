import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';

/**
 * Vercel Web Analytics + Speed Insights.
 *
 * Mounted once from the entry point (`src/main.tsx`), outside the app's
 * `ErrorBoundary`, so a render error in the app cannot take reporting down with
 * it — and so a failure in reporting cannot take the app down.
 *
 * Why it is production-only
 * -------------------------
 * Both packages report through Vercel's own intake routes (`/_vercel/insights/*`,
 * `/_vercel/speed-insights/*`), which only exist on a Vercel deployment. In any
 * other environment they swap to a debug build hosted on `va.vercel-scripts.com`
 * (see `getScriptSrc` in both packages), which means a local `npm run dev` or a
 * test run would pull third-party code for data that could never be collected.
 * `import.meta.env.PROD` is true for `vite build` — which is what Vercel runs for
 * both preview and production deployments — and false under `vite dev` and
 * Vitest, so local development and CI stay clean and unmonitored.
 *
 * Route tracking
 * --------------
 * Deliberately no `route` prop. Passing one sets `disableAutoTrack` on the
 * injected script and hands pageview tracking to the caller; leaving it off
 * lets Vercel's script track the initial view *and* client-side navigations
 * itself. This app is a single-page app with client-side routing, so calling
 * `track()` on navigation as well would double-count every pageview.
 *
 * Consent
 * -------
 * Both products are cookieless and use no persistent identifiers, so no consent
 * gate is wired up here. If the site ever adds non-essential third-party
 * cookies, the `beforeSend` prop on either component is the hook for gating
 * reports on consent.
 *
 * Deploy configuration this depends on
 * ------------------------------------
 * `vercel.json` carries a catch-all rewrite that sends unmatched paths to the
 * SPA shell. It excludes `/_vercel/`, and that exclusion is load-bearing: drop
 * it and the intake at `/_vercel/insights/script.js` gets rewritten to
 * `index.html`, returning HTTP 200 with `text/html`. Nothing errors — the
 * script simply never loads and no data is ever collected. The catch-all is
 * asserted in `src/utils/deployConfig.test.ts`, so a "simplification" of that
 * regex fails CI rather than production.
 */
export function VercelObservability() {
  if (!import.meta.env.PROD) return null;

  return (
    <>
      <Analytics />
      <SpeedInsights />
    </>
  );
}

export default VercelObservability;
