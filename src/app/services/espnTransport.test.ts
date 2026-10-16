import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchEspn } from './espnTransport';

afterEach(() => vi.unstubAllGlobals());
describe('browser ESPN transport', () => {
  it('keeps provider paths, query parameters and cancellation on the same origin', async () => {
    const mock = vi.fn().mockResolvedValue(new Response('{}'));
    vi.stubGlobal('fetch', mock);
    const signal = new AbortController().signal;
    await fetchEspn('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/news?limit=10', { signal });
    expect(mock).toHaveBeenCalledWith('/api/espn?source=site&path=/apis/site/v2/sports/basketball/nba/news&limit=10', { signal });
  });
  it('rejects unknown hosts', async () => {
    const mock = vi.fn();
    vi.stubGlobal('fetch', mock);
    await expect(fetchEspn('https://example.com/private')).rejects.toThrow('Unsupported ESPN host');
    expect(mock).not.toHaveBeenCalled();
  });
});
