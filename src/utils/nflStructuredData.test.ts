import { describe, expect, it } from 'vitest';
import {
  nflSlateStructuredData,
  slateGameFromMatch,
  slateStateOf,
  sportsEventNode,
  type SlateGame,
} from './nflStructuredData';

/**
 * The NFL slate markup is the only structured data on the site that changes
 * with the data instead of with the copy, so the risks are different from the
 * rest of `seoSocial.test.ts`: a node that names a game nobody can see, a kick
 * off invented from a missing date, or a list that survives hydration as a
 * stale copy of an older build.
 */

const URL = 'https://example.com/nfl-scores';

const scheduled = (overrides: Partial<SlateGame> = {}): SlateGame => ({
  id: '401873010',
  awayTeam: 'New York Giants',
  homeTeam: 'Washington Commanders',
  startDate: '2026-11-01T17:00:00.000Z',
  state: 'scheduled',
  ...overrides,
});

const finished = (overrides: Partial<SlateGame> = {}): SlateGame => ({
  id: '401873001',
  awayTeam: 'Dallas Cowboys',
  homeTeam: 'Philadelphia Eagles',
  startDate: '2026-10-26T00:20:00.000Z',
  state: 'final',
  ...overrides,
});

describe('sportsEventNode', () => {
  it('names both teams and the kick-off instant', () => {
    const node = sportsEventNode(scheduled(), 0, URL)!;
    expect(node['@type']).toBe('SportsEvent');
    expect(node.name).toBe('New York Giants at Washington Commanders');
    expect(node.startDate).toBe('2026-11-01T17:00:00.000Z');
    expect(node.homeTeam).toEqual({ '@type': 'SportsTeam', name: 'Washington Commanders' });
    expect(node.awayTeam).toEqual({ '@type': 'SportsTeam', name: 'New York Giants' });
    expect(node['@id']).toBe(`${URL}#game-401873010`);
  });

  it('marks a game that has not finished as scheduled, and says nothing about a final', () => {
    expect(sportsEventNode(scheduled(), 0, URL)!.eventStatus).toBe(
      'https://schema.org/EventScheduled',
    );
    expect(sportsEventNode({ ...scheduled(), state: 'live' }, 0, URL)!.eventStatus).toBe(
      'https://schema.org/EventScheduled',
    );
    // schema.org has no \"completed\" status; asserting one would be a guess.
    expect(sportsEventNode(finished(), 0, URL)!.eventStatus).toBeUndefined();
  });

  it('omits a kick-off it cannot parse rather than guessing one', () => {
    expect(sportsEventNode(scheduled({ startDate: null }), 0, URL)!.startDate).toBeUndefined();
    expect(sportsEventNode(scheduled({ startDate: 'sunday' }), 0, URL)!.startDate).toBeUndefined();
  });

  it('refuses a row that cannot name both teams', () => {
    expect(sportsEventNode(scheduled({ homeTeam: '  ' }), 0, URL)).toBeNull();
    expect(sportsEventNode(scheduled({ awayTeam: '' }), 0, URL)).toBeNull();
  });

  it('falls back to a team-derived id when the feed gave no event id', () => {
    const node = sportsEventNode(scheduled({ id: null }), 0, URL)!;
    expect(node['@id']).toBe(`${URL}#game-new-york-giants-washington-commanders`);
  });
});

