/**
 * Relative time labels for the feed freshness indicators ("Updated 4 min
 * ago"). Shared by the match browser's strip and the news rail so both read
 * the same way, and unit-testable without rendering.
 */
export function relativeUpdated(at: number, now: number = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}
