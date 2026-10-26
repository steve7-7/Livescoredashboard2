// The URL contract for a match page.
//
// Two things must stay true or a shared link breaks:
//
//   1. The path carries the source and the sport, because V1's detail call
//      needs both a `category` and an `id`, and the two APIs do not share ids.
//   2. Anything that could not address a broadcast is rejected here, before it
//      reaches the provider — an invalid link is a page state, not a request.

import { describe, expect, it } from 'vitest';
import { broadcastPath, readBroadcastRoute, readBroadcastSource } from './broadcastLinks';

describe('broadcastPath', () => {
  it('names the API, the sport and the id', () => {
    expect(
      broadcastPath({ source: 'v2', sport: 'football', id: 'river-plate-racing-club-Zjox' }),
    ).toBe('/broadcasts/v2/football/river-plate-racing-club-Zjox');
  });

  it('keeps the keyless source for a fixture listed during an outage', () => {
    expect(
      broadcastPath({ source: 'v1', sport: 'football', id: 'barcelona-vs-real-madrid-2506259' }),
    ).toBe('/broadcasts/v1/football/barcelona-vs-real-madrid-2506259');
  });

  it('encodes a segment that would otherwise change the path', () => {
    expect(broadcastPath({ source: 'v1', sport: 'cricket', id: 'a b/c' })).toBe(
      '/broadcasts/v1/cricket/a%20b%2Fc',
    );
  });

  it('round-trips through the route reader', () => {
    const path = broadcastPath({ source: 'v1', sport: 'american-football', id: 'x/y' });
    const [, , source, sport, id] = path.split('/').map((part) => decodeURIComponent(part));

    expect(readBroadcastRoute({ source, sport, id })).toEqual({
      source: 'v1',
      sport: 'american-football',
      id: 'x/y',
    });
  });
});

describe('readBroadcastSource', () => {
  it('accepts only the two APIs that exist', () => {
    expect(readBroadcastSource('v1')).toBe('v1');
    expect(readBroadcastSource('v2')).toBe('v2');
    expect(readBroadcastSource('v3')).toBeNull();
    expect(readBroadcastSource('V2')).toBeNull();
    expect(readBroadcastSource(undefined)).toBeNull();
  });
});

describe('readBroadcastRoute', () => {
  const valid = { source: 'v2', sport: 'football', id: 'river-plate-racing-club-Zjox' };

  it('accepts a complete route', () => {
    expect(readBroadcastRoute(valid)).toEqual(valid);
  });

  it('trims what a hand-edited URL leaves behind', () => {
    expect(readBroadcastRoute({ ...valid, sport: ' football ', id: ' x ' })).toEqual({
      source: 'v2',
      sport: 'football',
      id: 'x',
    });
  });

  it('rejects a sport that is not a provider category', () => {
    // V1 re-sends this verbatim as `category=`, so it must be a slug.
    expect(readBroadcastRoute({ ...valid, sport: 'Football' })).toBeNull();
    expect(readBroadcastRoute({ ...valid, sport: 'foot ball' })).toBeNull();
    expect(readBroadcastRoute({ ...valid, sport: 'football&id=other' })).toBeNull();
    expect(readBroadcastRoute({ ...valid, sport: '' })).toBeNull();
  });

  it('rejects a missing or unusable id', () => {
    expect(readBroadcastRoute({ ...valid, id: '' })).toBeNull();
    expect(readBroadcastRoute({ ...valid, id: '   ' })).toBeNull();
    expect(readBroadcastRoute({ ...valid, id: 'a\u0000b' })).toBeNull();
    expect(readBroadcastRoute({ ...valid, id: 'x'.repeat(201) })).toBeNull();
  });

  it('rejects an unknown API', () => {
    expect(readBroadcastRoute({ ...valid, source: 'v9' })).toBeNull();
    expect(readBroadcastRoute({ source: null, sport: 'football', id: 'x' })).toBeNull();
  });

  it('allows every sport the provider serves', () => {
    for (const sport of [
      'football',
      'basketball',
      'american-football',
      'motor-sports',
      'other',
    ]) {
      expect(readBroadcastRoute({ ...valid, sport })).not.toBeNull();
    }
  });
});
