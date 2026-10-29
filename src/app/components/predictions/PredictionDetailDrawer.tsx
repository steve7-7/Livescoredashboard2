// The detail behind one prediction, as a drawer over the feed.
//
// This replaces the `/predictions/match-details` page. That page asked the edge
// proxy for a `matchDetails` service the proxy has never routed, so every card
// it opened landed on "Unsupported API service" — the page had no working data
// source at all. Pulling the detail into a drawer instead means it is built
// from what the card already holds: the published pick, its price, the model's
// confidence, and ESPN's own read that the card has already fetched. Nothing
// here issues a request.
//
// Every number is either published by the feed, derived from the price, or
// ESPN's output — and each says which it is. There is no invented head-to-head,
// no form strip this screen cannot source, and no "AI analysis" paragraph.
//
// The open/close contract is `OddsCompareDialog`'s, so the predictions page has
// one modal behaviour rather than two: Escape closes, the page behind stops
// scrolling, focus lands on the close control and returns to the trigger.

import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { format } from 'date-fns';
import { Check, Info, Lock, TrendingDown, TrendingUp, X } from 'lucide-react';
import type { Prediction } from '../../data/mockData';
import type { SecondOpinionStatus, SecondOpinionView } from '../../hooks/useEspnSecondOpinion';
import { formatOdds } from '../../utils/formatOdds';
import {
  confidenceBand,
  confidenceBandLabel,
  impliedProbability,
  marketLabel,
  valueEdgeLabel,
  valueEdgePoints,
  VALUE_EDGE_MIN,
  type ConfidenceBand,
} from '../../utils/predictionMetrics';
import { isFinishedPrediction } from '../../utils/predictionStatus';
import { SharePredictionButton } from './SharePredictionButton';

const METER_FILL: Record<ConfidenceBand, string> = {
  strong: 'bg-accent-success',
  fair: 'bg-accent',
  cautious: 'bg-premium',
};

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section aria-label={label} className="space-y-2">
      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </h4>
      {children}
    </section>
  );
}

function Figure({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface px-2.5 py-2 text-center">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-text-tertiary">{label}</p>
      <p className="text-base font-semibold tabular-nums text-foreground">{value}</p>
      {hint ? <p className="text-[10px] leading-tight text-text-tertiary">{hint}</p> : null}
    </div>
  );
}

export interface PredictionDetailDrawerProps {
  prediction: Prediction;
  /** The pick is withheld until kick-off — hides the selection and the ESPN read. */
  locked: boolean;
  opinion: SecondOpinionView | null;
  opinionStatus: SecondOpinionStatus;
  onClose: () => void;
  onUpgrade: () => void;
}

