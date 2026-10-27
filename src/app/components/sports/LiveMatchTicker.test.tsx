import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { LiveMatch } from '@/app/data/sportsData';
import { LiveMatchTicker, isInPlay, liveClockLabel, selectLiveMatches } from './LiveMatchTicker';
// `?raw` reads the page as text, so this asserts where the strip is mounted
// without pulling the whole dashboard (and its nine lazy sections) into the
// test graph.
import dashboardSource from '../../pages/Dashboard.tsx?raw';

/**
 * The home page's live-only strip.
 *
 * The whole value of this component is what it *refuses* to show. The page it
 * sits on is wrapped in a general scoreboard feed that carries fixtures and
 * finished results as well as live games, so the single thing that must hold is
 * that neither of those ever reaches a strip labelled "Live now" — including
 * when the board is slow, empty or entirely demo data.
 */

function match(overrides: Partial<LiveMatch> & Pick<LiveMatch, 'id' | 'status'>): LiveMatch {
  return {
    sport: 'soccer',
    league: 'Premier League',
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    homeScore: 2,
    awayScore: 1,
    homeAbbr: 'ARS',
    awayAbbr: 'CHE',
    // The feed supplies crests for real clubs; the abbreviation is only the
    // fallback when an image is missing or fails, so the fixtures carry one.
    homeLogo: 'https://cdn.example/arsenal.png',
    awayLogo: 'https://cdn.example/chelsea.png',
    homeColor: '#EF0107',
    awayColor: '#034694',
    time: "67'",
    minute: "67'",
    ...overrides,
  };
}

