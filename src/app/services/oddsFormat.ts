/**
 * Line formatting for point-based sportsbook markets — spread handicaps and
 * over/under totals.
 *
 * Shared by the match-centre odds panel and the match-list rows so the same
 * market can never be labelled two different ways in one session.
 */

/**
 * Handicap label: signed, because the sign *is* the information (`-3.5` is the
 * favourite, `+3.5` the dog). Drops a trailing `.0`.
 */
export function formatPoint(line: number): string {
  const value = Math.abs(line) % 1 === 0 ? Math.abs(line).toFixed(0) : Math.abs(line).toFixed(1);
  if (line > 0) return `+${value}`;
  if (line < 0) return `-${value}`;
  return value;
}

/**
 * Totals label: unsigned. An over/under line is a magnitude, not a handicap, so
 * "O +44.5" would read as if 44.5 were something a side had to overcome.
 */
export function formatLine(line: number): string {
  const magnitude = Math.abs(line);
  return magnitude % 1 === 0 ? magnitude.toFixed(0) : magnitude.toFixed(1);
}
