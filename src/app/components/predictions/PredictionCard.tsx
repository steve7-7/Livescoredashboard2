import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Prediction } from '../../data/mockData';
import { format } from 'date-fns';
import {
  Lock,
  LockOpen,
  Info,
  Bookmark,
  ChevronRight,
  Check,
  X,
  Clock,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSavedPredictions } from '../../hooks/useSavedPredictions';
import { useEspnSecondOpinion, type SecondOpinionView } from '../../hooks/useEspnSecondOpinion';
import { formatOdds } from '../../utils/formatOdds';
import { relativeKickoffLabel } from '../../services/matchTime';
import {
  confidenceBand,
  confidenceBandLabel,
  type ConfidenceBand,
  impliedProbability,
  marketLabel,
  valueEdgeLabel,
  valueEdgePoints,
} from '../../utils/predictionMetrics';
import { SharePredictionButton } from './SharePredictionButton';

interface PredictionCardProps {
  prediction: Prediction;
  onUpgrade: () => void;
  forceLocked?: boolean;
  onSaveToggle?: (predictionId: string, isSaved: boolean) => void;
  /** Set when the card was opened from a shared `?match=` link. */
  highlighted?: boolean;
}

function teamInitial(name: string) {
  return (name || '?').trim().charAt(0).toUpperCase();
}

/**
 * Minutes-to-kick-off, re-read once a minute while the card is mounted.
 *
 * Only future kick-offs render: `relativeKickoffLabel` answers "Kicking off"
 * for anything already started, and a countdown that says that next to a
 * finished result would be worse than no countdown at all.
 */
function KickoffCountdown({ iso }: { iso: string }) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const label = relativeKickoffLabel(iso, nowMs);
  if (!label || !label.startsWith('in ')) return null;

  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-medium text-accent">
      <Clock className="h-3 w-3" aria-hidden="true" />
      {label}
    </span>
  );
}

/** Meter fill per band — success for a strong pick, accent for fair, premium for cautious. */
const METER_FILL: Record<ConfidenceBand, string> = {
  strong: 'bg-accent-success',
  fair: 'bg-accent',
  cautious: 'bg-premium',
};

function SecondOpinionStrip({
  opinion,
  homeTeam,
  awayTeam,
}: {
  opinion: SecondOpinionView;
  homeTeam: string;
  awayTeam: string;
}) {
  const segments = [
    { label: homeTeam, value: opinion.home },
    { label: 'Draw', value: opinion.draw },
    { label: awayTeam, value: opinion.away },
  ].filter((s): s is { label: string; value: number } => s.value != null);
  return (
    <div className="rounded-md border border-border bg-surface px-3 py-2">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span className="min-w-0 truncate text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {opinion.source === 'predictor' ? 'ESPN Predictor' : 'ESPN win probability'}
        </span>
        {opinion.agrees === true ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-accent-success/40 bg-accent-success/15 px-1.5 py-0.5 text-[11px] font-bold text-accent-success">
            <Check className="h-3 w-3" aria-hidden="true" /> Agrees with pick
          </span>
        ) : opinion.agrees === false ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-premium/40 bg-premium/15 px-1.5 py-0.5 text-[11px] font-bold text-premium">
            <X className="h-3 w-3" aria-hidden="true" /> Differs from pick
          </span>
        ) : null}
      </div>
      <p className="mt-1 break-words text-sm tabular-nums text-foreground">
        {segments.map((s) => `${s.label} ${s.value}%`).join(' · ')}
      </p>
    </div>
  );
}

