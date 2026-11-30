// One crest per club — and a memory that outlives an ESPN outage.
//
// Team artwork reaches the app from three different ESPN feeds (the scoreboard,
// the league `teams` directory, the event summary) and each lists the same
// club's logos in a different order, at different sizes, with and without a
// `dark` variant. Reading `logos[0]` therefore painted "the same" team with a
// tiny thumb on one page and a full crest on another, and any ESPN hiccup
// dropped every crest back to initials. Those are the two instabilities this
// module settles:
//
//   • `pickCrest` chooses ONE url per team deterministically — the largest
//     `default`/`full` variant, dark variants only as a last resort — so every
//     surface that resolves through it paints the same file.
//   • `rememberCrest` / `cachedCrest` persist the resolved url per club name,
//     so a failed ESPN pass keeps the crest already known instead of reverting
//     to a placeholder.
//
// Nothing here invents a crest. A club with no ESPN logo and no static entry
// resolves to `undefined` and the caller keeps its initials badge — the same
// rule the rest of the app already follows.

import { CLUB_CREST_CODES, crestUrl } from '../data/clubCrests';

/** localStorage key; versioned so a shape change cannot read old entries. */
const STORAGE_KEY = 'scorehub.crest.v1';
/** Crests change about as often as a club rebrands — a week is conservative. */
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Bounded so a long session cannot grow the map without limit. */
const MAX_ENTRIES = 400;

/** Hosts that render initials, not a club crest. */
const PLACEHOLDER_HOSTS = /ui-avatars\.com|placehold\.(?:co|it)|dummyimage\.com|via\.placeholder\.com/i;

/** Normalized club key: "Man United" and "man-united" collapse to one entry. */
export function crestKey(name: string | undefined | null): string {
  return (name ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** True for URLs that are really remote-rendered initials rather than crests. */
export function isPlaceholderCrest(url: string | null | undefined): boolean {
  return typeof url === 'string' && PLACEHOLDER_HOSTS.test(url);
}

/**
 * True when `url` can be painted as a club crest.
 *
 * Rejects empty strings and every placeholder host, so a caller cannot end up
 * requesting a third-party initials image where a real crest is expected.
 */
export function isCrestUrl(url: string | null | undefined): url is string {
  if (typeof url !== 'string' || url.length === 0 || isPlaceholderCrest(url)) return false;
  // Absolute, protocol-relative, or root-relative. The last form matters: the
  // app serves its own badge files (`/favicon-32.png`, `/arsenal.png`) the same
  // way a CDN serves ESPN's, and refusing them would swap real crests for
  // initials.
  return /^(?:https?:)?\/\//i.test(url) || /^\/(?!\/)/.test(url);
}

/** Largest crest ESPN serves, in px — the combiner will not upscale past it. */
const CREST_SOURCE_MAX_PX = 500;

/**
 * The crest url to actually paint in a slot of `size` px.
 *
 * ESPN publishes every club crest as one 500px PNG (~75 kB). A scoreboard
 * paints dozens of them at 16–40px, so the board used to download several
 * megabytes of artwork to draw badges a few dozen pixels wide. ESPN's own
 * combiner endpoint resizes server-side (64px ≈ 5 kB), and asking for 2× the
 * painted size keeps the crest sharp on high-DPI screens. Every other host —
 * including the app's own badge files — is returned untouched.
 */
export function crestImageUrl(url: string | undefined, size: number): string | undefined {
  if (!url || !isCrestUrl(url)) return url;
  let parsed: URL;
  try {
    parsed = new URL(url, 'https://a.espncdn.com');
  } catch {
    return url;
  }
  // Root-relative badges resolve against the ESPN base above; only a real
  // ESPN artwork path may be routed through the combiner.
  if (!/(^|\.)espncdn\.com$/i.test(parsed.hostname)) return url;
  if (!parsed.pathname.startsWith('/i/')) return url;
  const px = Math.min(CREST_SOURCE_MAX_PX, Math.max(48, Math.round(size * 2)));
  return `https://a.espncdn.com/combiner/i?img=${encodeURIComponent(parsed.pathname)}&w=${px}&h=${px}`;
}

/** Protocol-relative and http ESPN urls upgraded to https; anything else dropped. */
function normalizeCrestUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const url = value.trim();
  if (!url) return undefined;
  if (url.startsWith('//')) return `https:${url}`;
  if (/^http:\/\//i.test(url)) return url.replace(/^http:\/\//i, 'https://');
  return /^https:\/\//i.test(url) ? url : undefined;
}

interface LogoNode {
  href?: unknown;
  rel?: unknown;
  width?: unknown;
}

function asLogoNodes(logos: unknown): LogoNode[] {
  return Array.isArray(logos)
    ? (logos.filter((node) => node && typeof node === 'object') as LogoNode[])
    : [];
}

/**
 * The single logo url for a team.
 *
 * ESPN ships a handful of variants per club; this scores them instead of
 * taking the first, so the winner does not depend on payload order:
 *
 *   rel `default` / `full`  +4 / +2   (the variants designed for a plain surface)
 *   a dark-only variant      −8       (readable on a dark page, wrong as the
 *                                      canonical crest — ours is used on both)
 *   https                     +1
 *   widest wins among equals           (same file, bigger source for retina)
 *
 * `fallback` is tried only when the array yields nothing usable, and is
 * normalized the same way — a `http://` or protocol-relative `team.logo` is
 * upgraded rather than rejected.
 */
export function pickCrest(logos: unknown, fallback?: unknown): string | undefined {
  let best: { url: string; score: number; width: number } | null = null;

  for (const node of asLogoNodes(logos)) {
    const url = normalizeCrestUrl(node.href);
    if (!url) continue;
    const rel = Array.isArray(node.rel) ? node.rel.map((r) => String(r).toLowerCase()) : [];
    const dark = rel.includes('dark') || /(?:^|[/-])dark(?:[/-]|$)/i.test(url);
    const width = typeof node.width === 'number' ? node.width : Number(node.width) || 0;
    const score =
      (rel.includes('default') ? 4 : 0) +
      (rel.includes('full') ? 2 : 0) +
      (dark ? -8 : 0) +
      (url.startsWith('https://') ? 1 : 0);

    if (!best || score > best.score || (score === best.score && width > best.width)) {
      best = { url, score, width };
    }
  }

  return best?.url ?? normalizeCrestUrl(fallback);
}

/* ── Persisted memory ─────────────────────────────────────────────────────── */

interface CrestRecord {
  url: string;
  ts: number;
}
type CrestStore = Record<string, CrestRecord>;

function storage(): Storage | null {
  try {
    // Absent during prerender and in jsdom without a configured origin.
    return typeof window === 'undefined' ? null : window.localStorage ?? null;
  } catch {
    // Safari private mode throws on access rather than returning null.
    return null;
  }
}

function readStore(): CrestStore {
  const store = storage();
  if (!store) return {};
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: CrestStore = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const { url, ts } = value as Partial<CrestRecord>;
      if (typeof url !== 'string' || !isCrestUrl(url)) continue;
      if (typeof ts !== 'number' || !Number.isFinite(ts)) continue;
      out[key] = { url, ts };
    }
    return out;
  } catch {
    return {};
  }
}

