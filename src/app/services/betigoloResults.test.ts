/**
 * Guard for the Betigolo tips feed behind "Recent tip results".
 *
 * That section is the app's public track record: it prints a win rate, a
 * won/lost/void split and stake/return totals. Two things about it are easy to
 * get wrong and both fail silently:
 *
 *   1. **The demo fallback.** `getBetigoloHistory()` answers an unreachable feed
 *      with six invented fixtures (`demoHistory`) so the ticker and hero have
 *      something to draw. That is fine for decoration, but those same rows would
 *      land in the results table and be counted in a published win rate. The
 *      board must therefore ask for `fallbackToDemo: false`.
 *
 *   2. **Double counting.** The prediction feed and the Betigolo tips feed can
 *      describe the same fixture. Rows are de-duplicated on `home|away|day`, and
 *      Betigolo wins the collision because it carries an explicit verdict.
 *
 * Also pinned: the normalizer's casing tolerance. The feed is documented to
 * return `homeTeam` as well as `home_team`, and reading only snake_case produced
 * cards reading "Home Team vs Away Team".
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';

import {
  extractBetigoloRows,
  getBetigoloHistory,
  isSettledBetigoloRow,
  normalizeBetigoloResult,
  type BetigoloResult,
} from './betigoloApi';
import { betigoloHistoryToHistoryTips } from './predictionTips';

const fetchSupabaseApi = vi.fn();

vi.mock('./supabaseApi', () => ({
  fetchSupabaseApi: (...args: unknown[]) => fetchSupabaseApi(...args),
}));

/** One settled row, in the snake_case shape the feed is documented to send. */
const SETTLED: BetigoloResult = {
  id: 'h1',
  home_team: 'Arsenal',
  away_team: 'Chelsea',
  home_score: 2,
  away_score: 0,
  prediction: 'Home Win',
  league: 'Premier League',
  odds: '1.80',
  tip_successful: true,
  date: '2026-10-20T14:00:00Z',
};

beforeEach(() => {
  fetchSupabaseApi.mockReset();
});

describe('getBetigoloHistory demo fallback', () => {
  it('still pads with demo rows for callers that want them', async () => {
    // The default must not change: the ticker and hero rely on it. On a thrown
    // error the helper keeps the upstream message and swaps in the demo rows,
    // so the fallback is identified by its `demo-` ids, not by the error text.
    fetchSupabaseApi.mockRejectedValue(new Error('upstream down'));
    const result = await getBetigoloHistory();
    expect(result.data?.length).toBeGreaterThan(0);
    expect(result.data?.every((row) => String(row.id).startsWith('demo-'))).toBe(true);
    expect(result.error).toBe('upstream down');
  });

  it('returns nothing when the caller forbids demo rows', async () => {
    fetchSupabaseApi.mockRejectedValue(new Error('upstream down'));
    const result = await getBetigoloHistory({ fallbackToDemo: false });
    expect(result.data).toEqual([]);
  });

  it('returns nothing when the feed is empty and demo is forbidden', async () => {
    fetchSupabaseApi.mockResolvedValue({ predictions: [] });
    const result = await getBetigoloHistory({ fallbackToDemo: false });
    expect(result.data).toEqual([]);
  });

  it('passes real rows through untouched', async () => {
    fetchSupabaseApi.mockResolvedValue({ predictions: [SETTLED] });
    const result = await getBetigoloHistory({ fallbackToDemo: false });
    expect(result.data).toHaveLength(1);
    expect(result.data?.[0].home_team).toBe('Arsenal');
    expect(result.error).toBeNull();
  });
});

describe('normalizeBetigoloResult casing', () => {
  it('reads snake_case', () => {
    const n = normalizeBetigoloResult(SETTLED, 0);
    expect(n.homeTeam).toBe('Arsenal');
    expect(n.awayTeam).toBe('Chelsea');
    expect(n.outcome).toBe('win');
  });

  it('reads camelCase, which the feed also returns', () => {
    const n = normalizeBetigoloResult(
      {
        homeTeam: 'Inter',
        awayTeam: 'Milan',
        homeScore: 1,
        awayScore: 3,
        tipSuccess: undefined,
        tipSuccessful: false,
        tipOdd: '2.40',
        league: 'Serie A',
        date: '2026-10-21T18:00:00Z',
      } as BetigoloResult,
      0,
    );
    expect(n.homeTeam).toBe('Inter');
    expect(n.awayTeam).toBe('Milan');
    expect(n.outcome).toBe('loss');
    expect(n.odds).toContain('2.4');
  });
});

