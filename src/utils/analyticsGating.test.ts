/**
 * Analytics host gating.
 *
 * The GA4 property must never be polluted by author or preview traffic: the
 * snippet in `index.html` decides once, at load, whether this host reports, and
 * `trackPageView` reads that decision on every SPA navigation. Losing either
 * half is invisible — the site keeps working and the numbers are simply wrong —
 * so both halves are pinned here: the production GA id and the host gate in the
 * shipped HTML, and the no-op behaviour of the helper.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../../index.html?raw';
import { trackPageView } from './analytics';

/** The gtag snippet has to name the real property, once. */
const GA_ID = 'G-1RVRLNN55N';

afterEach(() => {
  delete (window as { gtag?: unknown }).gtag;
  delete (window as { __gaDisabled?: unknown }).__gaDisabled;
  delete (window as { __gtagConfigured?: unknown }).__gtagConfigured;
  vi.restoreAllMocks();
});

describe('Google Analytics host gate (index.html)', () => {
  it('ships exactly one gtag loader for the production property', () => {
    const loaders = indexHtml.match(/googletagmanager\.com\/gtag\/js\?id=/g) ?? [];
    expect(loaders).toHaveLength(1);
    expect(indexHtml).toContain(`googletagmanager.com/gtag/js?id=${GA_ID}`);
    expect(indexHtml).toContain(`gtag('config', '${GA_ID}'`);
  });

  it('keeps local hosts and preview deployments out of the property', () => {
    expect(indexHtml).toContain("host === 'localhost'");
    expect(indexHtml).toContain("host === '127.0.0.1'");
    for (const previewHost of ['.web.app', '.vercel.app', '.netlify.app', '.e2b.app', '.e2b.dev']) {
      expect(indexHtml).toContain(`host.endsWith('${previewHost}')`);
    }
    // Preview traffic must not send the automatic page_view either.
    expect(indexHtml).toContain('send_page_view: sendPageView');
  });

  it('anonymises IPs and marks the gate for the SPA helper to read', () => {
    expect(indexHtml).toContain('anonymize_ip: true');
    expect(indexHtml).toContain('window.__gtagConfigured = true');
    expect(indexHtml).toContain('window.__gaDisabled = !sendPageView');
  });
});

describe('trackPageView', () => {
  it('stays silent while analytics is disabled for this host', () => {
    const gtag = vi.fn();
    (window as { gtag?: unknown }).gtag = gtag;
    (window as { __gaDisabled?: unknown }).__gaDisabled = true;

    trackPageView('/nba-scores');

    expect(gtag).not.toHaveBeenCalled();
  });

  it('reports an SPA navigation with the path, title and origin on real hosts', () => {
    const gtag = vi.fn();
    (window as { gtag?: unknown }).gtag = gtag;
    (window as { __gaDisabled?: unknown }).__gaDisabled = false;
    document.title = 'NBA Scores, Fixtures & Results | ScoreHub';

    trackPageView('/nba-scores');

    expect(gtag).toHaveBeenCalledWith('event', 'page_view', {
      page_path: '/nba-scores',
      page_title: 'NBA Scores, Fixtures & Results | ScoreHub',
      page_location: `${window.location.origin}/nba-scores`,
    });
  });

  it('is a no-op when the gtag library never loaded (blocked by an ad blocker)', () => {
    (window as { __gaDisabled?: unknown }).__gaDisabled = false;
    expect(() => trackPageView('/nba-scores')).not.toThrow();
  });
});