function writeStore(next: CrestStore): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Quota or private mode — crests simply stop being remembered.
  }
}

function prune(store: CrestStore, now: number): CrestStore {
  const fresh = Object.entries(store)
    .filter(([, entry]) => now - entry.ts < TTL_MS)
    .sort((a, b) => b[1].ts - a[1].ts)
    .slice(0, MAX_ENTRIES);
  return Object.fromEntries(fresh);
}

/**
 * Remember the crest resolved for a club.
 *
 * Ignores placeholders and unparseable urls — remembering a ui-avatars link
 * would make initials permanent, which is the failure this guards against.
 */
export function rememberCrest(name: string | undefined | null, url: string | null | undefined): void {
  const key = crestKey(name);
  if (!key || !isCrestUrl(url)) return;
  const now = Date.now();
  const store = prune(readStore(), now);
  if (store[key]?.url === url) {
    // Refresh the timestamp without rewriting the whole map for an unchanged url.
    store[key] = { url, ts: now };
  } else {
    store[key] = { url, ts: now };
  }
  writeStore(store);
}

/** The crest last resolved for this club, or undefined when unknown/expired. */
export function cachedCrest(name: string | undefined | null): string | undefined {
  const key = crestKey(name);
  if (!key) return undefined;
  const entry = readStore()[key];
  if (!entry) return undefined;
  if (Date.now() - entry.ts >= TTL_MS) return undefined;
  return entry.url;
}

/** Drop the whole memory. Tests use it; production never needs to. */
export function clearCrestMemory(): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(STORAGE_KEY);
  } catch {
    /* nothing to clear */
  }
}

/* ── Static table ─────────────────────────────────────────────────────────── */

/**
 * Club crests this app already knows without asking ESPN.
 *
 * `clubCrests.ts` holds the same clubs as the team-hub registry in ~3 kB of
 * codes — importing the hubs themselves would pull their blurbs and keywords
 * into the entry bundle for the sake of one url. It makes the crest of a big
 * club render before any request completes — and still render when ESPN
 * cannot be reached at all.
 */
const STATIC_CRESTS: Map<string, string> = (() => {
  const map = new Map<string, string>();
  for (const [key, code] of Object.entries(CLUB_CREST_CODES)) {
    const url = crestUrl(code);
    // Placeholder-shaped rows would defeat the point of the table.
    if (url && isCrestUrl(url)) map.set(key, url);
  }
  return map;
})();

/** A crest from the static registry, or undefined for a club not listed. */
export function staticCrest(name: string | undefined | null): string | undefined {
  const key = crestKey(name);
  return key ? STATIC_CRESTS.get(key) : undefined;
}

/**
 * The best crest available for a club, in order:
 *
 *   1. the first real crest among `candidates` (freshly resolved ESPN urls)
 *   2. one remembered from an earlier pass
 *   3. the static registry entry
 *   4. the first non-empty candidate — a placeholder — as the last resort
 *
 * Callers pass what they just resolved first, so a good fresh url still wins;
 * everything below it exists to keep the *previous* picture on screen when a
 * fetch fails.
 */
export function bestCrestFor(
  name: string | undefined | null,
  ...candidates: Array<string | null | undefined>
): string | undefined {
  for (const candidate of candidates) {
    if (isCrestUrl(candidate)) return candidate;
  }
  const remembered = cachedCrest(name);
  if (remembered) return remembered;
  const known = staticCrest(name);
  if (known) return known;
  return candidates.find((candidate): candidate is string => typeof candidate === 'string' && candidate.length > 0);
}
