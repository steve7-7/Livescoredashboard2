// Team tints for the composed artwork.
//
// Why this is derived rather than looked up
// -----------------------------------------
// The obvious source of a team's colour is the provider. It isn't there:
//
//   V2  sends `teams.home.color`, but it is `""` for every team probed on
//       2026-10-26 (River Plate, Racing Club, and the rest of the day's list).
//   V1  has no colour field at all.
//
// The other obvious source is sampling the badge. That fails too, and for
// reasons that are structural rather than temporary: the crests are
// cross-origin PNGs on `img.sportsrc.org`, so reading them through a canvas
// taints it unless that host sends CORS headers we do not control; and crest
// artwork is commonly white or transparent around a small mark, so the "dominant
// colour" is frequently white — the exact grey plate this was meant to fix.
//
// So the tint is *derived*: a stable hue from the team's name. Same team, same
// colour, every render, every session, every visitor — no network, no canvas,
// no layout shift, and it works for channels and for fixtures whose badges are
// missing entirely.
//
// This is decoration, not a claim. It marks which half of the plate belongs to
// which side; it is not presented as the club's official colour, and the crest
// remains the actual identity. When the provider does start sending a real
// colour, `resolveTeamTint` prefers it and nothing else has to change.

import { readTeamColor } from './sportSrcStreams';

/** Hue in degrees, saturation and lightness in percent — CSS `hsl()` units. */
export interface TeamTint {
  hue: number;
  saturation: number;
  lightness: number;
}

/**
 * The plate keeps its tints dim on purpose: white text sits on top, and a
 * bright wash behind 16 px type is unreadable. Saturation carries the identity;
 * lightness stays low enough that contrast never depends on the hue.
 */
const SATURATION = 62;
const LIGHTNESS = 38;

/**
 * FNV-1a, 32-bit.
 *
 * Chosen over a naive summing hash because names that differ by one character
 * ("Inter" / "Inter Miami") must not land on the same hue — adjacent rows are
 * usually related clubs, and two identical plates side by side look like a bug.
 */
export function hashName(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    // FNV prime, via shifts to stay in 32-bit integer range.
    hash = (hash + (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24)) >>> 0;
  }
  return hash >>> 0;
}

/** A stable hue for a name, 0–359. */
export function deriveHue(seed: string): number {
  const normalised = seed.trim().toLowerCase();
  // No name, no identity: fall back to a neutral hue for the plate.
  if (!normalised) return 214;
  return hashName(normalised) % 360;
}

/** `#rrggbb` (or `#rgb`) → hue in degrees, by the usual max/min formula. */
export function hueFromHex(hex: string): number | undefined {
  const normalised = readTeamColor(hex);
  if (!normalised) return undefined;

  const r = parseInt(normalised.slice(1, 3), 16) / 255;
  const g = parseInt(normalised.slice(3, 5), 16) / 255;
  const b = parseInt(normalised.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  // A grey has no hue to speak of. Returning 0 would paint every grey kit red,
  // so it is treated as "no colour supplied" and the name decides instead.
  if (delta === 0) return undefined;

  let hue: number;
  if (max === r) hue = ((g - b) / delta) % 6;
  else if (max === g) hue = (b - r) / delta + 2;
  else hue = (r - g) / delta + 4;

  hue *= 60;
  return (hue + 360) % 360;
}

/**
 * The tint for one side of a fixture.
 *
 * Prefers the provider's colour; falls back to the name. `name` may be missing
 * on a channel, in which case the neutral hue is used.
 */
export function resolveTeamTint(name?: string, providerColor?: string): TeamTint {
  const fromProvider = providerColor ? hueFromHex(providerColor) : undefined;
  return {
    hue: fromProvider ?? deriveHue(name ?? ''),
    saturation: SATURATION,
    lightness: LIGHTNESS,
  };
}

/** CSS colour for a tint, with the alpha the plate needs. */
export function tintCss(tint: TeamTint, alpha = 0.55): string {
  return `hsl(${Math.round(tint.hue)} ${tint.saturation}% ${tint.lightness}% / ${alpha})`;
}

/**
 * The two-sided wash behind a fixture.
 *
 * Home on the left, away on the right, meeting in the middle — spatial, so the
 * tint reads as "these two sides" rather than as a decorative gradient. The
 * midpoint holds a darker seam rather than a hard edge, so neither colour looks
 * like it is bleeding into the other's half.
 */
export function plateGradient(home: TeamTint, away: TeamTint): string {
  return (
    `linear-gradient(100deg, ` +
    `${tintCss(home)} 0%, ` +
    `${tintCss(home, 0.42)} 38%, ` +
    `${tintCss(away, 0.42)} 62%, ` +
    `${tintCss(away)} 100%)`
  );
}
