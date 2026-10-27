// What the home page's live strip shows, and in what order.
//
// The strip used to draw its own card from the scoreboard feed (`LiveMatch`).
// It now shows the broadcasts: the same catalogue /broadcasts and the /nba-scores
// ticker read, filtered to matches that are in play *right now*. Two things
// follow from that, and both are the point of this module:
//
//   • A card is only worth drawing if there is something behind it. Every row
//     here comes from the broadcast provider, so tapping one can open the match
//     that is actually streaming instead of a statistics page.
//   • One match may be listed more than once — the strip asks six categories,
//     and a competition can appear under two of them. `mergeLiveBroadcasts`
//     folds those together before anything is drawn.
//
// This module deliberately imports the provider module's *types* only. The
// strip sits in the eagerly-loaded home page, and a static import of
// `sportSrcStreams` would drag that service (and the Supabase client it builds
// at import time) into the entry chunk. The fetching lives in the hook; this
// file is pure.

import type { SportSrcMatch } from './sportSrcStreams';

/**
 * The categories the strip asks for, in the order its cards run.
 *
 * Six rather than all fifteen: the provider's per-category allowance is 1,000
 * requests a day, and each of these is one request per refresh. Football and
 * basketball carry the volume; the rest are asked because a live NFL, MLB,
 * hockey or tennis match is exactly what a "live now" strip exists to surface.
 */
export const LIVE_TICKER_SPORTS: readonly string[] = [
  'football',
  'basketball',
  'american-football',
  'baseball',
  'hockey',
  'tennis',
];

/**
 * A strip longer than this is a board, and the board is further down the page.
 *
 * Twenty 210 px cards is roughly two screens of marquee — past that nobody is
 * reading them, they are just scrolling.
 */
export const LIVE_TICKER_MAX = 20;

/**
 * V1 sends no competition name with a listing row, so the normalizer fills in
 * this placeholder. Printing it on a card would be worse than printing nothing.
 */
const PLACEHOLDER_LEAGUE = 'Broadcasts';

/** Provider ids are only unique within one API and one category. */
export function liveBroadcastKey(match: Pick<SportSrcMatch, 'source' | 'sport' | 'id'>): string {
  return `${match.source}:${match.sport}:${match.id}`;
}

/** `american-football` → `American Football`. Total, with no lookup table. */
export function sportLabel(sport: string): string {
  const words = sport.trim().replace(/[-_]+/g, ' ');
  if (!words) return 'Live';
  return words.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

/**
 * The label along the foot of the card.
 *
 * The provider's competition when it names one, otherwise the category the row
 * came from — which is the provider's own word, not an invented competition.
 */
export function competitionLabel(match: SportSrcMatch): string {
  const name = match.league?.name?.trim();
  if (name && name !== PLACEHOLDER_LEAGUE) return name;
  return sportLabel(match.sport);
}

const SPORT_ORDER = new Map(LIVE_TICKER_SPORTS.map((sport, index) => [sport, index]));

/** Unknown categories sort after the six we asked for, together at the end. */
function sportRank(sport: string): number {
  return SPORT_ORDER.get(sport) ?? LIVE_TICKER_SPORTS.length;
}

/**
 * Only what is on now.
 *
 * The listing is asked for `inprogress`, but a poll can land after the final
 * whistle, and V1's own filter is "not finished" rather than "live". This is
 * the last gate before a card is drawn, so it is strict.
 */
export function isLiveBroadcast(match: Pick<SportSrcMatch, 'status'>): boolean {
  return match.status === 'live';
}

/**
 * Fold the per-category listings into one strip.
 *
 * Ordering is stable on purpose: fixtures before channels, then by sport (the
 * order above), then by id. Deliberately **not** by kick-off time or by score —
 * the strip refreshes every minute, and a marquee whose cards swap places under
 * the reader's eye is unreadable. Rows only enter or leave when a match really
 * starts or ends.
 */
export function mergeLiveBroadcasts(
  lists: readonly (readonly SportSrcMatch[])[],
  limit: number = LIVE_TICKER_MAX,
): SportSrcMatch[] {
  const seen = new Set<string>();
  const live: SportSrcMatch[] = [];

  for (const list of lists) {
    for (const match of list) {
      if (!isLiveBroadcast(match)) continue;
      const key = liveBroadcastKey(match);
      if (seen.has(key)) continue;
      seen.add(key);
      live.push(match);
    }
  }

  live.sort((a, b) => {
    // A channel has no teams, so it cannot show a score; fixtures lead.
    if (a.kind !== b.kind) return a.kind === 'fixture' ? -1 : 1;
    const bySport = sportRank(a.sport) - sportRank(b.sport);
    if (bySport !== 0) return bySport;
    return a.id.localeCompare(b.id);
  });

  return limit > 0 ? live.slice(0, limit) : live;
}
