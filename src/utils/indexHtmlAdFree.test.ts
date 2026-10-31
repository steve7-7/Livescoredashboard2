/**
 * The shipped HTML template must stay free of ad-network scripts.
 *
 * `index.html` is not just the dev entry: `vite.config.ts` copies this head
 * verbatim into every prerendered page in `dist/`, so anything pasted here is
 * served on all ~40 routes. It had accumulated nine Adsterra artifacts — two
 * popunder loaders (`//dcbbwymp1bhlf.cloudfront.net/?wbbcd=…`), a social-bar
 * script loaded twice, an `atOptions` iframe banner, and the container divs
 * they inject into — all of which ran on preview deployments too.
 *
 * Domain names are the weak part of that fingerprint: ad networks rotate them
 * (the Adsterra account here was on `interventioncopiedloitering.com`, a name
 * that did not exist on any blocklist). So the durable rule is an **allowlist
 * of third-party origins referenced anywhere in the template** — attributes
 * and inline-JS literals alike, because the Impact loader arrives the second
 * way. A new origin means updating the list on purpose, which is the review
 * this file exists to force.
 */
import { describe, expect, it } from 'vitest';

import indexHtml from '../../index.html?raw';

/**
 * Every off-site origin the template may reference.
 *
 * Deliberately explicit: adding an ad network, a tracker or a new CDN is a
 * decision, and this list is where it gets recorded.
 */
const ALLOWED_ORIGINS = [
  // The app's own image host (preconnect + preload of the share card).
  'd64gsuwffb70l.cloudfront.net',
  // ESPN's crest CDN — preconnected because every scoreboard row loads a badge
  // from it (see the comment in index.html).
  'a.espncdn.com',
  // Canonical / Open Graph / Twitter URLs — this site.
  'scorehub.hyper.co.ke',
  // GA4 — gated per-host by the inline snippet, see analyticsGating.test.ts.
  'www.googletagmanager.com',
  // Impact affiliate click tracking, installed by the affiliate programme.
  'utt.impactcdn.com',
];

/** Every origin referenced in the file, absolute or protocol-relative. */
function originsIn(html: string): string[] {
  const found = new Set<string>();
  for (const match of html.matchAll(/(?:https?:)?\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) {
    found.add(match[1].toLowerCase());
  }
  return [...found].sort();
}

/** URLs loaded as `<script src>` — the ones that execute on every page. */
function scriptSrcOrigins(html: string): string[] {
  const found = new Set<string>();
  for (const match of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) {
    const src = match[1].trim().replace(/^(?:https?:)?\/\//i, '');
    if (src.startsWith('//')) continue; // relative to origin
    const host = src.split(/[/?#]/)[0].toLowerCase();
    if (host.includes('.')) found.add(host);
  }
  return [...found].sort();
}

describe('index.html carries no ad-network scripts', () => {
  it('references no origin outside the allowlist', () => {
    const offenders = originsIn(indexHtml).filter((origin) => !ALLOWED_ORIGINS.includes(origin));
    expect(offenders, 'new third-party origin in the template — record it here first').toEqual([]);
  });

  it('pins the allowlist so a stale entry cannot hide an addition', () => {
    // Both directions matter: an unused allowlisted origin means the list has
    // drifted ahead of the file, and a missing one is the failure above.
    expect(originsIn(indexHtml)).toEqual([...ALLOWED_ORIGINS].sort());
  });

  it('loads exactly one external script tag: the GA4 loader', () => {
    expect(scriptSrcOrigins(indexHtml)).toEqual(['www.googletagmanager.com']);
  });

  it('keeps the Adsterra fingerprints out specifically', () => {
    // The exact payload that was removed, in case a check-in restores one of
    // its halves: `atOptions` is Adsterra's banner convention, `wbbcd` their
    // popunder parameter, `/invoke.js` the endpoint that renders the unit.
    expect(indexHtml).not.toMatch(/atOptions/);
    expect(indexHtml).not.toMatch(/\bwbbcd\b/);
    expect(indexHtml).not.toMatch(/\/invoke\.js/);
    expect(indexHtml).not.toMatch(/interventioncopiedloitering/);
    // The container divs those units render into (`container-<32 hex>`).
    expect(indexHtml).not.toMatch(/id=["']container-[0-9a-f]{16,}/i);
  });

  it('leaves the app entry and mount point intact', () => {
    expect(indexHtml).toContain('<div id="root"></div>');
    expect(indexHtml).toContain('src="/src/main.tsx"');
    // The banner unit used to inject a 728x90 div above `#root`.
    expect(indexHtml.indexOf('<div id="root">')).toBeLessThan(indexHtml.indexOf('src="/src/main.tsx"'));
  });
});
