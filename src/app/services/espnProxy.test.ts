import { describe, expect, it } from 'vitest';
import { ESPN_API_PATH, espnApiUrl } from './espnProxy';

describe('espnApiUrl', () => {
  it('builds a same-origin proxy URL with literal slashes', () => {
    expect(espnApiUrl('site/v2/sports/basketball/nba/news', { limit: 20 })).toBe(
      `${ESPN_API_PATH}?path=site/v2/sports/basketball/nba/news&limit=20`,
    );
  });

  it('keeps the default site host implicit', () => {
    expect(espnApiUrl('site/v2/sports/soccer/eng.1/summary', { event: 401810001 })).not.toContain('host=');
  });

  it('selects the web mirror and the core origin explicitly', () => {
    expect(espnApiUrl('site/v2/sports/soccer/eng.1/news', {}, 'web')).toContain('host=web');
    // The core branch was dropped until the ESPN odds work — every core read
    // (league meta, top scorers, betting) 400d against the site allowlist.
    expect(espnApiUrl('v2/sports/soccer/leagues/eng.1', { lang: 'en' }, 'core')).toBe(
      `${ESPN_API_PATH}?path=v2/sports/soccer/leagues/eng.1&host=core&lang=en`,
    );
  });

  it('skips empty params and encodes hostile values', () => {
    const url = espnApiUrl('site/v2/sports/soccer/eng.1/news', {
      limit: undefined,
      lang: null,
      region: '',
      contentorigin: 'espn&url=https://evil.example.com',
    });
    // Slashes stay literal by design (see the builder comment); everything that
    // could break out of the value (`&`, `=`, `:`) is percent-encoded.
    expect(url).toBe(
      `${ESPN_API_PATH}?path=site/v2/sports/soccer/eng.1/news&contentorigin=espn%26url%3Dhttps%3A//evil.example.com`,
    );
  });
});
