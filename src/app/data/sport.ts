/**
 * The sport keys this app filters and navigates by.
 *
 * It lives in its own module for one reason: `sportsData.ts` imports the match
 * clock helpers at the top, and the league-mark registry (popular leagues →
 * social images) is read from `vite.config.ts`, which runs in Node against a
 * tsconfig with no `@/` path mapping. Importing the type from `sportsData`
 * therefore dragged an alias the build cannot resolve, plus a scheduling
 * helper the build has no use for, into the config. A type with no imports
 * cannot do that.
 *
 * Note the vocabulary: `soccer` is association football and `football` is the
 * NFL — the inverse of the SportsRC catalogue. See sportCategoryIcons.ts.
 */
export type Sport =
  | 'all'
  | 'football'
  | 'basketball'
  | 'soccer'
  | 'baseball'
  | 'tennis'
  | 'hockey'
  | 'golf'
  | 'mma'
  | 'motorsport';
