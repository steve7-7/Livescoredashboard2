import { afterEach, describe, expect, it, vi } from 'vitest';
import scoreboard from '../../../api/matches/scoreboard';

function response() {
  return {
    status: vi.fn().mockReturnThis(),
    setHeader: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
}
afterEach(() => vi.unstubAllGlobals());

describe('scoreboard proxy', () => {
  it('forwards the league and date to the fixed ESPN host', async () => {
    const payload = { events: [{ id: '123' }], leagues: [{ name: 'NBA' }] };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(payload)));
    vi.stubGlobal('fetch', fetchMock);
    const res = response();
    await scoreboard({ method: 'GET', query: { league: 'basketball/nba', dates: '20261013' } }, res);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261013',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(payload);
  });

  it('preserves the previews hub event limit', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"events":[]}'));
    vi.stubGlobal('fetch', fetchMock);
    await scoreboard({ method: 'GET', query: { league: 'soccer/eng.1', limit: '100' } }, response());
    expect(fetchMock).toHaveBeenCalledWith(
      'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard?limit=100',
      expect.any(Object),
    );
  });

  it.each([
    { league: '../soccer/eng.1' },
    { league: 'soccer/eng.1?url=https://example.com' },
    { league: 'soccer/eng.1', dates: '20261013&other=1' },
    { league: ['soccer/eng.1', 'basketball/nba'] },
    { league: 'soccer/eng.1', limit: '100&url=bad' },
    { league: 'soccer/eng.1', limit: '0' },
    {},
  ])('rejects unsafe or malformed queries without fetching: %j', async (query) => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const res = response();
    await scoreboard({ method: 'GET', query }, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([400, 404])('returns an empty board for unsupported ESPN leagues (%s)', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status })));
    const res = response();
    await scoreboard({ method: 'GET', query: { league: 'soccer/fifa.worldq.ofc' } }, res);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ events: [] });
  });

  it('keeps upstream outages distinct from empty scoreboards', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const res = response();
    await scoreboard({ method: 'GET', query: { league: 'soccer/eng.1' } }, res);
    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
  });

  it('rejects non-GET methods', async () => {
    const res = response();
    await scoreboard({ method: 'POST' }, res);
    expect(res.status).toHaveBeenCalledWith(405);
    expect(res.setHeader).toHaveBeenCalledWith('Allow', 'GET');
  });
});
