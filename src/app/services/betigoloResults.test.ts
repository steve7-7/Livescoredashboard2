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
  getBetigoloHistory,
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
