import { describe, expect, it } from 'vitest';
import type { ProviderQuote } from '../../../shared/espnOdds';
import {
  bestPrice,
  comparableBooks,
  fairPrices,
  impliedPct,
  marketVig,
  priceMove,
  priceSpread,
} from './oddsValue';

const quote = (overrides: Partial<ProviderQuote>): ProviderQuote => ({
  providerId: '2000',
  provider: 'Bet365',
  neutral: false,
  home: null,
  draw: null,
  away: null,
  spreadLine: null,
  homeSpread: null,
  awaySpread: null,
  totalLine: null,
  over: null,
  under: null,
  homeOpen: null,
  awayOpen: null,
  details: null,
  ...overrides,
});

describe('impliedPct', () => {
  it('turns a decimal price into the chance it claims', () => {
    expect(impliedPct(2)).toBe(50);
    expect(impliedPct(2.1)).toBe(48);
    expect(impliedPct(1.22)).toBe(82);
    expect(impliedPct(4)).toBe(25);
  });

  it('refuses prices that cannot be decimal match odds', () => {
    expect(impliedPct(null)).toBeNull();
    expect(impliedPct(undefined)).toBeNull();
    expect(impliedPct(1)).toBeNull();
    expect(impliedPct(0)).toBeNull();
    expect(impliedPct(-130)).toBeNull();
    expect(impliedPct(Number.NaN)).toBeNull();
    expect(impliedPct(500)).toBeNull();
  });
});

describe('marketVig', () => {
  it('normalises the three sides and reports the margin', () => {
    // 2.10 / 3.40 / 3.10 → 47.6 + 29.4 + 32.3 = 109.3% → 9.3% margin, and the
    // normalised shares are those three divided by 109.3.
    const vig = marketVig({ home: 2.1, draw: 3.4, away: 3.1 });
    expect(vig).not.toBeNull();
    expect(vig!.implied.home).toBeCloseTo(43.6, 1);
    expect(vig!.implied.draw).toBeCloseTo(26.9, 1);
    expect(vig!.implied.away).toBeCloseTo(29.5, 1);
    expect(vig!.overround).toBeCloseTo(9.3, 1);
  });

  it('needs two priced sides before it measures a margin', () => {
    expect(marketVig({ home: 2.1, draw: null, away: null })).toBeNull();
    expect(marketVig({ home: null, draw: null, away: null })).toBeNull();
  });

  it('ignores a side priced at or below even money rather than inflating the sum', () => {
    const vig = marketVig({ home: 2, draw: null, away: 1 });
    expect(vig).toBeNull();
  });
});

describe('fairPrices', () => {
  it('strips the margin back out proportionally', () => {
    const fair = fairPrices({ home: 2.1, draw: 3.4, away: 3.1 });
    // Each fair price must be longer than the price it came from, because the
    // book's own margin was removed.
    expect(fair.home!).toBeGreaterThan(2.1);
    expect(fair.draw!).toBeGreaterThan(3.4);
    expect(fair.away!).toBeGreaterThan(3.1);
    // …and their implied chances must now sum to ~100.
    const sum = [fair.home, fair.draw, fair.away].reduce<number>(
      (total, price) => total + 100 / (price as number),
      0,
    );
    expect(sum).toBeCloseTo(100, 0);
  });

  it('returns blanks when there is no margin to remove', () => {
    expect(fairPrices({ home: 2, draw: null, away: null })).toEqual({
      home: null,
      draw: null,
      away: null,
    });
  });
});

describe('bestPrice', () => {
  const quotes = [
    quote({ provider: 'ESPN', neutral: true, home: 1.9, draw: 3.5, away: 4 }),
    quote({ provider: 'Bet365', home: 2.05, away: 3.8 }),
    quote({ provider: 'FanDuel', home: 1.95, away: 3.95 }),
  ];

  it('finds the longest price and names the book that has it', () => {
    expect(bestPrice(quotes, 'home')).toEqual({ price: 2.05, provider: 'Bet365', side: 'home' });
    expect(bestPrice(quotes, 'away')).toEqual({ price: 4, provider: 'ESPN', side: 'away' });
    expect(bestPrice(quotes, 'draw')).toEqual({ price: 3.5, provider: 'ESPN', side: 'draw' });
  });

  it('returns nothing when no book priced the side', () => {
    expect(bestPrice(quotes, 'draw')?.provider).toBe('ESPN');
    expect(bestPrice([quote({ home: null })], 'home')).toBeNull();
    expect(bestPrice([], 'home')).toBeNull();
  });

  it('keeps the first book on a tie, which is ESPN preference order', () => {
    const tied = [
      quote({ provider: 'ESPN', home: 2 }),
      quote({ provider: 'Bet365', home: 2 }),
    ];
    expect(bestPrice(tied, 'home')?.provider).toBe('ESPN');
  });
});

describe('priceSpread', () => {
  it('measures best minus worst across books', () => {
    const quotes = [quote({ home: 1.9 }), quote({ home: 2.05 }), quote({ home: 1.95 })];
    expect(priceSpread(quotes, 'home')).toBe(0.15);
  });

  it('has no spread with fewer than two books', () => {
    expect(priceSpread([quote({ home: 1.9 })], 'home')).toBeNull();
    expect(priceSpread([], 'home')).toBeNull();
  });
});

describe('priceMove', () => {
  it('reads drift from the opening price', () => {
    const up = priceMove(1.64, 1.76);
    expect(up).toEqual({ direction: 'up', delta: 0.12, pct: 7.3, text: '+0.12 since open' });

    const down = priceMove(2.1, 1.9);
    expect(down?.direction).toBe('down');
    expect(down?.text).toBe('-0.20 since open');
  });

  it('treats a sub-cent change as flat, because rounding is not a signal', () => {
    const flat = priceMove(1.9, 1.904);
    expect(flat?.direction).toBe('flat');
    expect(flat?.text).toBe('Unchanged');
  });

  it('has no opinion without both prices', () => {
    expect(priceMove(null, 1.9)).toBeNull();
    expect(priceMove(1.9, null)).toBeNull();
    expect(priceMove(1, 1.9)).toBeNull();
    expect(priceMove(1.9, Number.NaN)).toBeNull();
  });
});

describe('comparableBooks', () => {
  it('is true only when two named books publish a price', () => {
    expect(
      comparableBooks([quote({ provider: 'ESPN', home: 1.9 }), quote({ provider: 'Bet365', home: 2 })]),
    ).toBe(true);
  });

  it('is false for a single book, priced or not', () => {
    expect(comparableBooks([quote({ provider: 'ESPN', home: 1.9 })])).toBe(false);
    expect(comparableBooks([])).toBe(false);
    expect(comparableBooks([quote({ provider: 'ESPN' })])).toBe(false);
  });

  it('counts two providers that are both empty as nothing to compare', () => {
    expect(
      comparableBooks([quote({ provider: 'ESPN' }), quote({ provider: 'Bet365' })]),
    ).toBe(false);
  });
});
