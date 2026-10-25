import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Match } from '@/app/data/mockData';
import {
  clearStreamCoverageCache,
  coverageTtlMs,
  getCachedStreamCoverage,
  pickProbeTargets,
  probeStreamCoverage,
} from './streamCoverage';

function streamMatch(overrides: Partial<Match> = {}): Match & { streamId?: string } {
  return {
    id: 'm1',
    streamId: 'abc',
    sport: 'football',
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    homeScore: 1,
    awayScore: 0,
    status: 'live',
    time: "62'",
    league: 'Premier League',
    ...overrides,
  };
}

const requested: string[] = [];

/** Routes the per-match stream call; `answer` decides what the provider says. */
function stubStreams(answer: (url: string) => Response) {
  requested.length = 0;
  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    const url = String(input);
    requested.push(url);
    return Promise.resolve(answer(url));
  });
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** The shape the deployed edge function returns when the provider has no link. */
const noCoverage = () =>
  json({
    error: 'Stream API request failed with status 500',
    details: '{"url":""}',
    message: 'Stream may not be available for this match.',
  });

const playable = () => json({ success: true, streamUrl: 'https://hls.example.test/master.m3u8' });

beforeEach(() => {
  clearStreamCoverageCache();
});

afterEach(() => {
  clearStreamCoverageCache();
  vi.unstubAllGlobals();
});

describe('pickProbeTargets', () => {
  it('samples one match per league so one broken competition cannot condemn the provider', () => {
    const targets = pickProbeTargets([
      streamMatch({ id: 'a', league: 'Premier League' }),
      streamMatch({ id: 'b', league: 'Premier League' }),
      streamMatch({ id: 'c', league: 'LaLiga' }),
      streamMatch({ id: 'd', league: 'Serie A' }),
    ]);

    expect(targets.map((m) => m.id)).toEqual(['a', 'c', 'd']);
  });

  it('skips cards without a stream id and cards already flagged unavailable', () => {
    const targets = pickProbeTargets([
      streamMatch({ id: 'demo', streamUnavailable: true }),
      streamMatch({ id: 'no-id', streamId: undefined }),
      streamMatch({ id: 'live' }),
    ]);

    expect(targets.map((m) => m.id)).toEqual(['live']);
  });
});

describe('probeStreamCoverage', () => {
  it('declares the provider unavailable when every probed match answers without a URL', async () => {
    stubStreams(noCoverage);

    const result = await probeStreamCoverage([
      streamMatch({ id: 'a', league: 'Premier League' }),
      streamMatch({ id: 'b', league: 'LaLiga' }),
      streamMatch({ id: 'c', league: 'Serie A' }),
    ]);

    expect(result.state).toBe('unavailable');
    expect([...result.probed.values()]).toEqual([false, false, false]);
    expect(requested.every((url) => url.includes('/stream/'))).toBe(true);
  });

  it('stays available as soon as one match returns a playable URL', async () => {
    stubStreams((url) =>
      url.includes('/stream/abc') ? playable() : noCoverage(),
    );

    const result = await probeStreamCoverage([
      streamMatch({ id: 'a', streamId: 'abc', league: 'Premier League' }),
      streamMatch({ id: 'b', streamId: 'def', league: 'LaLiga' }),
    ]);

    expect(result.state).toBe('available');
    expect(result.probed.get('a')).toBe(true);
    expect(result.probed.get('b')).toBe(false);
  });

  it('never blames the provider for a network failure or timeout', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));

    const result = await probeStreamCoverage([
      streamMatch({ id: 'a', league: 'Premier League' }),
      streamMatch({ id: 'b', league: 'LaLiga' }),
    ]);

    expect(result.state).toBe('unknown');
    expect(getCachedStreamCoverage()).toBeNull();
  });

  it('does not probe when no card carries a stream id', async () => {
    stubStreams(playable);

    const result = await probeStreamCoverage([streamMatch({ id: 'demo', streamId: undefined })]);

    expect(result.state).toBe('unknown');
    expect(requested).toHaveLength(0);
  });

  it('caches the verdict so a page full of cards costs one probe', async () => {
    stubStreams(noCoverage);
    const matches = [
      streamMatch({ id: 'a', league: 'Premier League' }),
      streamMatch({ id: 'b', league: 'LaLiga' }),
    ];

    await probeStreamCoverage(matches);
    const calls = requested.length;
    const second = await probeStreamCoverage(matches);

    expect(requested).toHaveLength(calls);
    expect(second.state).toBe('unavailable');
  });

  it('re-probes when forced, so the Retry button is honest', async () => {
    stubStreams(noCoverage);
    const matches = [
      streamMatch({ id: 'a', league: 'Premier League' }),
      streamMatch({ id: 'b', league: 'LaLiga' }),
    ];

    await probeStreamCoverage(matches);
    const calls = requested.length;
    stubStreams(playable);
    await probeStreamCoverage(matches, { force: true });

    expect(requested.length).toBeGreaterThan(0);
    expect(calls).toBeGreaterThan(0);
    expect(getCachedStreamCoverage()?.state).toBe('available');
  });
});