const mount = (matches: LiveMatch[], props: Partial<React.ComponentProps<typeof LiveMatchTicker>> = {}) => {
  const onMatchClick = vi.fn();
  const view = render(
    <MemoryRouter>
      <LiveMatchTicker matches={matches} onMatchClick={onMatchClick} {...props} />
    </MemoryRouter>,
  );
  return { onMatchClick, ...view };
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('isInPlay', () => {
  it('counts live and halftime as in play', () => {
    expect(isInPlay({ status: 'live' })).toBe(true);
    expect(isInPlay({ status: 'halftime' })).toBe(true);
  });

  it('does not count scheduled or final', () => {
    expect(isInPlay({ status: 'scheduled' })).toBe(false);
    expect(isInPlay({ status: 'final' })).toBe(false);
  });
});

describe('liveClockLabel', () => {
  it('prefers the feed’s elapsed minute', () => {
    expect(liveClockLabel({ status: 'live', minute: "67'", time: "67'" })).toBe("67'");
  });

  it('says HT at the interval even when a stale minute is carried', () => {
    expect(liveClockLabel({ status: 'halftime', minute: "45'", time: 'HT' })).toBe('HT');
  });

  it('falls back to the period clock for sports without elapsed minutes', () => {
    // NFL/MLB style labels arrive in `time`, not `minute`.
    expect(liveClockLabel({ status: 'live', time: 'Q3 8:42' })).toBe('Q3 8:42');
  });

  it('never invents a number when the provider supplies no clock', () => {
    expect(liveClockLabel({ status: 'live', time: '' })).toBe('LIVE');
    expect(liveClockLabel({ status: 'live' })).toBe('LIVE');
  });
});

describe('selectLiveMatches', () => {
  it('keeps only in-play matches', () => {
    const rows = [
      match({ id: 1, status: 'live' }),
      match({ id: 2, status: 'scheduled', minute: undefined, time: '20:00' }),
      match({ id: 3, status: 'final', minute: undefined, time: 'FT' }),
      match({ id: 4, status: 'halftime' }),
    ];

    expect(selectLiveMatches(rows).map((entry) => entry.id)).toEqual([1, 4]);
  });

  it('orders by the app’s own sport order, then league, then id', () => {
    const rows = [
      match({ id: 30, status: 'live', sport: 'basketball', league: 'NBA' }),
      match({ id: 20, status: 'live', sport: 'soccer', league: 'La Liga' }),
      match({ id: 10, status: 'live', sport: 'soccer', league: 'Premier League' }),
      match({ id: 11, status: 'live', sport: 'soccer', league: 'Premier League' }),
    ];

    expect(selectLiveMatches(rows).map((entry) => entry.id)).toEqual([20, 10, 11, 30]);
  });

  it('sorts on a copy, leaving the caller’s array untouched', () => {
    const rows = [
      match({ id: 2, status: 'live', sport: 'basketball', league: 'NBA' }),
      match({ id: 1, status: 'live', sport: 'soccer', league: 'Premier League' }),
    ];
    const before = rows.map((entry) => entry.id);

    selectLiveMatches(rows);

    expect(rows.map((entry) => entry.id)).toEqual(before);
  });

  it('caps the strip so a busy slate cannot turn it into a second board', () => {
    const rows = Array.from({ length: 40 }, (_, index) => match({ id: index, status: 'live' }));
    expect(selectLiveMatches(rows)).toHaveLength(20);
    expect(selectLiveMatches(rows, 3)).toHaveLength(3);
  });

  it('returns nothing for an empty or entirely non-live board', () => {
    expect(selectLiveMatches([])).toEqual([]);
    expect(selectLiveMatches([match({ id: 1, status: 'final' })])).toEqual([]);
  });
});

describe('LiveMatchTicker', () => {
  it('renders every in-play match with its minute and score', () => {
    mount([
      match({ id: 1, status: 'live', homeScore: 2, awayScore: 1, minute: "67'", time: "67'" }),
      match({ id: 2, status: 'halftime', homeScore: 0, awayScore: 0, minute: undefined, time: 'HT' }),
    ]);

    const scores = screen.getAllByTestId('live-score').map((node) => node.textContent);
    expect(scores).toContain('2-1');
    expect(scores).toContain('0-0');

    expect(screen.getByText("67'")).toBeTruthy();
    expect(screen.getByText('HT')).toBeTruthy();
  });

  it('shows no scheduled or finished match, even when the board is full of them', () => {
    mount([
      match({ id: 1, status: 'live', homeTeam: 'Arsenal', awayTeam: 'Chelsea' }),
      match({ id: 2, status: 'scheduled', homeTeam: 'Liverpool', awayTeam: 'Everton', time: '20:00', minute: undefined }),
      match({ id: 3, status: 'final', homeTeam: 'Spurs', awayTeam: 'West Ham', time: 'FT', minute: undefined }),
    ]);

    // Cards print abbreviations, so the full club name lives in each card's
    // title/aria-label — query that instead.
    expect(screen.queryByTitle('Liverpool')).toBeNull();
    expect(screen.queryByTitle('Spurs')).toBeNull();
    expect(screen.queryByText('20:00')).toBeNull();
    expect(screen.queryByText('FT')).toBeNull();
    expect(screen.getAllByTitle('Arsenal').length).toBeGreaterThan(0);
  });

  it('counts only the live matches in its badge', () => {
    mount([
      match({ id: 1, status: 'live' }),
      match({ id: 2, status: 'halftime' }),
      match({ id: 3, status: 'final' }),
    ]);

    expect(screen.getByText('2 matches')).toBeTruthy();
  });

  it('says so plainly when nothing is in play, instead of showing a fixture', () => {
    mount([match({ id: 1, status: 'scheduled', homeTeam: 'Liverpool', time: '20:00', minute: undefined })]);

    expect(screen.getByText('No matches in play right now.')).toBeTruthy();
    expect(screen.queryByText('Liverpool')).toBeNull();
    expect(screen.getByRole('link', { name: /Match Center/ })).toBeTruthy();
  });

  it('heads the strip with its live count and the in-play-only promise', () => {
    mount([match({ id: 1, status: 'live' })]);

    expect(screen.getByRole('heading', { name: 'Live now' })).toBeTruthy();
    expect(screen.getByText('1 match')).toBeTruthy();
    expect(screen.getByText(/In play only/)).toBeTruthy();
  });

  it('opens the match when a card is clicked', () => {
    const { onMatchClick } = mount([match({ id: 7, status: 'live', homeTeam: 'Napoli', awayTeam: 'Roma' })]);

    fireEvent.click(screen.getAllByRole('button', { name: /Open match details/ })[0]);

    expect(onMatchClick).toHaveBeenCalledTimes(1);
    expect(onMatchClick.mock.calls[0][0]).toMatchObject({ id: 7, homeTeam: 'Napoli' });
  });

  it('labels each card for a screen reader without the emoji', () => {
    mount([match({ id: 1, status: 'live', homeScore: 2, awayScore: 1, minute: "67'" })]);

    const card = screen.getAllByRole('button', { name: /Open match details/ })[0];
    expect(card.getAttribute('aria-label')).toBe(
      "Live: Arsenal 2 to 1 Chelsea, 67', Premier League. Open match details",
    );
    // The sport glyph is decoration and must not be announced.
    const glyph = card.querySelector('[aria-hidden="true"]');
    expect(glyph).toBeTruthy();
  });

  it('renders one dash rather than a fabricated scoreline', () => {
    // A NaN on either side used to produce `–`–`, which reads as punctuation
    // rather than a missing score.
    mount([match({ id: 1, status: 'live', homeScore: Number.NaN, awayScore: 1 })]);

    const score = screen.getByTestId('live-score');
    expect(score.textContent).toBe('–');
    expect(score.textContent).not.toContain('1');
  });

  it('does not speak a NaN scoreline to a screen reader', () => {
    mount([match({ id: 1, status: 'live', homeScore: Number.NaN, awayScore: Number.NaN })]);

    const card = screen.getAllByRole('button', { name: /Open match details/ })[0];
    expect(card.getAttribute('aria-label')).toContain('score unavailable against');
    expect(card.getAttribute('aria-label')).not.toContain('NaN');
  });

  it('reuses the reduced-motion aware marquee helpers', () => {
    const { container } = mount([match({ id: 1, status: 'live' })]);
    // The viewport is focusable and scrollable so keyboard users are not
    // dependent on the animation.
    const region = screen.getByRole('region', { name: 'Live match ticker' });
    expect(region.getAttribute('tabindex')).toBe('0');
    expect(region.className).toContain('trending-ticker-viewport');
    expect(container.querySelector('[data-testid="live-ticker-track"]')).toBeTruthy();
  });
});

describe('home page placement', () => {
  it('mounts the live strip immediately before the highlights', () => {
    // The request was specific about this: the live ticker belongs directly
    // above the highlights feature, not at the top of the page (that slot is
    // the trending strip) and not below the board.
    const ticker = dashboardSource.indexOf('<LiveMatchTicker');
    const highlights = dashboardSource.indexOf('<DashboardHighlights');

    expect(ticker, 'the dashboard no longer mounts <LiveMatchTicker>').toBeGreaterThan(-1);
    expect(highlights, 'the dashboard no longer mounts <DashboardHighlights>').toBeGreaterThan(-1);
    expect(ticker).toBeLessThan(highlights);

    // Nothing renders between them: the only component element in the slice is
    // the ticker itself.
    const between = dashboardSource.slice(ticker, highlights);
    expect(between.match(/<[A-Z]\w+/g)).toEqual(['<LiveMatchTicker']);
  });
});

describe('card design matches the NBA page ticker', () => {
  // The ticker on /nba-scores renders `PlayCard`: a 16:9 plate washed in the two
  // clubs' tints, both crests with the scoreline between them, a live pill in
  // the top-left, the competition along the bottom of the plate, names below.
  // These assertions keep this strip in that visual language rather than
  // letting it drift back to a pill row.

  it('draws a team-tinted 16:9 plate behind the fixture', () => {
    mount([match({ id: 1, status: 'live', homeColor: '#EF0107', awayColor: '#034694' })]);

    const card = screen.getAllByRole('button', { name: /Open match details/ })[0];
    const plate = card.querySelector('[data-tint-home]');
    expect(plate, 'the card has no tinted plate').toBeTruthy();
    expect(plate!.className).toContain('absolute');

    // A real gradient, derived from both sides — not a flat fill. jsdom
    // normalises `hsl()` to `rgba()` on the way in, so count either.
    const gradient = (plate as HTMLElement).style.backgroundImage;
    expect(gradient).toContain('linear-gradient');
    expect(gradient.match(/(?:hsl|rgba?)\(/g)?.length ?? 0).toBeGreaterThanOrEqual(2);

    // Home hue on the left, away hue on the right: two different tints.
    expect(plate!.getAttribute('data-tint-home')).not.toBe(plate!.getAttribute('data-tint-away'));
  });

  it('carries the minute in the live pill, not a generic status word', () => {
    mount([match({ id: 1, status: 'live', minute: "67'", time: "67'" })]);

    const card = screen.getAllByRole('button', { name: /Open match details/ })[0];
    const pill = card.querySelector('.bg-red-500\\/90');
    expect(pill, 'the card has no live pill').toBeTruthy();
    expect(pill!.textContent).toContain("67'");
    // The pulse dot is decoration.
    expect(pill!.querySelector('.animate-pulse')).toBeTruthy();
  });

  it('shows both crests on the plate and both full names below it', () => {
    mount([match({ id: 1, status: 'live', homeTeam: 'Arsenal', awayTeam: 'Chelsea' })]);

    const card = screen.getAllByRole('button', { name: /Open match details/ })[0];
    // Crests are labelled images; the plate itself is decorative.
    const crestAlts = [...card.querySelectorAll('img')].map((img) => img.getAttribute('alt'));
    expect(crestAlts).toContain('Arsenal');
    expect(crestAlts).toContain('Chelsea');

    // Full names, not abbreviations, in the footer strip.
    expect(within(card).getByTitle('Arsenal').textContent).toBe('Arsenal');
    expect(within(card).getByTitle('Chelsea').textContent).toBe('Chelsea');
  });

  it('places the competition along the bottom of the plate', () => {
    mount([match({ id: 1, status: 'live', league: 'Premier League' })]);

    const card = screen.getAllByRole('button', { name: /Open match details/ })[0];
    const label = card.querySelector('.bottom-2');
    expect(label).toBeTruthy();
    expect(label!.textContent).toBe('Premier League');
  });

  it('adds the competition’s flag beside that label when the feed carries one', () => {
    mount([match({ id: 1, status: 'live', countryLogo: 'https://cdn.example/eng.png' })]);

    const card = screen.getAllByRole('button', { name: /Open match details/ })[0];
    const flag = card.querySelector('.bottom-2 img');
    expect(flag).toBeTruthy();
    expect(flag!.getAttribute('src')).toBe('https://cdn.example/eng.png');
    // A flag is not a second name for the competition.
    expect(flag!.getAttribute('alt')).toBe('');
  });

  it('uses the league logo as a watermark when the feed supplies one', () => {
    mount([match({ id: 1, status: 'live', leagueLogo: 'https://cdn.example/epl.png' })]);

    const card = screen.getAllByRole('button', { name: /Open match details/ })[0];
    const watermark = [...card.querySelectorAll('img')].find((img) =>
      img.className.includes('opacity-10'),
    );
    expect(watermark).toBeTruthy();
    expect(watermark!.getAttribute('src')).toBe('https://cdn.example/epl.png');
    // Decorative: it must not add a second name to the accessibility tree.
    expect(watermark!.getAttribute('alt')).toBe('');
  });

  it('offers a play affordance on the plate, like the broadcast card', () => {
    mount([match({ id: 1, status: 'live' })]);

    const card = screen.getAllByRole('button', { name: /Open match details/ })[0];
    const play = card.querySelector('.lucide-play');
    expect(play, 'the card has no play glyph').toBeTruthy();

    // The glyph belongs to the card's one button rather than being a control of
    // its own: a nested button is invalid markup and a second tab stop onto the
    // same match.
    expect(play!.getAttribute('aria-hidden')).toBe('true');
    expect(card.querySelector('button button')).toBeNull();
    expect(card.querySelector('a')).toBeNull();
  });

  it('keeps its footprint with the play affordance in place', () => {
    mount([match({ id: 1, status: 'live' })]);

    const card = screen.getAllByRole('button', { name: /Open match details/ })[0];
    expect(card.className).toContain('w-[210px]');

    // The plate stays the only box that sets the card's height.
    const plate = card.querySelector('[data-tint-home]')!.parentElement as HTMLElement;
    expect(plate.className).toContain('aspect-[16/9]');

    // Pinned in absolute pixels to the top-right corner, so it cannot push the
    // crests, the scoreline or the league label around.
    const control = card.querySelector('.lucide-play')!.parentElement as HTMLElement;
    expect(control.className).toContain('absolute');
    expect(control.className).toContain('top-2');
    expect(control.className).toContain('right-2');
    expect(control.className).toMatch(/\bh-7\b/);
    expect(control.className).toMatch(/\bw-7\b/);

    // And it sits in the corner, not over the score it would otherwise hide.
    const scoreline = card.querySelector('[data-testid="live-score"]') as HTMLElement;
    expect(control.contains(scoreline)).toBe(false);
    expect(scoreline.contains(control)).toBe(false);
  });
});
