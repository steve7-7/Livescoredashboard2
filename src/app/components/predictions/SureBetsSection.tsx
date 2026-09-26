import { useEffect, useMemo, useState } from 'react';
import { Crown, Loader2 } from 'lucide-react';
import type { Prediction } from '@/app/data/mockData';
import { fetchSupabaseApi } from '@/app/services/supabaseApi';
import { getPredictions, normalizeApiPrediction, type ApiPrediction } from '@/app/services/footballApi';
import { attachPredictionAssets } from '@/app/services/espnPredictionAssets';
import { guessLeagueRef } from '@/app/services/espnLeagueMeta';
import { PredictionCard } from './PredictionCard';
import { isPendingPrediction } from '@/app/utils/predictionStatus';

type PredictionT = Prediction & {
  source?: 'mock' | 'live-api';
  federation?: string;
  market?: string;
};

/** One row of the Sure Bets provider — the wire shape the /sureBetsPredictions
 *  edge function returns (same shape the Sure Bets page consumes). */
interface SureBetsRow {
  id: string;
  home_team: string;
  away_team: string;
  date: string;
  date_time: string;
  league: string;
  league_name?: string;
  /** 1X2 code: "1" home, "X" draw, "2" away. */
  prediction: string;
  prediction_odd: number | null;
  prediction_probability: number;
  is_finished: boolean;
  result_score?: string;
  is_prediction_correct?: boolean;
}

interface SureBetsPayload {
  pagination?: { no_of_docs_total: number; no_of_docs_in_page: number; page: number };
  matches: SureBetsRow[];
  data?: unknown;
}

/** Same tolerance the Sure Bets page applies: `{pagination, matches}`,
 *  `{data: {…}}`, or a bare array — a shape change degrades to fewer rows. */
function normalizePayload(result: unknown): SureBetsRow[] {
  if (!result) return [];
  let payload: Partial<SureBetsPayload> = result as Partial<SureBetsPayload>;
  if (Array.isArray(result)) return result as SureBetsRow[];
  if (!payload.matches && payload.data) payload = payload.data as Partial<SureBetsPayload>;
  return Array.isArray(payload.matches) ? payload.matches : [];
}

function normalizeLeagueNames(result: unknown): Record<string, string> {
  if (!result || typeof result !== 'object') return {};
  const payload = result as { league?: unknown; data?: unknown };
  const nested = payload.data && typeof payload.data === 'object'
    ? payload.data as { league?: unknown }
    : null;
  const rows = Array.isArray(payload.league)
    ? payload.league
    : Array.isArray(nested?.league)
      ? nested.league
      : Array.isArray(payload.data)
        ? payload.data
        : [];
  const names: Record<string, string> = {};
  rows.forEach((row: any) => {
    if (!row || typeof row !== 'object') return;
    const id = String(row.id ?? row.league_id ?? row.key ?? '').trim();
    const name = String(row.name ?? row.league_name ?? row.displayName ?? '').trim();
    if (id && name) names[id] = name;
  });
  return names;
}

function isLeagueIdentifier(value: string): boolean {
  return /^\d+$/.test(value) || /^[a-z]{2,6}\.\d+$/i.test(value);
}

function resolveLeagueName(row: SureBetsRow, leagueNames: Record<string, string>): string {
  const providedName = String(row.league_name ?? '').trim();
  const leagueId = String(row.league ?? '').trim();
  const mappedName = leagueNames[leagueId] || leagueNames[providedName] || '';
  const candidate = [providedName, mappedName, leagueId].find((value) => value && !isLeagueIdentifier(value));
  if (candidate) return guessLeagueRef(candidate)?.label || candidate;

  const knownRef = [providedName, mappedName, leagueId]
    .map((value) => value && guessLeagueRef(value))
    .find(Boolean);
  return knownRef?.label || (leagueId ? 'League name unavailable' : 'Football');
}

/** Project a sure-bets row onto the shared ApiPrediction shape so the same
 *  normalizer (1X2 labels, odds, confidence clamp) both feeds already use. */
function toApiPrediction(row: SureBetsRow, leagueNames: Record<string, string>): ApiPrediction {
  const leagueName = resolveLeagueName(row, leagueNames);
  return {
    id: row.id,
    home_team: row.home_team,
    away_team: row.away_team,
    competition_name: leagueName,
    league: leagueName,
    start_date: row.date_time || row.date,
    prediction: row.prediction,
    odds: row.prediction_odd,
    probability: row.prediction_probability,
    status: row.is_finished ? 'finished' : 'upcoming',
    result: row.result_score,
  };
}

const teamPair = (home: string, away: string) =>
  `${(home || '').trim().toLowerCase()}|${(away || '').trim().toLowerCase()}`;

const FETCH_TIMEOUT_MS = 10_000;

interface SureBetsSectionProps {
  /** Main list already on screen — sure bets duplicating it are not shown twice. */
  existing: PredictionT[];
  isPremium: boolean;
  onUpgrade: () => void;
  sharedMatchId: string;
  /** Makes the same loaded feed available to the hero without fetching it twice. */
  onPredictionsLoaded?: (predictions: Prediction[]) => void;
}