export function PredictionCard({
  prediction,
  onUpgrade,
  forceLocked = false,
  onSaveToggle,
  highlighted = false,
}: PredictionCardProps) {
  const { user } = useAuth();
  const { isSaved, toggleSaved } = useSavedPredictions();
  const navigate = useNavigate();
  const cardRef = useRef<HTMLElement | null>(null);
  const pickLocked = forceLocked;
  const saved = isSaved(prediction.id);
  const oddsLabel = formatOdds(prediction.odds, prediction.pickCode || prediction.prediction);
  // Two numbers the card can derive instead of storing: what the price implies
  // and how far the model sits from it. Both come from values already on the
  // card, so neither can drift from a feed.
  const confidenceValue = Number(prediction.confidence);
  const confidencePct = Number.isFinite(confidenceValue)
    ? Math.max(0, Math.min(100, Math.round(confidenceValue)))
    : 0;
  const band = confidenceBand(prediction.confidence);
  const implied = impliedProbability(oddsLabel === '—' ? null : oddsLabel);
  const edge = valueEdgeLabel(valueEdgePoints(prediction.confidence, implied));
  const market = marketLabel(prediction.pickCode, prediction.prediction);
  // Disabled on locked cards: a visible ESPN read would leak the pick's direction.
  const { status: secondOpinionStatus, opinion: secondOpinion } = useEspnSecondOpinion(prediction, {
    enabled: !pickLocked,
  });

  const handleBookmarkClick = async () => {
    if (!user) {
      onUpgrade();
      return;
    }
    await toggleSaved(prediction.id);
    onSaveToggle?.(prediction.id, !saved);
  };

  // A shared link lands the visitor on the day's feed — bring their card
  // into view so they don't have to hunt for it.
  useEffect(() => {
    if (!highlighted) return;
    cardRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }, [highlighted]);

  return (
    <article
      ref={cardRef}
      data-prediction-id={prediction.id}
      className={`flex h-full min-w-0 flex-col overflow-hidden rounded-lg border bg-card transition-colors hover:border-accent/40 ${
        highlighted ? 'border-accent ring-1 ring-accent' : 'border-border'
      }`}
    >
      <div className="flex h-full min-w-0 flex-col p-4 sm:p-5">
        <div className="mb-4 flex min-w-0 items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {prediction.leagueLogo ? (
                <img decoding="async"
                  src={prediction.leagueLogo}
                  alt=""
                  loading="lazy"
                  className="h-4 w-4 shrink-0 object-contain"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              ) : null}
              {prediction.leagueFlag ? (
                <img decoding="async"
                  src={prediction.leagueFlag}
                  alt=""
                  loading="lazy"
                  className="h-3 w-4 shrink-0 rounded-[2px] object-cover"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              ) : null}
              <span className="truncate">{prediction.league}</span>
            </span>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-foreground/80">
              <span>{format(new Date(prediction.date), 'MMM d, HH:mm')}</span>
              <KickoffCountdown iso={prediction.date} />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <SharePredictionButton prediction={prediction} locked={pickLocked} odds={oddsLabel} />
            {user && (
              <button
                type="button"
                onClick={handleBookmarkClick}
                aria-label={saved ? 'Remove bookmark' : 'Save prediction'}
                className="rounded-md p-1.5 text-muted-foreground hover:bg-surface-raised hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <Bookmark className={`h-4 w-4 ${saved ? 'fill-premium text-premium' : ''}`} />
              </button>
            )}
            {pickLocked ? (
              <span className="inline-flex items-center gap-1 rounded-md border border-premium/40 bg-premium/15 px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-premium">
                <Lock className="h-3 w-3" /> Pending
              </span>
            ) : prediction.result || prediction.status ? (
              <span className="inline-flex items-center gap-1 rounded-md border border-accent-success/40 bg-accent-success/15 px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-accent-success">
                <LockOpen className="h-3 w-3" /> Finished
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/15 px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-accent">
                Open
              </span>
            )}
          </div>
        </div>

        <div className="mb-6 grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2 sm:gap-3">
          <div className="flex min-w-0 flex-col items-center">
            {prediction.homeLogo ? (
              <img loading="lazy" decoding="async"
                src={prediction.homeLogo}
                alt=""
                className="mb-2 h-12 w-12 shrink-0 object-contain"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            ) : (
              <div className="mb-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-border bg-surface-raised font-display text-lg font-semibold">
                {teamInitial(prediction.homeTeam)}
              </div>
            )}
            <span className="line-clamp-2 w-full break-words px-1 text-center text-sm font-semibold leading-tight text-foreground">
              {prediction.homeTeam}
            </span>
          </div>
          <div className="self-center font-display text-sm font-semibold text-muted-foreground">VS</div>
          <div className="flex min-w-0 flex-col items-center">
            {prediction.awayLogo ? (
              <img loading="lazy" decoding="async"
                src={prediction.awayLogo}
                alt=""
                className="mb-2 h-12 w-12 shrink-0 object-contain"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            ) : (
              <div className="mb-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-border bg-surface-raised font-display text-lg font-semibold">
                {teamInitial(prediction.awayTeam)}
              </div>
            )}
            <span className="line-clamp-2 w-full break-words px-1 text-center text-sm font-semibold leading-tight text-foreground">
              {prediction.awayTeam}
            </span>
          </div>
        </div>

        <div className="mt-auto space-y-3 border-t border-border pt-4">
          {pickLocked ? (
            <div className="rounded-lg border border-dashed border-border bg-surface px-3 py-3 text-center">
              <p className="mb-2 text-sm font-medium text-muted-foreground">
                Selection locked until kick-off
              </p>
              <button
                type="button"
                onClick={onUpgrade}
                className="rounded-lg bg-premium px-4 py-2 text-sm font-semibold text-background hover:opacity-90"
              >
                Unlock pick
              </button>
            </div>
          ) : (
            <div className="flex min-w-0 items-center justify-between gap-3 rounded-md border border-accent/30 bg-accent/10 px-3 py-2">
              <span className="shrink-0 text-sm font-medium text-muted-foreground">
                {/* The market name doubles as the heading — unless it is the
                    pick itself ("Both teams to score"), which would just repeat
                    the line beside it. */}
                {market && market.toLowerCase() !== prediction.prediction.trim().toLowerCase()
                  ? market
                  : 'Pick'}
              </span>
              <span className="min-w-0 break-words text-right text-sm font-bold text-accent">
                {prediction.prediction}
                {prediction.pickCode ? (
                  <span className="ml-1.5 text-[11px] font-semibold text-muted-foreground">
                    ({prediction.pickCode})
                  </span>
                ) : null}
              </span>
            </div>
          )}

          {!pickLocked && secondOpinionStatus === 'ready' && secondOpinion ? (
            <SecondOpinionStrip opinion={secondOpinion} homeTeam={prediction.homeTeam} awayTeam={prediction.awayTeam} />
          ) : null}

          <div className="flex items-center justify-between px-1">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Odds
              </span>
              <p className="font-display text-base font-semibold tabular-nums text-foreground">
                {oddsLabel}
              </p>
            </div>
            {prediction.result ? (
              <div className="text-center">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  FT
                </span>
                <p className="font-display text-base font-semibold tabular-nums text-foreground">
                  {prediction.result}
                </p>
              </div>
            ) : null}
            <div className="text-right">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Confidence
              </span>
              <p className="text-sm font-semibold tabular-nums text-accent-success">
                {confidencePct}% · {confidenceBandLabel(band)}
              </p>
            </div>
          </div>

          {/* The model's read against the price. The meter shows the number;
              the line under it says what the market makes of the same event,
              and only speaks up when the gap is bigger than noise. */}
          <div className="px-1">
            <div
              role="meter"
              aria-label="Model confidence"
              aria-valuenow={confidencePct}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-1.5 w-full overflow-hidden rounded-full bg-surface-raised"
            >
              <div
                className={`h-full rounded-full transition-[width] duration-300 ${METER_FILL[band]}`}
                style={{ width: `${confidencePct}%` }}
              />
            </div>
            <div className="mt-1.5 flex min-w-0 items-center justify-between gap-2 text-[11px]">
              <span className="truncate text-muted-foreground">
                {implied != null ? `Price implies ${implied}%` : 'No market price'}
              </span>
              {edge ? (
                <span
                  className={`inline-flex shrink-0 items-center gap-1 font-semibold tabular-nums ${
                    edge.above ? 'text-accent-success' : 'text-muted-foreground'
                  }`}
                >
                  {edge.above ? (
                    <TrendingUp className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <TrendingDown className="h-3 w-3" aria-hidden="true" />
                  )}
                  {edge.text}
                </span>
              ) : null}
            </div>
          </div>

          {!pickLocked && prediction.rationale && (
            <div className="flex min-w-0 items-start gap-2 rounded-md border border-border bg-surface p-2 text-xs text-muted-foreground">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
              <p>{prediction.rationale}</p>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              const params = new URLSearchParams({
                home_team: prediction.homeTeam,
                away_team: prediction.awayTeam,
                league: prediction.league,
                sport: 'football',
                tip: prediction.prediction,
                confidence: String(prediction.confidence),
                is_premium: String(prediction.isPremium),
                match_date: prediction.date,
              });
              navigate(`/predictions/match-details?${params.toString()}`);
            }}
            className="flex w-full items-center justify-center gap-1 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-surface-raised hover:text-accent"
          >
            View match details
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </article>
  );
}
