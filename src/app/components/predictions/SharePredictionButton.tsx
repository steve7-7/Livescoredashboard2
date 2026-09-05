import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Share2 } from 'lucide-react';
import {
  buildPredictionShareText,
  buildPredictionShareTitle,
  buildPredictionShareUrl,
  copyToClipboard,
  type ShareablePrediction,
} from '../../utils/predictionShare';

type ShareStatus = 'idle' | 'shared' | 'copied' | 'error';

interface SharePredictionButtonProps {
  prediction: ShareablePrediction;
  /** Locked picks are shared without revealing the selection. */
  locked?: boolean;
  /** Pre-formatted odds (the string the card already shows), e.g. "1.85". */
  odds?: string;
  className?: string;
  onShared?: (predictionId: string) => void;
}

const FEEDBACK_MS = 2000;

const LABELS: Record<ShareStatus, string> = {
  idle: 'Share prediction',
  shared: 'Prediction shared',
  copied: 'Prediction link copied',
  error: 'Could not copy prediction link',
};

/** The user closing the OS share sheet is not a failure — stay quiet. */
function isDismissed(err: unknown): boolean {
  return (err as { name?: string } | null)?.name === 'AbortError';
}

/**
 * Share a prediction: native share sheet on devices that have one, otherwise
 * copy the deep link and confirm with a check mark.
 */
export function SharePredictionButton({
  prediction,
  locked = false,
  odds,
  className,
  onShared,
}: SharePredictionButtonProps) {
  const [status, setStatus] = useState<ShareStatus>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const flash = (next: ShareStatus) => {
    setStatus(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setStatus('idle'), FEEDBACK_MS);
  };

  const handleShare = async () => {
    const shareData = {
      title: buildPredictionShareTitle(prediction),
      text: buildPredictionShareText(prediction, { locked, odds }),
      url: buildPredictionShareUrl(prediction),
    };

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share(shareData);
        flash('shared');
        onShared?.(prediction.id);
        return;
      } catch (err) {
        if (isDismissed(err)) return;
        // share failed (e.g. blocked without a user gesture) — copy instead
      }
    }

    const copied = await copyToClipboard(shareData.url);
    flash(copied ? 'copied' : 'error');
    if (copied) onShared?.(prediction.id);
  };

  const Icon = status === 'error' ? AlertCircle : status === 'idle' ? Share2 : Check;

  return (
    <button
      type="button"
      onClick={handleShare}
      aria-label={LABELS[status]}
      title={LABELS[status]}
      className={`rounded-md p-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        status === 'error'
          ? 'text-premium hover:bg-surface-raised'
          : status === 'idle'
            ? 'text-muted-foreground hover:bg-surface-raised hover:text-foreground'
            : 'text-accent-success'
      } ${className || ''}`.trim()}
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}