describe('betigoloHistoryToHistoryTips', () => {
  it('maps a settled win onto the results-table shape', () => {
    const [row] = betigoloHistoryToHistoryTips([SETTLED]);
    expect(row.homeTeam).toBe('Arsenal');
    expect(row.status).toBe('won');
    expect(row.odds).toBe('1.80');
    // Must be an ISO instant: the period filter and the "3 days ago" label
    // both parse it.
    expect(Number.isNaN(new Date(row.createdAt).getTime())).toBe(false);
  });

  it('maps a settled loss', () => {
    const [row] = betigoloHistoryToHistoryTips([{ ...SETTLED, tip_successful: false }]);
    expect(row.status).toBe('lost');
  });

  it('drops rows whose date will not parse', () => {
    // Dating them to *now* would park unknown fixtures at the top of the list.
    expect(betigoloHistoryToHistoryTips([{ ...SETTLED, date: 'not-a-date' }])).toEqual([]);
  });

  it('never emits a row the table cannot classify', () => {
    for (const row of betigoloHistoryToHistoryTips([SETTLED])) {
      expect(['won', 'lost', 'void']).toContain(row.status);
    }
  });
});

/**
 * The "history unavailable" bug.
 *
 * A 200 whose rows arrived under an envelope key the reader did not probe
 * (`results`, `tips`, nested `{ data: { results } }`) produced an empty row list,
 * which the helper reported as `error` — indistinguishable from a real outage.
 * The section then printed "Prediction history is currently unavailable" for a
 * feed that had answered perfectly.
 */
describe('extractBetigoloRows', () => {
  const row: BetigoloResult = { id: 'r1', home_team: 'A', away_team: 'B' };

  it('accepts a bare array', () => {
    expect(extractBetigoloRows([row])).toEqual([row]);
  });

  it.each(['data', 'history', 'predictions', 'results', 'matches', 'sample', 'tips', 'items'])(
    'unwraps `%s`',
    (key) => {
      expect(extractBetigoloRows({ [key]: [row] })).toEqual([row]);
    },
  );

  it('unwraps a nested envelope', () => {
    expect(extractBetigoloRows({ data: { results: [row] } })).toEqual([row]);
  });

  it('finds rows under an envelope key nobody listed', () => {
    expect(extractBetigoloRows({ payload: [row] })).toEqual([row]);
  });

  it('prefers a populated array over an empty one', () => {
    expect(extractBetigoloRows({ data: [], history: [row] })).toEqual([row]);
  });

  it('returns nothing for a body with no rows', () => {
    expect(extractBetigoloRows({})).toEqual([]);
    expect(extractBetigoloRows(null)).toEqual([]);
    expect(extractBetigoloRows({ data: [] })).toEqual([]);
  });

  it('survives a self-referencing body', () => {
    const loop: Record<string, unknown> = { data: {} };
    (loop.data as Record<string, unknown>).data = loop;
    expect(extractBetigoloRows(loop)).toEqual([]);
  });
});

describe('getBetigoloHistory envelope tolerance', () => {
  it.each(['results', 'tips', 'matches', 'sample'])(
    'reads rows from `%s` instead of reporting them missing',
    async (key) => {
      // This is the whole fix: a 200 under an unprobed key used to look exactly
      // like an outage, so the page said "unavailable" forever.
      fetchSupabaseApi.mockResolvedValue({ [key]: [SETTLED] });
      const result = await getBetigoloHistory({ fallbackToDemo: false });
      expect(result.error).toBeNull();
      expect(result.data).toHaveLength(1);
    },
  );

  it('reads rows from a nested envelope', async () => {
    fetchSupabaseApi.mockResolvedValue({ data: { history: [SETTLED] } });
    const result = await getBetigoloHistory({ fallbackToDemo: false });
    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(1);
  });
});

describe('isSettledBetigoloRow', () => {
  it('trusts an explicit verdict', () => {
    expect(isSettledBetigoloRow({ tip_successful: true })).toBe(true);
    expect(isSettledBetigoloRow({ tipSuccessful: false })).toBe(true);
    expect(isSettledBetigoloRow({ tip_profit: 0.8 })).toBe(true);
  });

  it('trusts a real scoreline', () => {
    expect(isSettledBetigoloRow({ home_score: 1, away_score: 0 })).toBe(true);
    expect(isSettledBetigoloRow({ homeScore: 0, awayScore: 0 })).toBe(true);
  });

  it('trusts a result string', () => {
    expect(isSettledBetigoloRow({ result: '2 - 1' })).toBe(true);
    expect(isSettledBetigoloRow({ result: 'win' })).toBe(true);
    expect(isSettledBetigoloRow({ result: 'home' })).toBe(true);
  });

  it('rejects a row that records nothing', () => {
    expect(isSettledBetigoloRow({ home_team: 'A', away_team: 'B' })).toBe(false);
    expect(isSettledBetigoloRow({ home_team: 'A', away_team: 'B', result: '' })).toBe(false);
    expect(isSettledBetigoloRow({ home_team: 'A', away_team: 'B', result: 'pending' })).toBe(false);
  });

  it('rejects a half-recorded score', () => {
    // `away_score: undefined` must not read as 0 — that is the 0-0 that the
    // normalizer turns into a win.
    expect(isSettledBetigoloRow({ home_score: 2, away_score: undefined })).toBe(false);
  });

  it('exposes the trap it guards against', () => {
    const unscored: BetigoloResult = { home_team: 'A', away_team: 'B' };
    const n = normalizeBetigoloResult(unscored, 0);
    // The normalizer cannot leave `outcome` blank, so it reports a win…
    expect(n.outcome).toBe('win');
    // …and that verdict is what the table must not count.
    expect(n.settled).toBe(false);
  });

  it('marks a row it can actually grade', () => {
    expect(normalizeBetigoloResult(SETTLED, 0).settled).toBe(true);
  });
});

