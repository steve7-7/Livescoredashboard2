// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import espn from './espn';

const reply = () => ({ status: vi.fn().mockReturnThis(), setHeader: vi.fn().mockReturnThis(), json: vi.fn() });
afterEach(() => vi.unstubAllGlobals());

describe('ESPN transport', () => {
  it.each([
    ['site', '/apis/v2/sports/soccer/eng.1/standings', 'site.api.espn.com'],
    ['site', '/apis/site/v2/sports/soccer/eng.1/teams', 'site.api.espn.com'],
    ['site', '/apis/site/v2/sports/soccer/eng.1/news', 'site.api.espn.com'],
    ['core', '/v2/sports/soccer/leagues/eng.1', 'sports.core.api.espn.com'],
    ['content', '/v1/video/clips/1', 'content.core.api.espn.com'],
    ['web', '/apis/site/v2/sports/soccer/all/teams/359/schedule', 'site.web.api.espn.com'],
  ])('proxies %s %s and preserves JSON', async (source, path, host) => {
    const payload = { items: [{ id: '1' }] };
    const mock = vi.fn().mockResolvedValue({ ok: true, json: async () => payload });
    vi.stubGlobal('fetch', mock);
    const res = reply();
    await espn({ method: 'GET', url: `/?source=${source}&path=${path}&limit=10` }, res);
    expect(String(mock.mock.calls[0][0])).toBe(`https://${host}${path}?limit=10`);
    expect(mock.mock.calls[0][1].redirect).toBe('error');
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(payload);
  });

  it.each([
    'source=unknown&path=/v2/sports/soccer',
    'source=constructor&path=/v2/sports/soccer',
    'source=site&path=//example.com/apis/v2/sports/soccer',
    'source=site&path=/apis/v2/sports/../secret',
    'source=core&path=/v2/sports/%252e%252e/secret',
    'source=site&path=/private',
  ])('rejects unsafe resources: %s', async (query) => {
    const mock = vi.fn();
    vi.stubGlobal('fetch', mock);
    const res = reply();
    await espn({ method: 'GET', url: `/?${query}` }, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(mock).not.toHaveBeenCalled();
  });

  it('rejects writes', async () => {
    const res = reply();
    await espn({ method: 'POST' }, res);
    expect(res.status).toHaveBeenCalledWith(405);
  });

  it('preserves upstream failures without caching them', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 429 }));
    const res = reply();
    await espn({ method: 'GET', url: '/?source=site&path=/apis/v2/sports/soccer/eng.1/standings' }, res);
    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
  });
});