/**
 * The Sure Bets feed, rendered with the Predictions page's own cards so the
 * premium lock, sharing and asset behaviour stay identical to the rest of the
 * page. Loaded independently (page 1, "today's picks") so the main date/market
 * query never has to wait for it.
 */
export function SureBetsSection({ existing, isPremium, onUpgrade, sharedMatchId, onPredictionsLoaded }: SureBetsSectionProps) {
  const [rows, setRows] = useState<SureBetsRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [leagueNames, setLeagueNames] = useState<Record<string, string>>({});
  const [enrichedFeed, setEnrichedFeed] = useState<{
    source: PredictionT[];
    predictions: PredictionT[];
  } | null>(null);

  useEffect(() => {
    let alive = true;
    void fetchSupabaseApi<unknown>('sureBetsLeagues')
      .then((result) => {
        if (alive) setLeagueNames(normalizeLeagueNames(result));
      })
      .catch(() => {
        // The pick feed remains useful without this optional ID-to-name map.
      });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const result = await Promise.race([
          fetchSupabaseApi<SureBetsPayload>('sureBetsPredictions', { page: '1' }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Sure Bets feed timed out')), FETCH_TIMEOUT_MS),
          ),
        ]);
        if (!alive) return;
        const matches = normalizePayload(result);
        // A broken provider should degrade to the football-prediction-api
        // backup, exactly like the Sure Bets page does — but only when the
        // main list on this page came up empty, otherwise the backup would
        // just repeat what is already rendered above.
        if (matches.length === 0 && existing.length === 0) {
          try {
            const { data: backup } = await getPredictions();
            if (alive && backup && backup.length > 0) {
              setRows(backup.map((row, index) => ({
                id: String(row.id ?? `surebets-${index}`),
                home_team: String(row.home_team ?? row.home_name ?? 'Home'),
                away_team: String(row.away_team ?? row.away_name ?? 'Away'),
                date: String(row.start_date ?? row.date ?? ''),
                date_time: String(row.start_date ?? row.date ?? ''),
                league: String(row.competition_cluster ?? row.league ?? ''),
                league_name: String(row.competition_name ?? row.league ?? ''),
                prediction: String(row.prediction ?? row.pick ?? ''),
                prediction_odd: typeof row.odds === 'number' ? row.odds : null,
                prediction_probability: 0,
                is_finished: /finished|ft|ended|complete/i.test(String(row.status ?? '')) || Boolean(row.result),
                result_score: String(row.result ?? ''),
              })));
              return;
            }
          } catch {
            // Backup unavailable — stay quiet, the main list still answers.
          }
        }
        if (alive) setRows(matches);
      } catch {
        if (alive) setFailed(true);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [existing.length]);

  const feedPredictions = useMemo<PredictionT[]>(() =>
    (rows ?? []).map((row, index) => normalizeApiPrediction(toApiPrediction(row, leagueNames), index) as PredictionT),
  [rows, leagueNames]);

  useEffect(() => {
    let alive = true;
    const source = feedPredictions;
    if (source.length === 0) {
      setEnrichedFeed({ source, predictions: source });
      return () => { alive = false; };
    }
    void attachPredictionAssets(source).then((predictions) => {
      if (alive) setEnrichedFeed({ source, predictions });
    });
    return () => { alive = false; };
  }, [feedPredictions]);

  const heroPredictions = enrichedFeed?.source === feedPredictions
    ? enrichedFeed.predictions
    : feedPredictions;
  const visible = useMemo(() => {
    const seen = new Set(existing.map((prediction) => teamPair(prediction.homeTeam, prediction.awayTeam)));
    return heroPredictions.filter((prediction) => !seen.has(teamPair(prediction.homeTeam, prediction.awayTeam)));
  }, [heroPredictions, existing]);

  useEffect(() => {
    if (!loading) onPredictionsLoaded?.(heroPredictions);
  }, [loading, heroPredictions, onPredictionsLoaded]);

  if (!loading && (visible.length === 0 || failed)) {
    // Quiet by design: the Sure Bets feed is a supplement to the main list,
    // so an empty or broken feed must not paint an alarming banner here.
    return null;
  }

  return (
    <section aria-labelledby="sure-bets-heading" className="space-y-4">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400/20 to-amber-500/10 text-amber-300">
          <Crown className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <h2 id="sure-bets-heading" className="font-display text-xl font-semibold uppercase tracking-wide text-foreground">
            Sure bets
          </h2>
          <p className="text-xs text-text-secondary">
            High-confidence picks from the Sure Bets feed — already-listed matches are shown once.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex h-56 items-center justify-center rounded-lg border border-border bg-card">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden="true" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {visible.map((pred, idx) => (
            <PredictionCard
              key={`${pred.id}-${idx}`}
              prediction={pred}
              forceLocked={!isPremium && isPendingPrediction(pred)}
              onUpgrade={onUpgrade}
              highlighted={!!sharedMatchId && pred.id === sharedMatchId}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export default SureBetsSection;
