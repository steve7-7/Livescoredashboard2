import { Prediction } from '../../data/mockData';
import { format } from 'date-fns';
import { Lock, LockOpen, Info, Bookmark } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSavedPredictions } from '../../hooks/useSavedPredictions';
import { formatOdds } from '../../utils/formatOdds';

interface PredictionCardProps {
  prediction: Prediction;
  onUpgrade: () => void;
  forceLocked?: boolean;
  onSaveToggle?: (predictionId: string, isSaved: boolean) => void;
}

function teamInitial(name: string) {
  return (name || '?').trim().charAt(0).toUpperCase();
}

export function PredictionCard({ prediction, onUpgrade, forceLocked = false, onSaveToggle }: PredictionCardProps) {
  const { user } = useAuth();
  const { isSaved, toggleSaved } = useSavedPredictions();
  const isLocked = forceLocked || (prediction.isPremium && user?.plan !== 'premium');
  const saved = isSaved(prediction.id);

  const handleBookmarkClick = async () => {
    if (!user) {
      onUpgrade();
      return;
    }
    await toggleSaved(prediction.id);
    onSaveToggle?.(prediction.id, !saved);
  };

  return (
    <article className="flex h-full flex-col overflow-hidden rounded-lg border border-border bg-card transition-colors hover:border-accent/40">
      <div className="flex h-full flex-col p-5">
        <div className="mb-4 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {prediction.league}
            </span>
            <div className="mt-0.5 text-sm text-foreground/80">
              {format(new Date(prediction.date), 'MMM d, HH:mm')}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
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
            {isLocked || prediction.isPremium ? (
              <span className="inline-flex items-center gap-1 rounded-md border border-premium/40 bg-premium/15 px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-premium">
                <Lock className="h-3 w-3" /> Premium
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-md border border-accent-success/40 bg-accent-success/15 px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-accent-success">
                <LockOpen className="h-3 w-3" /> Free
              </span>
            )}
          </div>
        </div>

        <div className="mb-6 flex items-center justify-between gap-3">
          <div className="flex flex-1 flex-col items-center">
            {prediction.homeLogo ? (
              <img
                src={prediction.homeLogo}
                alt=""
                className="mb-2 h-12 w-12 object-contain"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            ) : (
              <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-full border border-border bg-surface-raised font-display text-lg font-semibold">
                {teamInitial(prediction.homeTeam)}
              </div>
            )}
            <span className="text-center text-sm font-semibold leading-tight text-foreground">
              {prediction.homeTeam}
            </span>
          </div>
          <div className="font-display text-sm font-semibold text-muted-foreground">VS</div>
          <div className="flex flex-1 flex-col items-center">
            {prediction.awayLogo ? (
              <img
                src={prediction.awayLogo}
                alt=""
                className="mb-2 h-12 w-12 object-contain"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            ) : (
              <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-full border border-border bg-surface-raised font-display text-lg font-semibold">
                {teamInitial(prediction.awayTeam)}
              </div>
            )}
            <span className="text-center text-sm font-semibold leading-tight text-foreground">
              {prediction.awayTeam}
            </span>
          </div>
        </div>

        <div className="mt-auto border-t border-border pt-4">
          {isLocked ? (
            <div className="rounded-lg border border-dashed border-border bg-surface p-4 text-center">
              <Lock className="mx-auto mb-2 h-6 w-6 text-premium" />
              <p className="mb-3 text-sm text-muted-foreground">
                {forceLocked
                  ? 'Upcoming picks are available to Premium members'
                  : 'Unlock this high-confidence prediction'}
              </p>
              <button
                type="button"
                onClick={onUpgrade}
                className="w-full rounded-lg bg-premium px-4 py-2 font-semibold text-background hover:opacity-90"
              >
                Upgrade to Premium
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-md border border-accent/30 bg-accent/10 px-3 py-2">
                <span className="text-sm font-medium text-muted-foreground">Pick</span>
                <span className="text-sm font-bold text-accent">{prediction.prediction}</span>
              </div>
              <div className="flex items-center justify-between px-1">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Odds
                  </span>
                  <p className="font-display text-base font-semibold tabular-nums text-foreground">
                    {formatOdds(prediction.odds, prediction.prediction)}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Confidence
                  </span>
                  <p className="text-sm font-semibold tabular-nums text-accent-success">
                    {prediction.confidence}%
                  </p>
                </div>
              </div>
              {prediction.rationale && (
                <div className="flex items-start gap-2 rounded-md border border-border bg-surface p-2 text-xs text-muted-foreground">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                  <p>{prediction.rationale}</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
