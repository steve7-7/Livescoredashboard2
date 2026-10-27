// The "this was taken at…" line both build-time snapshots carry.
//
// `/nba-scores` and `/nfl-scores` each prerender a small block of real fixtures
// so the document Google receives is not just prose. Neither block may ever
// read as live scores, so both stamp themselves with the instant the build took
// the data. That line is the same sentence on both pages — this is where its
// date formatting lives, so the two can never drift into different formats
// (one "28 October 2026", the other "2026-10-28").
//
// Kept in its own module rather than in either snapshot file: the two are
// peers, and one importing the other just for a date formatter would be a
// dependency that means nothing.

export interface StampedSnapshot {
  /** ISO instant the snapshot was taken (build time), not a game time. */
  builtAt: string;
}

/** "Thursday, 8 October 2026 at 14:03 UTC" — the moment the snapshot was taken. */
export function snapshotStamp(snapshot: StampedSnapshot): string {
  const date = new Date(snapshot.builtAt);
  if (Number.isNaN(date.getTime())) return 'build time';
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  return `${day} at ${time} UTC`;
}

export default snapshotStamp;
