// Human labels for URL segments, used by breadcrumb markup.
//
// Both breadcrumb builders — the prerendered JSON-LD graph (`vite.config.ts`)
// and the one `setPageMeta` writes after a client-side navigation — used to
// title-case the path mechanically:
//
//     'nfl-scores' → 'Nfl Scores'
//
// That is not a brand, it is a bug, and Google can print a breadcrumb in place
// of the URL line in a result. `/nba-scores`, `/nfl-scores`, `/nhl-scores` and
// `/mlb-scores` all shipped that way. The acronyms a sports site actually
// publishes are therefore spelled out here once, and both builders call in.
//
// Anything not listed still gets title case, because the catalogue grows and a
// segment nobody anticipated must render as something rather than nothing.

/** Initialisms that must never be title-cased into words. */
const ACRONYMS = new Set([
  'nfl',
  'nba',
  'wnba',
  'nhl',
  'mlb',
  'ncaa',
  'nbl',
  'fiba',
  'mma',
  'ufc',
  'fa',
  'f1',
  'ucl',
  'uefa',
  'afl',
]);

/**
 * `'nfl-scores'` → `'NFL Scores'`, `'arsenal'` → `'Arsenal'`.
 *
 * Empty or punctuation-only segments return `''`; callers drop those.
 */
export function breadcrumbLabel(segment: string): string {
  const words = segment
    .trim()
    .replace(/[-_]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  return words
    .map((word) => {
      const lower = word.toLowerCase();
      if (ACRONYMS.has(lower)) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

export default breadcrumbLabel;
