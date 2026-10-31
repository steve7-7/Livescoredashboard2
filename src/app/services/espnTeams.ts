// ESPN club directory: team crests, abbreviations, and colors by team name.
//
// The site-API `/teams` endpoint is CORS-open and keyless. Squads barely
// change mid-season, so responses are cached for the session. Lookup is
// fuzzy: prediction providers spell clubs differently ("Man United" vs
// "Manchester United", "FC Bayern" vs "Bayern Munich"), so names are
// normalized and matched across every alias ESPN supplies.

import type { EspnLeagueRef } from './espnLeagueMeta';
import { espnApiUrl } from './espnProxy';
import { pickCrest, rememberCrest } from './teamCrest';

export interface EspnTeamEntry {
  id: string;
  name: string;
  shortName: string;
  abbr: string;
  logo?: string;
  color?: string;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function normalizeTeamName(name: string): string {
  return (name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Common affixes stripped to build extra lookup keys ("FC Bayern" → "bayern").
// The full normalized name is always indexed too, so stripping only ADDS
// recall — exact spellings still win because they are inserted first.
const PREFIX_RE = /^(afc|fc|ac|as|ss|sv|sc|cd|cf|ud|rcd|rc|bk|ifk|real|sporting|olympique|borussia|eintracht|werder|bayer|rb|red bull|ogc|as|olympiacos)\s+/;
const SUFFIX_RE = /\s+(fc|cf|sc|ac|as|ss|cd|ud|united|city|town|rovers|wanderers|albion|hotspur)$/;

function aliasKeys(name: string): string[] {
  const keys = [normalizeTeamName(name)];
  const lower = (name || '').toLowerCase().trim();
  const stripped = lower.replace(PREFIX_RE, '').replace(SUFFIX_RE, '');
  const norm = normalizeTeamName(stripped);
  if (norm && norm !== keys[0] && norm.length > 2) keys.push(norm);
  return keys;
}

const teamsCache = new Map<string, Promise<EspnTeamEntry[]>>();

/**
 * How long a failed directory read is remembered.
 *
 * Successes are cached for the session (squads barely change), but a failure
 * must not be: caching `[]` meant one bad moment left every crest in the app
 * as initials until a full reload — and a reload during the same outage
 * re-failed. Thirty seconds is long enough to collapse a burst of callers and
 * short enough that the next page view retries.
 */
const FAILURE_TTL_MS = 30_000;
const failedAt = new Map<string, number>();

export function clearTeamsCache(): void {
  teamsCache.clear();
  failedAt.clear();
}

export function fetchLeagueTeams(sportPath: string, slug: string): Promise<EspnTeamEntry[]> {
  const key = `${sportPath}/${slug}`;
  const cached = teamsCache.get(key);
  if (cached) return cached;
  const recentFailure = failedAt.get(key);
  if (recentFailure !== undefined && Date.now() - recentFailure < FAILURE_TTL_MS) {
    return Promise.resolve([]);
  }
  const pending = (async (): Promise<EspnTeamEntry[]> => {
    try {
      const res = await fetch(espnApiUrl(`site/v2/sports/${key}/teams`));
      if (!res.ok) throw new Error(`ESPN responded ${res.status}`);
      const data = (await res.json()) as {
        sports?: Array<{ leagues?: Array<{ teams?: Array<{ team?: Record<string, unknown> }> }> }>;
      };
      const raw = data?.sports?.[0]?.leagues?.[0]?.teams ?? [];
      const out: EspnTeamEntry[] = [];
      for (const { team } of raw) {
        if (!team || typeof team !== 'object') continue;
        const name = text(team.displayName) || text(team.name);
        if (!name) continue;
        // One deterministic url per club, remembered so the next pass — or the
        // next session — keeps the same crest even if ESPN is unreachable.
        const logo = pickCrest(team.logos, team.logo);
        if (logo) rememberCrest(name, logo);
        const color = text(team.color);
        out.push({
          id: text(team.id),
          name,
          shortName: text(team.shortDisplayName) || text(team.nickname) || name,
          abbr: text(team.abbreviation),
          logo,
          color: color ? `#${color.replace(/^#/, '')}` : undefined,
        });
      }
      return out;
    } catch {
      // Not cached: the next caller retries (see FAILURE_TTL_MS).
      teamsCache.delete(key);
      failedAt.set(key, Date.now());
      return [];
    }
  })();
  teamsCache.set(key, pending);
  return pending;
}

/** Index teams under every normalized alias; first insert wins per key. */
export function buildTeamIndex(teams: EspnTeamEntry[]): Map<string, EspnTeamEntry> {
  const index = new Map<string, EspnTeamEntry>();
  const add = (entry: EspnTeamEntry, names: string[]) => {
    for (const n of names) {
      for (const key of aliasKeys(n)) {
        if (key && !index.has(key)) index.set(key, entry);
      }
    }
  };
  for (const entry of teams) {
    add(entry, [entry.name, entry.shortName, entry.abbr].filter(Boolean));
  }
  return index;
}

function includesMatch(index: Map<string, EspnTeamEntry>, norm: string): EspnTeamEntry | null {
  if (norm.length < 4) return null;
  for (const [key, entry] of index) {
    // The shorter side must be substantial — bare fragments like "united"
    // match half the league and must not resolve.
    if (Math.min(key.length, norm.length) < 8) continue;
    if (key.includes(norm) || norm.includes(key)) return entry;
  }
  return null;
}

export function lookupTeam(index: Map<string, EspnTeamEntry>, name: string): EspnTeamEntry | null {
  const variants = aliasKeys(name);
  if (variants.length === 0 || !variants[0]) return null;
  for (const key of variants) {
    const hit = index.get(key);
    if (hit) return hit;
  }
  return includesMatch(index, variants[0]);
}

/**
 * Resolve a batch of team names against a set of leagues. Leagues are
 * fetched concurrently (cached), then every name is looked up in the
 * combined index. Names with no hit are simply absent from the result.
 */
export async function resolveTeamEntries(
  names: string[],
  refs: EspnLeagueRef[],
): Promise<Map<string, EspnTeamEntry>> {
  const lists = await Promise.all(refs.map((r) => fetchLeagueTeams(r.sportPath, r.slug)));
  const index = buildTeamIndex(lists.flat());
  const out = new Map<string, EspnTeamEntry>();
  for (const name of names) {
    const hit = lookupTeam(index, name);
    if (hit) out.set(name, hit);
  }
  return out;
}
