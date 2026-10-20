import { afterEach, describe, expect, it, vi } from 'vitest';
import { getFederations, getMarkets, getPredictions, marketLabel } from './footballApi';

function stubJson(body: unknown, status = 200) {
  vi.stubGlobal('fetch', () =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    ),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('marketLabel', () => {
  it('humanizes provider market keys', () => {
    expect(marketLabel('classic')).toBe('Classic');
    expect(marketLabel('btts')).toBe('BTTS');
    expect(marketLabel('away_over_05')).toBe('Away Over 0.5');
    expect(marketLabel('over_25')).toBe('Over 2.5');
  });
});

describe('getMarkets', () => {
  it('unwraps the live payload the provider actually returns', async () => {
    // Captured from /list-markets: the list lives under data.all, and the
    // subscription-restricted subset under data.allowed_for_your_subscription.
    stubJson({
      data: {
        allowed_for_your_subscription: ['classic'],
        all: ['away_over_05', 'home_over_15', 'btts', 'over_35', 'classic'],
      },
    });

    const { data, error } = await getMarkets();

    expect(error).toBeNull();
    expect(data?.map((market) => market.key)).toEqual([
      'classic',
      'away_over_05',
      'home_over_15',
      'btts',
      'over_35',
    ]);
    expect(data?.[1]).toMatchObject({ market: 'away_over_05', name: 'Away Over 0.5' });
  });

  it('still handles a bare object map and a bare array', async () => {
    stubJson({ classic: 'Classic', btts: 'BTTS' });
    expect((await getMarkets()).data?.map((m) => m.key)).toEqual(['classic', 'btts']);

    stubJson(['classic', 'btts']);
    expect((await getMarkets()).data?.map((m) => m.key)).toEqual(['classic', 'btts']);
  });
});

describe('getFederations', () => {
  it('turns the provider string array into filter rows', async () => {
    // Captured from /list-federations: { data: ["CAF", "AFC", …] }.
    stubJson({ data: ['CAF', 'AFC', 'CONMEBOL', 'UEFA', 'FIFA', 'OFC', 'CONCACAF'] });

    const { data, error } = await getFederations();

    expect(error).toBeNull();
    expect(data).toHaveLength(7);
    expect(data?.[0]).toEqual({ federation: 'CAF', key: 'CAF', name: 'CAF' });
  });
});

describe('quota failures', () => {
  it('reports an exhausted quota without leaking the upgrade URL', async () => {
    stubJson(
      {
        message:
          'You have exceeded the MONTHLY quota for Match Stats and Prediction endpoints on your current plan, BASIC. Upgrade your plan at https://rapidapi.com/boggio-analytics/api/football-prediction',
      },
      429,
    );

    const { data, error } = await getPredictions({ market: 'classic', iso_date: '2026-10-20' });

    expect(data).toBeNull();
    expect(error).toMatch(/quota/i);
    expect(error).not.toContain('https://');
    expect(error).not.toContain('BASIC');
  });
});
