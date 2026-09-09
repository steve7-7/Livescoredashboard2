import { format } from 'date-fns';
import type { Prediction } from '../data/mockData';
import { SITE_URL } from '../../utils/siteUrl';

/**
 * Share plumbing for prediction cards: the deep link, the message body and a
 * clipboard writer that also works outside secure contexts. Kept free of React
 * so the pieces are testable on their own.
 */

/** Live-API predictions carry their market/federation; mock ones don't. */
export type ShareablePrediction = Prediction & { market?: string; federation?: string };

const SITE_NAME = 'ScoreHub';

/** YYYY-MM-DD (UTC) for the API's `iso_date` param, or null when unparseable. */
export function toIsoDate(value: string | Date | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

/**
 * Link a recipient can open: the predictions page pinned to the same day and
 * the same card (`?match=` scrolls it into view and highlights it).
 * Uses the current origin so the link works on previews and localhost too;
 * the canonical site origin is only a fallback for non-browser contexts.
 */
export function buildPredictionShareUrl(prediction: ShareablePrediction): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : SITE_URL;

  const params = new URLSearchParams();
  const isoDate = toIsoDate(prediction.date);
  if (isoDate) params.set('date', isoDate);
  if (prediction.id) params.set('match', prediction.id);
  // Keep the recipient on the same market so the shared pick is the one they
  // see. Federation is deliberately left out: an unfiltered (worldwide) list is
  // a superset, so dropping it can only ever show more matches.
  if (prediction.market && prediction.market !== 'classic') params.set('market', prediction.market);

  const query = params.toString();
  return `${origin}/predictions${query ? `?${query}` : ''}`;
}

/** One-line summary used as the native-share sheet title. */
export function buildPredictionShareTitle(prediction: ShareablePrediction): string {
  return `${prediction.homeTeam} vs ${prediction.awayTeam} — ${SITE_NAME}`;
}

/**
 * Message body. Locked picks are described without revealing the selection, so
 * sharing a premium card never leaks what the user has not paid to see.
 */
export function buildPredictionShareText(
  prediction: ShareablePrediction,
  options: { locked?: boolean; odds?: string } = {}
): string {
  const kickoff = toIsoDate(prediction.date)
    ? format(new Date(prediction.date), 'MMM d, HH:mm')
    : 'date TBC';

  const lines = [
    `${prediction.homeTeam} vs ${prediction.awayTeam} — ${prediction.league}`,
    kickoff,
  ];

  if (options.locked) {
    lines.push('Pick locked until kick-off — see it on ScoreHub.');
  } else {
    const odds = options.odds && options.odds !== '—' ? ` @ ${options.odds}` : '';
    lines.push(`Pick: ${prediction.prediction}${odds} · ${prediction.confidence}% confidence`);
  }

  lines.push(buildPredictionShareUrl(prediction));
  return lines.join('\n');
}

/**
 * Copy text to the clipboard. Falls back to a hidden textarea + execCommand for
 * browsers without the async clipboard API and for plain-HTTP origins. Returns
 * false when nothing worked so the UI can say so instead of failing silently.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // denied or unavailable — try the legacy path below
  }

  try {
    if (typeof document === 'undefined') return false;
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.top = '-1000px';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    let copied = false;
    try {
      copied = typeof document.execCommand === 'function' && document.execCommand('copy');
    } finally {
      field.remove(); // never leave the scratch node in the DOM
    }
    return copied;
  } catch {
    return false;
  }
}