describe('probe budget', () => {
  const MINUTE = 60 * 1000;

  it('trusts an outage verdict for fifteen minutes and a healthy one for five', async () => {
    expect(coverageTtlMs('unavailable')).toBe(15 * MINUTE);
    expect(coverageTtlMs('available')).toBe(5 * MINUTE);
    // `unknown` is never cached, so its TTL only governs a hypothetical entry.
    expect(coverageTtlMs('unknown')).toBe(5 * MINUTE);
  });

  it('does not spend provider quota re-confirming a known outage', async () => {
    stubStreams(noCoverage);
    const matches = [
      streamMatch({ id: 'a', league: 'Premier League' }),
      streamMatch({ id: 'b', league: 'LaLiga' }),
    ];

    await probeStreamCoverage(matches);
    const afterFirst = requested.length;

    // A tab mounted again ten minutes later: inside the negative window.
    const second = await probeStreamCoverage(matches);

    expect(requested).toHaveLength(afterFirst);
    expect(second.state).toBe('unavailable');
  });

  it('re-checks as soon as the viewer presses Retry, even mid-outage', async () => {
    stubStreams(noCoverage);
    const matches = [
      streamMatch({ id: 'a', league: 'Premier League' }),
      streamMatch({ id: 'b', league: 'LaLiga' }),
    ];

    await probeStreamCoverage(matches);
    stubStreams(playable);
    const forced = await probeStreamCoverage(matches, { force: true });

    expect(requested.length).toBeGreaterThan(0);
    expect(forced.state).toBe('available');
  });

  it('lets a healthy verdict expire after five minutes so recovery is noticed', async () => {
    stubStreams(playable);
    const matches = [
      streamMatch({ id: 'a', league: 'Premier League' }),
      streamMatch({ id: 'b', league: 'LaLiga' }),
    ];

    await probeStreamCoverage(matches);
    const checkedAt = getCachedStreamCoverage()!.checkedAt;

    expect(getCachedStreamCoverage(checkedAt + 4 * MINUTE)).not.toBeNull();
    expect(getCachedStreamCoverage(checkedAt + 6 * MINUTE)).toBeNull();
  });

  it('keeps an outage verdict cached well past the healthy window', async () => {
    stubStreams(noCoverage);
    const matches = [
      streamMatch({ id: 'a', league: 'Premier League' }),
      streamMatch({ id: 'b', league: 'LaLiga' }),
    ];

    await probeStreamCoverage(matches);
    const checkedAt = getCachedStreamCoverage()!.checkedAt;

    expect(getCachedStreamCoverage(checkedAt + 10 * MINUTE)?.state).toBe('unavailable');
    expect(getCachedStreamCoverage(checkedAt + 16 * MINUTE)).toBeNull();
  });
});