describe('undecided rows never reach a published record', () => {
  it('drops them from the results table', () => {
    expect(betigoloHistoryToHistoryTips([{ home_team: 'A', away_team: 'B' }])).toEqual([]);
  });

  it('keeps the settled rows beside them', () => {
    const rows = betigoloHistoryToHistoryTips([
      { home_team: 'A', away_team: 'B' },
      SETTLED,
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('won');
  });
});

/**
 * The shape the live feed actually returns, captured from
 * `betigolo-tips.p.rapidapi.com/premium/history` on 2026-10-29.
 *
 * Every row was a bare-array element carrying `tip` (not `prediction`),
 * `match_dat` (not `date`), `tip_odd`/`fair_odd` (no `odds`), no `id`, and a
 * `result` of `"0-0 (0-0)"` — full time plus half time in parentheses. Pinned
 * here so a future "tidy up" of the normalizer does not quietly lose any of it.
 */
const LIVE_ROW: BetigoloResult = {
  match_dat: '2026-10-29 15:30:00',
  sport: 'Football',
  country: 'Iraq',
  league: 'Iraq Iraq Stars League',
  home_team: 'Quwa Al Jawiya',
  away_team: 'Minaa Basra',
  tip: 'Home Wins FT',
  fair_odd: 1.61,
  tip_odd: 2.01,
  result: '0-0 (0-0)',
  tip_successful: false,
  tip_profit: -1,
};

describe('the live history payload', () => {
  it('is read without falling back to placeholder names', () => {
    const n = normalizeBetigoloResult(LIVE_ROW, 0);
    expect(n.homeTeam).toBe('Quwa Al Jawiya');
    expect(n.awayTeam).toBe('Minaa Basra');
    expect(n.prediction).toBe('Home Wins FT');
    expect(n.league).toBe('Iraq Iraq Stars League');
    expect(n.country).toBe('Iraq');
  });

  it('prices the pick from tip_odd', () => {
    const n = normalizeBetigoloResult(LIVE_ROW, 0);
    expect(n.odds).toContain('2.01');
  });

  it('takes the verdict from tip_successful, not the scoreline', () => {
    const n = normalizeBetigoloResult(LIVE_ROW, 0);
    expect(n.outcome).toBe('loss');
    expect(n.profitNum).toBe(-1);
    expect(n.settled).toBe(true);
  });

  it('parses the "FT (HT)" score format', () => {
    const n = normalizeBetigoloResult({ ...LIVE_ROW, result: '3-2 (3-0)', tip_successful: true, tip_profit: 2.15 }, 0);
    expect(n.homeScore).toBe(3);
    expect(n.awayScore).toBe(2);
    expect(n.outcome).toBe('win');
  });

  it('still recognises settlement when only the FT (HT) result is present', () => {
    // No `tip_successful`, no `tip_profit` — the scoreline has to carry it, and
    // the parenthesised half-time score must not defeat the match.
    const { tip_successful, tip_profit, ...scored } = LIVE_ROW;
    expect(isSettledBetigoloRow({ ...scored, result: '0-0 (0-0)' })).toBe(true);
    expect(isSettledBetigoloRow({ ...scored, result: '2-1 (1-0)' })).toBe(true);
  });

  it('dates a row from match_dat', () => {
    const [row] = betigoloHistoryToHistoryTips([LIVE_ROW]);
    expect(Number.isNaN(new Date(row.createdAt).getTime())).toBe(false);
    expect(new Date(row.createdAt).getTime()).toBe(new Date('2026-10-29 15:30:00').getTime());
  });

  it('reads a bare array, which is what the endpoint returns', async () => {
    fetchSupabaseApi.mockResolvedValue([LIVE_ROW]);
    const result = await getBetigoloHistory({ fallbackToDemo: false });
    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(1);
    expect(betigoloHistoryToHistoryTips(result.data!)[0].status).toBe('lost');
  });
});
