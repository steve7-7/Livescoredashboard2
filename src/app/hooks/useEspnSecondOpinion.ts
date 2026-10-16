import { useEffect, useState } from 'react';
import {
  compareOpinion,
  fetchEspnSecondOpinion,
  resolvePickOutcome,
  type EspnSecondOpinion,
  type OpinionOutcome,
} from '../services/espnSecondOpinion';
import { isFinishedPrediction } from '../utils/predictionStatus';

export interface SecondOpinionInput {
  homeTeam: string;
  awayTeam: string;
  league: string;
  /** Kickoff instant, ISO. */
  date: string;
  /** Published pick label, e.g. "Arsenal win". */
  prediction: string;
  pickCode?: string;
  result?: string;
  status?: string;
}

export interface SecondOpinionView extends EspnSecondOpinion {
  /** Which 1X2 outcome the published pick backs (null for multi-outcome markets). */
  outcome: OpinionOutcome | null;
  /** Do ESPN and the pick back the same side (null when either side is unclear). */
  agrees: boolean | null;
}

export type SecondOpinionStatus = 'loading' | 'ready' | 'unavailable';

/**
 * Fixtures further out than this are not on ESPN's boards yet — skip the
 * lookup instead of burning three scoreboard reads per card.
 */
const MAX_AHEAD_MS = 7 * 86_400_000;
/** Live/final win probabilities are not a pre-match opinion. Small clock grace. */
const KICKOFF_GRACE_MS = 5 * 60_000;

/**
 * ESPN's read on one prediction, compared with the published pick. Resolves
 * `unavailable` (never an error) for finished fixtures, post-kickoff
 * fixtures, far-future fixtures, and anything ESPN has no read for — the
 * card renders the strip only when `ready`.
 */
export function useEspnSecondOpinion(
  input: SecondOpinionInput | null,
  opts: { enabled?: boolean } = {},
): { status: SecondOpinionStatus; opinion: SecondOpinionView | null } {
  const [status, setStatus] = useState<SecondOpinionStatus>('loading');
  const [opinion, setOpinion] = useState<SecondOpinionView | null>(null);
  const enabled = opts.enabled ?? true;

  const homeTeam = input?.homeTeam ?? '';
  const awayTeam = input?.awayTeam ?? '';
  const league = input?.league ?? '';
  const date = input?.date ?? '';
  const prediction = input?.prediction ?? '';
  const pickCode = input?.pickCode;
  const result = input?.result;
  const statusText = input?.status;

  useEffect(() => {
    if (!input || !enabled || isFinishedPrediction({ result: result ?? null, status: statusText })) {
      setStatus('unavailable');
      setOpinion(null);
      return;
    }
    const kickoffMs = new Date(date).getTime();
    const now = Date.now();
    if (!Number.isFinite(kickoffMs) || kickoffMs < now - KICKOFF_GRACE_MS || kickoffMs > now + MAX_AHEAD_MS) {
      setStatus('unavailable');
      setOpinion(null);
      return;
    }
    let cancelled = false;
    setStatus('loading');
    setOpinion(null);
    void fetchEspnSecondOpinion({ homeTeam, awayTeam, league, date }).then((espn) => {
      if (cancelled) return;
      if (!espn) {
        setStatus('unavailable');
        return;
      }
      const outcome = resolvePickOutcome(pickCode, prediction, homeTeam, awayTeam);
      setOpinion({ ...espn, outcome, agrees: compareOpinion(espn, outcome) });
      setStatus('ready');
    });
    return () => {
      cancelled = true;
    };
    // Primitive deps — the prediction object identity changes when artwork
    // enrichment lands, which must not refetch the opinion.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeTeam, awayTeam, league, date, prediction, pickCode, result, statusText, enabled]);

  return { status, opinion };
}
