import { useEffect, useState } from 'react';
import { getBetigoloHistory, normalizeBetigoloResult } from '@/app/services/betigoloApi';
import { getPredictions, normalizeApiPrediction } from '@/app/services/footballApi';
import { isPendingPrediction } from '@/app/utils/predictionStatus';
import type { Prediction } from '@/app/data/mockData';

export type SettledPrediction = ReturnType<typeof normalizeBetigoloResult>;
export type OpenPick = Prediction & { pickCode?: string; source?: 'mock' | 'live-api' };

export interface SettledRecord {
  wins: number;
  losses: number;
}

export interface PredictionPulseFeed {
  /** Settled winning rows, feed order, capped at `maxWins`. */
  wins: SettledPrediction[];
  /** The record over the FULL settled feed — null when the feed is a stand-in. */
  record: SettledRecord | null;
  /** Today's pending picks, capped at `maxToday`. */
  todayPicks: OpenPick[];
  /** How many pending picks the feed carries in total (uncapped). */
  openPicksCount: number;
  ready: boolean;
}

/**
 * The settled record and today's open picks, fetched once for whoever shows
 * the prediction pulse (the ticker strip and the dashboard rail). Honesty is
 * shared here so it can't drift: demo/placeholder history always arrives
 * with an error and is never turned into a record — `record` and `wins` stay
 * empty instead. The picks feed has no demo fallback, so its counts are
 * always real.
 */
export function usePredictionPulse(options?: {
  maxWins?: number;
  maxToday?: number;
}): PredictionPulseFeed {
  const maxWins = options?.maxWins ?? 4;
  const maxToday = options?.maxToday ?? 8;
  const [wins, setWins] = useState<SettledPrediction[]>([]);
  const [record, setRecord] = useState<SettledRecord | null>(null);
  const [todayPicks, setTodayPicks] = useState<OpenPick[]>([]);
  const [openPicksCount, setOpenPicksCount] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [history, picks] = await Promise.allSettled([
        getBetigoloHistory(),
        getPredictions(),
      ]);
      if (!alive) return;

      if (history.status === 'fulfilled') {
        const { data, error } = history.value;
        // Demo/placeholder rows are not a record — keep the wins side quiet.
        if (!error && data) {
          const settled = data
            .map((row, index) => normalizeBetigoloResult(row, index))
            .filter((row) => row.outcome === 'win' || row.outcome === 'loss');
          setRecord({
            wins: settled.filter((row) => row.outcome === 'win').length,
            losses: settled.filter((row) => row.outcome === 'loss').length,
          });
          setWins(settled.filter((row) => row.outcome === 'win').slice(0, maxWins));
        }
      }

      if (picks.status === 'fulfilled') {
        const { data } = picks.value;
        if (data && data.length > 0) {
          const pending = data
            .map((row, index) => normalizeApiPrediction(row, index) as OpenPick)
            .filter((row) => isPendingPrediction(row));
          setOpenPicksCount(pending.length);
          setTodayPicks(pending.slice(0, maxToday));
        }
      }

      setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, [maxWins, maxToday]);

  return { wins, record, todayPicks, openPicksCount, ready };
}

export default usePredictionPulse;
