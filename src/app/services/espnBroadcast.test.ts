import { describe, expect, it } from 'vitest';
import { publishedEspnBroadcast } from './espnBroadcast';

describe('publishedEspnBroadcast', () => {
  it('keeps every distinct published channel from the competition', () => {
    expect(publishedEspnBroadcast({ broadcasts: [
      { names: ['ESPN', 'ESPN Deportes'], text: 'ESPN' },
      { names: ['ABC', 'ESPN'] },
    ] })).toBe('ESPN, ESPN Deportes, ABC');
  });

  it('uses a geo listing only when no general broadcast was provided', () => {
    expect(publishedEspnBroadcast({ geoBroadcasts: [{ media: { shortName: 'Sky Sports' } }] })).toBe('Sky Sports');
    expect(publishedEspnBroadcast({ broadcasts: [{ names: ['Local TV'] }],
      geoBroadcasts: [{ media: { shortName: 'Another region' } }] })).toBe('Local TV');
  });

  it('never invents a channel from empty or malformed payloads', () => {
    expect(publishedEspnBroadcast({ broadcasts: [{ names: [] }], geoBroadcasts: [] })).toBeUndefined();
    expect(publishedEspnBroadcast(null)).toBeUndefined();
  });
});
