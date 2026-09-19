import { describe, expect, it } from 'vitest';
import vercelConfig from '../../vercel.json';

/**
 * Deploy-routing invariants for `vercel.json`.
 *
 * This file is data, not code, so nothing else in the suite would notice it
 * changing — and the failure mode is invisible until production.
 *
 * The catch-all rewrite sends unmatched paths to the SPA shell so client-side
 * routes deep-link correctly. It must NOT swallow the platform paths that
 * Vercel serves itself: `/api/*`, and `/_vercel/*` — the latter carries the
 * Web Analytics and Speed Insights intake (`/_vercel/insights/script.js`,
 * `/_vercel/speed-insights/script.js`).
 *
 * If `/_vercel/` is not excluded, those requests are rewritten to `index.html`
 * and return **HTTP 200 with `text/html`**. The analytics script therefore never
 * loads and no data is ever collected — with nothing failing, logging, or
 * looking broken anywhere. Recorded here because JSON cannot hold a comment.
 */

type Rewrite = { source: string; destination: string };

const rewrites = vercelConfig.rewrites as Rewrite[];

function catchAll(): Rewrite {
  const matches = rewrites.filter((r) => r.destination === '/index.html' && r.source.includes('?!'));
  expect(matches, 'expected exactly one catch-all SPA rewrite').toHaveLength(1);
  return matches[0];
}

/** Mirror Vercel's evaluation: the `source` pattern is anchored at the path start. */
function rewritesToShell(source: string, urlPath: string): boolean {
  return new RegExp(`^${source}$`).test(urlPath);
}

describe('vercel.json catch-all rewrite', () => {
  it('is valid JSON with only source/destination on every rewrite', () => {
    // Vercel rejects the whole deploy on an unsupported key (`handle`, say), so
    // this is worth catching before a push rather than after.
    for (const rewrite of rewrites) {
      expect(Object.keys(rewrite).sort(), rewrite.source).toEqual(['destination', 'source']);
    }
  });

  it('still sends app routes to the SPA shell', () => {
    const { source } = catchAll();

    for (const route of ['/', '/matches', '/premier-league-table', '/sports-news', '/apiary']) {
      expect(rewritesToShell(source, route), route).toBe(true);
    }
  });

  it('does not swallow the analytics and speed-insights intake', () => {
    // The regression this file exists for. Without the `_vercel/` exclusion the
    // beacon returns HTML with a 200 and reporting silently collects nothing.
    const { source } = catchAll();

    for (const intake of [
      '/_vercel/insights/script.js',
      '/_vercel/speed-insights/script.js',
      '/_vercel/insights/view',
    ]) {
      expect(rewritesToShell(source, intake), intake).toBe(false);
    }
  });

  it('does not swallow api routes', () => {
    const { source } = catchAll();
    expect(rewritesToShell(source, '/api/something')).toBe(false);
  });

  it('keeps the asset cache headers in place', () => {
    // Hashed build output is immutable; losing this would silently downgrade
    // caching for every returning visitor.
    const assetHeader = (vercelConfig.headers as { source: string; headers: { key: string; value: string }[] }[])
      .find((header) => header.source === '/assets/(.*)');

    expect(assetHeader, 'missing /assets/(.*) header rule').toBeTruthy();
    expect(assetHeader!.headers[0].value).toContain('immutable');
  });
});
