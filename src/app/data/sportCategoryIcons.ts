// Category id → the glyph on a sport chip.
//
// The ids are the provider's (`american-football`, `motor-sports`), not our
// route names (`/nfl-scores`, `/f1-scores`): a chip is filtering a provider
// catalogue, so it speaks that catalogue's language.
//
// Emoji rather than an icon font, for one reason: the catalogue can grow. V1
// answers `?data=sports` at runtime, and a category we have never seen must
// still render a chip with a glyph instead of an empty square — so the map is
// total, with a fallback for anything unlisted. Every glyph is a single
// character that ships with the OS; none is a ZWJ sequence or a flag, which
// are the ones that fall apart across platforms.
//
// The emoji is decoration: callers render it `aria-hidden`, so a screen reader
// hears "Basketball" and never "basketball emoji".

const CATEGORY_ICONS: Record<string, string> = {
  football: '⚽',
  basketball: '🏀',
  'american-football': '🏈',
  hockey: '🏒',
  baseball: '⚾',
  tennis: '🎾',
  rugby: '🏉',
  cricket: '🏏',
  golf: '⛳',
  'motor-sports': '🏁',
  fight: '🥊',
  darts: '🎯',
  billiards: '🎱',
  // Australian rules football has no glyph of its own; the ground it is played
  // on does, and reads as "the Australian game" without duplicating rugby's ball.
  afl: '🏟️',
  other: '📺',
  // V3's catalogue (`?type=sports`) adds six ids of its own alongside the V1
  // list above; a key it recognises must not fall through to the trophy.
  boxing: '🥊',
  volleyball: '🏐',
  handball: '🤾',
  badminton: '🏸',
  cycling: '🚴',
  'aussie-rules': '🏉',
  // V3 writes `motorsport` where V1 writes `motor-sports`; both get the flag.
  motorsport: '🏁',
};

/** Unknown categories still deserve a chip that looks deliberate. */
export const SPORT_CATEGORY_FALLBACK_ICON = '🏆';

/** The glyph for a category id, matched case-insensitively. */
export function sportCategoryIcon(categoryId: string): string {
  return CATEGORY_ICONS[categoryId.trim().toLowerCase()] ?? SPORT_CATEGORY_FALLBACK_ICON;
}

/** Categories that have a hand-picked glyph — used by the contract test. */
export const SPORT_CATEGORY_WITH_ICON: readonly string[] = Object.keys(CATEGORY_ICONS);

// ---------------------------------------------------------------------------
// The app's own nav keys
// ---------------------------------------------------------------------------

/**
 * Glyphs for the header navigation, keyed by the app's `Sport` union.
 *
 * This is deliberately a **second map**, not a reuse of the one above: the two
 * vocabularies disagree on the one word that matters. In the provider's
 * catalogue `football` is association football (⚽) and `american-football` is
 * the NFL (🏈); in this app's `Sport` union those are exactly inverted —
 * `soccer` is ⚽ and `football` is the NFL. Sharing a key space would put a
 * soccer ball on the NFL tab, so the collision is made explicit here instead.
 *
 * `all` is absent on purpose: it is a navigation affordance, not a sport, and
 * the header keeps its grid icon for it.
 */
const NAV_SPORT_ICONS: Record<string, string> = {
  soccer: '⚽',
  football: '🏈',
  basketball: '🏀',
  baseball: '⚾',
  tennis: '🎾',
  hockey: '🏒',
  golf: '⛳',
  mma: '🥊',
  motorsport: '🏁',
};

/**
 * The glyph for a header nav entry, or null for `all` and anything unlisted so
 * the caller can keep rendering its icon instead.
 */
export function navSportIcon(sport: string): string | null {
  return NAV_SPORT_ICONS[sport.trim().toLowerCase()] ?? null;
}

/** Nav keys with a hand-picked glyph — used by the contract test. */
export const NAV_SPORT_WITH_ICON: readonly string[] = Object.keys(NAV_SPORT_ICONS);

