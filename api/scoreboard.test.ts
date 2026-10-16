// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import scoreboard from './scoreboard';

function reply() {
  return {
    status: vi.fn().mockReturnThis(),
    setHeader: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('same-origin scoreboard transport', () => {
  it('forwards the selected league and day and preserves the provider payload', async () => {
    const payload = { events: [{ id: '123' }], leagues: [{ name: 'NBA' }] };
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => payload });
    vi.stubGlobal('fetch', fetchMock);
    const res = reply();
    await scoreboard({ method: 'GET', url: '/api/scoreboard?league=basketball/nba&dates=20261016' }, res);
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261016');
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(payload);
  });

  it.each(['https://example.com', 'soccer/../teams', 'soccer/eng.1/summary'])('rejects unsafe league %s', async (league) => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const res = reply();
    await scoreboard({ method: 'GET', url: `/?league=${encodeURIComponent(league)}` }, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects unsupported methods and malformed dates', async () => {
    const res = reply();
    await scoreboard({ method: 'POST', url: '/' }, res);
    expect(res.status).toHaveBeenCalledWith(405);
    await scoreboard({ method: 'GET', url: '/?league=soccer/eng.1&dates=invalid' }, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('returns JSON without caching a provider failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network failure')));
    const res = reply();
    await scoreboard({ method: 'GET', url: '/?league=soccer/eng.1' }, res);
    expect(res.status).toHaveBeenCalledWith(502);
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
  });
});