describe('nflSlateStructuredData', () => {
  it('lists live first, then upcoming soonest, then results most recent', () => {
    const list = nflSlateStructuredData(
      [
        finished({ id: 'old', startDate: '2026-10-19T17:00:00.000Z', awayTeam: 'Old', homeTeam: 'Result' }),
        scheduled({ id: 'soon', startDate: '2026-11-01T17:00:00.000Z', awayTeam: 'Soon', homeTeam: 'Fixture' }),
        finished({ id: 'new', startDate: '2026-10-26T17:00:00.000Z', awayTeam: 'New', homeTeam: 'Result' }),
        { ...scheduled({ id: 'live' }), awayTeam: 'Live', homeTeam: 'Game', state: 'live' },
        scheduled({ id: 'later', startDate: '2026-11-08T17:00:00.000Z', awayTeam: 'Later', homeTeam: 'Fixture' }),
      ],
      { canonicalUrl: URL },
    )!;

    expect(list['@type']).toBe('ItemList');
    expect(list.numberOfItems).toBe(5);
    const names = (list.itemListElement as { item: { name: string } }[]).map((entry) => entry.item.name);
    expect(names).toEqual([
      'Live at Game',
      'Soon at Fixture',
      'Later at Fixture',
      'New at Result',
      'Old at Result',
    ]);
  });

  it('positions every entry in order from one', () => {
    const list = nflSlateStructuredData([scheduled(), finished()], { canonicalUrl: URL })!;
    expect(
      (list.itemListElement as { position: number }[]).map((entry) => entry.position),
    ).toEqual([1, 2]);
  });

  it('keys the list and its games off the canonical URL', () => {
    const list = nflSlateStructuredData([scheduled()], { canonicalUrl: URL })!;
    expect(list['@id']).toBe(`${URL}#slate`);
    expect((list.itemListElement as { item: { '@id': string } }[])[0].item['@id']).toContain(URL);
  });

  it('drops unusable rows instead of padding the list with placeholders', () => {
    const list = nflSlateStructuredData(
      [scheduled(), scheduled({ id: 'x', awayTeam: '' })],
      { canonicalUrl: URL },
    )!;
    expect(list.numberOfItems).toBe(1);
  });

  it('returns nothing when there is no game to describe', () => {
    expect(nflSlateStructuredData([], { canonicalUrl: URL })).toBeNull();
    expect(nflSlateStructuredData([scheduled({ homeTeam: '' })], { canonicalUrl: URL })).toBeNull();
  });

  it('never lists the same game twice', () => {
    // The board can surface one event from two feeds (window + board); the
    // markup must still describe it once.
    const list = nflSlateStructuredData([scheduled(), scheduled()], { canonicalUrl: URL })!;
    expect(list.numberOfItems).toBe(1);
  });

  it('respects the cap so the block stays a summary', () => {
    const many = Array.from({ length: 40 }, (_, i) =>
      scheduled({ id: `g${i}`, awayTeam: `Away ${i}`, homeTeam: `Home ${i}` }),
    );
    expect(nflSlateStructuredData(many, { canonicalUrl: URL, limit: 4 })!.numberOfItems).toBe(4);
  });
});

describe('board rows as slate games', () => {
  it('maps the board status onto the three published states', () => {
    expect(slateStateOf('final')).toBe('final');
    expect(slateStateOf('live')).toBe('live');
    expect(slateStateOf('halftime')).toBe('live');
    expect(slateStateOf('scheduled')).toBe('scheduled');
  });

  it('prefers the ESPN event id, so the page replaces the built node', () => {
    const row = slateGameFromMatch({
      id: 77,
      homeTeam: 'Commanders',
      awayTeam: 'Giants',
      status: 'scheduled',
      kickoffAt: '2026-11-01T17:00:00.000Z',
      espnEventId: 401873010,
    });
    expect(row.id).toBe('401873010');
    expect(row.startDate).toBe('2026-11-01T17:00:00.000Z');
  });

  it('falls back to the row id, which is the provider id when numeric', () => {
    // `espnMatches` keeps ESPN's numeric id as the row id, so the hydrated
    // markup keys on the same number the build snapshot did.
    const row = slateGameFromMatch({
      id: 401873010,
      homeTeam: 'Commanders',
      awayTeam: 'Giants',
      status: 'scheduled',
    });
    expect(row.id).toBe('401873010');
    expect(row.startDate).toBeNull();
  });
});
