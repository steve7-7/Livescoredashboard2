/**
 * Structured data for a slate of NFL games.
 *
 * `/nfl-scores` is the page the site earns most search traffic on, and its
 * markup has never said what the page actually shows. A crawler read a title,
 * a description and a list of links; the games — live, finished and upcoming —
 * only appeared once React ran.
 *
 * This module turns a slate into schema.org `SportsEvent` entries inside an
 * `ItemList`, and it is deliberately the *only* builder: the build calls it
 * with the snapshot it just rendered, and the page calls it again with the
 * games a visitor can see. That is what keeps the promise `seoSocial.test.ts`
 * pins — markup must describe content that is on the page, and must not be
 * deleted the moment the app hydrates. Both sides produce the same `@id`s, so
 * the node is replaced by an equivalent one, not removed.
 *
 * It never says more than the caller knows:
 *
 *   • a game with no team names is dropped rather than given placeholders;
 *   • `startDate` is omitted when the instant will not parse, never guessed;
 *   • `eventStatus` is only asserted for a game that has not finished —
 *     schema.org has no "completed" status, so a final carries none.
 */

/** The fields one game must offer to become markup. */
export interface SlateGame {
  /** ESPN event id, when known — the stable half of the `@id`. */
  id?: string | null;
  homeTeam: string;
  awayTeam: string;
  /** ISO kick-off instant. */
  startDate?: string | null;
  state: 'final' | 'live' | 'scheduled';
}

export interface SlateStructuredDataOptions {
  /** Canonical URL of the page the list describes. */
  canonicalUrl: string;
  /** Name of the list, e.g. "NFL Week 8 games". */
  name?: string;
  /** Hard cap so the block stays a summary of the page, not a fixture dump. */
  limit?: number;
}

/** The order the section renders in: live, then upcoming, then results. */
const STATE_ORDER: Record<SlateGame['state'], number> = { live: 0, scheduled: 1, final: 2 };
const DEFAULT_LIMIT = 24;

/** A stable, URL-safe key for one game. */
function gameKey(game: SlateGame, index: number): string {
  const id = (game.id ?? '').trim();
  if (id) return id.replace(/[^A-Za-z0-9_-]/g, '');
  const slug = `${game.awayTeam}-${game.homeTeam}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || `game-${index}`;
}

function kickoffMs(game: SlateGame): number {
  if (!game.startDate) return Number.MAX_SAFE_INTEGER;
  const value = new Date(game.startDate).getTime();
  return Number.isNaN(value) ? Number.MAX_SAFE_INTEGER : value;
}

/**
 * The `SportsEvent` node for one game, or null when the row cannot name both
 * teams (there is nothing honest to publish about half a fixture).
 */
export function sportsEventNode(
  game: SlateGame,
  index: number,
  canonicalUrl: string,
): Record<string, unknown> | null {
  const home = (game.homeTeam ?? '').trim();
  const away = (game.awayTeam ?? '').trim();
  if (!home || !away) return null;

  const start = game.startDate ? new Date(game.startDate) : null;
  const startDate = start && !Number.isNaN(start.getTime()) ? start.toISOString() : null;

  const node: Record<string, unknown> = {
    '@type': 'SportsEvent',
    '@id': `${canonicalUrl}#game-${gameKey(game, index)}`,
    name: `${away} at ${home}`,
    homeTeam: { '@type': 'SportsTeam', name: home },
    awayTeam: { '@type': 'SportsTeam', name: away },
    competitor: [
      { '@type': 'SportsTeam', name: away },
      { '@type': 'SportsTeam', name: home },
    ],
  };

  if (startDate) node.startDate = startDate;
  if (game.state !== 'final') node.eventStatus = 'https://schema.org/EventScheduled';

  return node;
}

/**
 * The `ItemList` describing a slate, or null when it holds no usable game.
 *
 * Unusable rows are skipped — never replaced with a sample — so an empty list
 * simply produces no markup at all.
 */
export function nflSlateStructuredData(
  games: readonly SlateGame[],
  options: SlateStructuredDataOptions,
): Record<string, unknown> | null {
  const limit = options.limit ?? DEFAULT_LIMIT;
  const seen = new Set<string>();

  const ordered = [...games]
    .map((game, index) => ({ game, index }))
    .filter(({ game }) => (game.homeTeam ?? '').trim() && (game.awayTeam ?? '').trim())
    .sort((a, b) => {
      const byState = STATE_ORDER[a.game.state] - STATE_ORDER[b.game.state];
      if (byState !== 0) return byState;
      // Upcoming soonest first; results most recent first — the same reading
      // order the visible section uses.
      const delta = kickoffMs(a.game) - kickoffMs(b.game);
      return a.game.state === 'final' ? -delta : delta;
    })
    .slice(0, limit);

  const itemListElement: Record<string, unknown>[] = [];
  for (const { game, index } of ordered) {
    const key = gameKey(game, index);
    if (seen.has(key)) continue;
    seen.add(key);
    const item = sportsEventNode(game, index, options.canonicalUrl);
    if (!item) continue;
    itemListElement.push({ '@type': 'ListItem', position: itemListElement.length + 1, item });
  }

  if (itemListElement.length === 0) return null;

  return {
    '@type': 'ItemList',
    '@id': `${options.canonicalUrl}#slate`,
    name: options.name ?? 'NFL games',
    numberOfItems: itemListElement.length,
    itemListElement,
  };
}

/** The slate state for one live-board row. */
export function slateStateOf(status: 'scheduled' | 'live' | 'halftime' | 'final'): SlateGame['state'] {
  if (status === 'final') return 'final';
  if (status === 'live' || status === 'halftime') return 'live';
  return 'scheduled';
}

/**
 * One row of the app's board as a slate game.
 *
 * `id` is ESPN's event id, which `espnMatches` keeps as the row id whenever it
 * is numeric — the same number the build-time snapshot keys on, so the node
 * the page emits replaces the node the build wrote instead of arriving as a
 * near-duplicate under a different `@id`.
 */
export function slateGameFromMatch(match: {
  id: number;
  homeTeam: string;
  awayTeam: string;
  status: 'scheduled' | 'live' | 'halftime' | 'final';
  kickoffAt?: string | null;
  espnEventId?: number | string | null;
}): SlateGame {
  const eventId =
    match.espnEventId != null && String(match.espnEventId).trim() !== ''
      ? String(match.espnEventId)
      : String(match.id);
  return {
    id: eventId,
    homeTeam: match.homeTeam,
    awayTeam: match.awayTeam,
    startDate: match.kickoffAt ?? null,
    state: slateStateOf(match.status),
  };
}
