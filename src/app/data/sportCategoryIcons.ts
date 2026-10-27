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
};

/** Unknown categories still deserve a chip that looks deliberate. */
export const SPORT_CATEGORY_FALLBACK_ICON = '🏆';

/** The glyph for a category id, matched case-insensitively. */
export function sportCategoryIcon(categoryId: string): string {
  return CATEGORY_ICONS[categoryId.trim().toLowerCase()] ?? SPORT_CATEGORY_FALLBACK_ICON;
}

/** Categories that have a hand-picked glyph — used by the contract test. */
export const SPORT_CATEGORY_WITH_ICON: readonly string[] = Object.keys(CATEGORY_ICONS);
