// Reading a provider's team colour.
//
// This lives on its own rather than in `sportSrcStreams.ts` because it is the
// one piece of that module the *artwork* needs. The artwork (see `teamTint.ts`)
// is drawn on pages that never talk to a provider — the home page's live strip,
// for one — and importing it from the provider module used to drag the whole
// service, and the Supabase client it constructs at import time, into the entry
// bundle. The parser is eight lines; it should not cost ten kilobytes.

/**
 * A provider-supplied colour, normalised to `#rrggbb`, or undefined.
 *
 * Only hex is accepted. The value ends up in a CSS declaration, so anything
 * that is not a literal colour — `red; background: url(...)`, an empty string —
 * is rejected here rather than interpolated.
 */
export function readTeamColor(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  const short = /^#([0-9a-f]{3})$/i.exec(trimmed);
  if (short) {
    const [r, g, b] = short[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase();
  return undefined;
}