export function PredictionDetailDrawer({
  prediction,
  locked,
  opinion,
  opinionStatus,
  onClose,
  onUpgrade,
}: PredictionDetailDrawerProps) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const oddsLabel = formatOdds(prediction.odds, prediction.pickCode || prediction.prediction);

  // Same derivation as the card, so the drawer cannot disagree with it.
  const confidenceValue = Number(prediction.confidence);
  const confidencePct = Number.isFinite(confidenceValue)
    ? Math.max(0, Math.min(100, Math.round(confidenceValue)))
    : 0;
  const band = confidenceBand(prediction.confidence);
  const implied = impliedProbability(oddsLabel === '—' ? null : oddsLabel);
  const edge = valueEdgeLabel(valueEdgePoints(prediction.confidence, implied));
  const market = marketLabel(prediction.pickCode, prediction.prediction);
  const finished = isFinishedPrediction(prediction);

  const kickoff = useMemo(() => {
    const date = new Date(prediction.date);
    return Number.isNaN(date.getTime()) ? '' : format(date, 'MMM d, HH:mm');
  }, [prediction.date]);

  // Escape closes, the page behind stops scrolling, and focus goes back to
  // whatever opened this when it closes.
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previous;
      trigger?.focus?.();
    };
  }, [onClose]);

  const opinionSegments = opinion
    ? [
        { key: 'home', label: prediction.homeTeam, value: opinion.home },
        { key: 'draw', label: 'Draw', value: opinion.draw },
        { key: 'away', label: prediction.awayTeam, value: opinion.away },
      ].filter((segment): segment is { key: string; label: string; value: number } => segment.value != null)
    : [];

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center sm:items-stretch sm:justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prediction-detail-heading"
    >
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />

      <div className="relative flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-border bg-card shadow-2xl sm:max-h-none sm:w-full sm:max-w-md sm:rounded-none sm:border-y-0 sm:border-r-0 sm:border-l">
        <div className="flex items-start gap-3 border-b border-border bg-surface px-5 py-4">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {[prediction.league, kickoff].filter(Boolean).join(' · ')}
            </p>
            <h3
              id="prediction-detail-heading"
              className="mt-0.5 break-words font-display text-lg font-semibold leading-tight text-foreground"
            >
              {prediction.homeTeam} <span className="text-text-tertiary">v</span>{' '}
              {prediction.awayTeam}
            </h3>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close match details"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-5">
          {locked ? (
            <div className="rounded-lg border border-dashed border-border bg-surface px-4 py-6 text-center">
              <Lock className="mx-auto mb-2 h-5 w-5 text-premium" aria-hidden="true" />
              <p className="mb-1 text-sm font-semibold text-foreground">
                Selection locked until kick-off
              </p>
              <p className="mb-3 text-xs leading-relaxed text-text-secondary">
                This pick is still pending, so the selection and ESPN&apos;s read stay hidden
                rather than leaking the direction early.
              </p>
              <button
                type="button"
                onClick={onUpgrade}
                className="rounded-lg bg-premium px-4 py-2 text-xs font-semibold text-background hover:opacity-90"
              >
                Unlock pick
              </button>
            </div>
          ) : (
            <>
              <Section label={market ?? 'Pick'}>
                <div className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/10 px-3 py-2">
                  <span className="min-w-0 break-words text-sm font-bold text-accent">
                    {prediction.prediction}
                    {prediction.pickCode ? (
                      <span className="ml-1.5 text-[11px] font-semibold text-muted-foreground">
                        ({prediction.pickCode})
                      </span>
                    ) : null}
                  </span>
                  {finished ? (
                    <span className="shrink-0 rounded-md border border-accent-success/40 bg-accent-success/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent-success">
                      {prediction.status || 'Finished'}
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-md border border-accent/40 bg-accent/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent">
                      Open
                    </span>
                  )}
                </div>
              </Section>

              <Section label="The numbers">
                <div className="grid grid-cols-3 gap-2">
                  <Figure label="Odds" value={oddsLabel} hint={market} />
                  <Figure
                    label="Confidence"
                    value={`${confidencePct}%`}
                    hint={confidenceBandLabel(band)}
                  />
                  <Figure
                    label="Price implies"
                    value={implied != null ? `${implied}%` : '—'}
                    hint="margin included"
                  />
                </div>

                <div
                  role="meter"
                  aria-label="Model confidence"
                  aria-valuenow={confidencePct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="h-1.5 w-full overflow-hidden rounded-full bg-surface-raised"
                >
                  <div
                    className={`h-full rounded-full ${METER_FILL[band]}`}
                    style={{ width: `${confidencePct}%` }}
                  />
                </div>

                <p className="flex items-center gap-1.5 text-[11px] leading-relaxed text-text-secondary">
                  {edge ? (
                    <>
                      {edge.above ? (
                        <TrendingUp className="h-3.5 w-3.5 shrink-0 text-accent-success" aria-hidden="true" />
                      ) : (
                        <TrendingDown className="h-3.5 w-3.5 shrink-0 text-premium" aria-hidden="true" />
                      )}
                      <span>
                        The model sits <span className="font-semibold">{edge.text}</span> — this is
                        confidence minus what the price implies, not a promise.
                      </span>
                    </>
                  ) : (
                    <>
                      <Info className="h-3.5 w-3.5 shrink-0 text-text-tertiary" aria-hidden="true" />
                      <span>
                        The model&apos;s confidence is within {VALUE_EDGE_MIN} points of the price, so
                        there is no edge worth calling out.
                      </span>
                    </>
                  )}
                </p>
              </Section>

              {opinionStatus === 'ready' && opinion && opinionSegments.length > 0 ? (
                <Section label={opinion.source === 'predictor' ? 'ESPN Predictor' : 'ESPN win probability'}>
                  <div className="rounded-lg border border-border bg-surface px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
                        ESPN&apos;s own read
                      </span>
                      {opinion.agrees === true ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-accent-success/40 bg-accent-success/15 px-1.5 py-0.5 text-[10px] font-bold text-accent-success">
                          <Check className="h-3 w-3" aria-hidden="true" /> Agrees with pick
                        </span>
                      ) : opinion.agrees === false ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-premium/40 bg-premium/15 px-1.5 py-0.5 text-[10px] font-bold text-premium">
                          <X className="h-3 w-3" aria-hidden="true" /> Differs from pick
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-2 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${opinionSegments.length}, minmax(0, 1fr))` }}>
                      {opinionSegments.map((segment) => (
                        <div key={segment.key} className="text-center">
                          <p className="truncate text-[10px] uppercase tracking-wide text-text-tertiary">
                            {segment.label}
                          </p>
                          <p className="text-sm font-semibold tabular-nums text-foreground">
                            {segment.value}%
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </Section>
              ) : null}

              {prediction.rationale ? (
                <Section label="Why this pick">
                  <div className="flex items-start gap-2 rounded-lg border border-border bg-surface p-3">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                    <p className="text-xs leading-relaxed text-text-secondary">
                      {prediction.rationale}
                    </p>
                  </div>
                </Section>
              ) : null}

              {finished ? (
                <Section label="Result">
                  <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2 text-sm">
                    <span className="text-text-secondary">Full time</span>
                    <span className="font-semibold tabular-nums text-foreground">
                      {prediction.result ?? prediction.status ?? '—'}
                    </span>
                  </div>
                </Section>
              ) : null}
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border bg-surface px-5 py-3">
          <p className="min-w-0 text-[10px] leading-relaxed text-text-tertiary">
            Informational analysis, not a guarantee. 18+.
          </p>
          <SharePredictionButton
            prediction={prediction}
            locked={locked}
            odds={oddsLabel}
            className="shrink-0"
          />
        </div>
      </div>
    </div>
  );
}

export default PredictionDetailDrawer;
