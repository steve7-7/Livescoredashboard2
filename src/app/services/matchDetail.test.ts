import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearMatchDetailCache, fetchMatchDetailExtra, parseMatchDetailExtra } from './matchDetail';

function json(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  clearMatchDetailCache();
  vi.unstubAllGlobals();
});

describe('parseMatchDetailExtra', () => {
  it('pulls venue, referee, weather and prematch probabilities', () => {
    const parsed = parseMatchDetailExtra({
      venue: { name: 'Emirates Stadium', city: 'London', capacity: 60704 },
      referee: { name: 'M. Oliver' },
      forecast: { temperature: '14°C', status: 'Cloudy' },
      predictions: {
        prematch: [{ probabilities: { home: '55', draw: '25', away: '20' } }],
      },
    });
    expect(parsed).toMatchObject({
      venue: 'Emirates Stadium',
      city: 'London',
      capacity: 60704,
      referee: 'M. Oliver',
      forecast: { temperature: '14°C', status: 'Cloudy' },
      probabilities: { home: 55, draw: 25, away: 20 },
    });
  });

  it('returns null when the payload carries nothing usable', () => {
    expect(parseMatchDetailExtra({})).toBeNull();
    expect(parseMatchDetailExtra(null)).toBeNull();
    expect(parseMatchDetailExtra({ venue: {} })).toBeNull();
  });
});

describe('fetchMatchDetailExtra', () => {
  it('unwraps the edge envelope and caches briefly', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toContain('/match/555');
      return json({ success: true, match: { venue: { name: 'Anfield', city: 'Liverpool' } } });
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = await fetchMatchDetailExtra(555);
    expect(first).toMatchObject({ venue: 'Anfield', city: 'Liverpool' });
    expect(await fetchMatchDetailExtra(555)).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('resolves null on error payloads and HTTP failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'nope' })));
    expect(await fetchMatchDetailExtra(556)).toBeNull();

    vi.stubGlobal('fetch', vi.fn(async () => new Response('x', { status: 500 })));
    expect(await fetchMatchDetailExtra(557)).toBeNull();
  });
});
