// Match lineups client.
//
// Fetches via the edge proxy (`/match-lineups/:matchId` → Highlightly
// `/football/lineups/{matchId}`) so the provider key stays server-side.
// The provider's lineup shape varies by sport, so everything below parses
// defensively: unknown layouts resolve to `null` (the UI renders an honest
// "not published yet" state) instead of crashing.
//
// Cache successes and misses briefly. Explicit refresh bypasses the cache
// so late publications and lineup corrections can be picked up.

import { projectId, publicAnonKey } from '/utils/supabase/info';
import { normalizeTeamName } from './espnTeams';

const LINEUPS_URL = `https://${projectId}.supabase.co/functions/v1/make-server-ed1dd9fb/match-lineups`;

export interface LineupPlayer {
  name: string;
  number?: number;
  position?: string;
}

export interface TeamLineup {
  teamName: string;
  formation?: string;
  starters: LineupPlayer[];
  substitutes: LineupPlayer[];
}

export interface MatchLineups {
  home: TeamLineup;
  away: TeamLineup;
}

const lineupsCache = new Map<string, { data: MatchLineups; ts: number }>();
// Misses are cached briefly: lineups publish ~1h before kickoff, so retrying
// every few minutes picks them up without burning provider quota per visit.
const missCache = new Map<string, number>();
const MISS_TTL_MS = 5 * 60_000;

/** Test hook — clears the session cache between cases. */
export function clearMatchLineupsCache(): void {
  lineupsCache.clear();
  missCache.clear();
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object';
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function text(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function num(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

/** Unwrap the provider's envelope variants down to the per-side entries. */
function sideEntries(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (!isRecord(payload)) return [];
  for (const key of ['lineups', 'data', 'teams', 'response', 'result']) {
    const inner = payload[key];
    if (Array.isArray(inner)) return inner;
  }
  // `{ home: {...}, away: {...} }` object form.
  if (isRecord(payload.home) || isRecord(payload.away)) {
    return [payload.home, payload.away].filter(isRecord);
  }
  return [];
}

function firstText(rec: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const v = text(rec[k]);
    if (v) return v;
  }
  return '';
}

function firstArray(rec: Record<string, unknown>, keys: string[]): unknown[] {
  for (const k of keys) {
    if (Array.isArray(rec[k])) return rec[k] as unknown[];
  }
  return [];
}

function parsePlayer(raw: unknown): LineupPlayer | null {
  if (!isRecord(raw)) return null;
  const inner = isRecord(raw.player) ? (raw.player as Record<string, unknown>) : raw;
  const name =
    firstText(inner, ['name', 'displayName', 'playerName', 'fullName', 'shortName']) ||
    (typeof raw.name === 'string' ? raw.name.trim() : '');
  if (!name) return null;
  const number =
    num(inner.number ?? inner.jersey ?? inner.jerseyNumber ?? inner.shirtNumber) ??
    num(raw.number ?? raw.jersey);
  const position =
    firstText(inner, ['position', 'positionName', 'pos', 'role']) ||
    firstText(raw, ['position', 'positionName', 'pos']) ||
    undefined;
  return { name, number, position };
}

function parseSide(raw: unknown): TeamLineup | null {
  if (!isRecord(raw)) return null;
  const teamRec = isRecord(raw.team) ? (raw.team as Record<string, unknown>) : raw;
  const teamName =
    firstText(teamRec, ['name', 'displayName', 'shortName']) ||
    firstText(raw, ['teamName', 'name']);
  const formation =
    firstText(raw, ['formation', 'formationName', 'tactics']) || undefined;
  const starters = firstArray(raw, ['starters', 'startingXI', 'startingXi', 'lineup', 'xi', 'players'])
    .map(parsePlayer)
    .filter((p): p is LineupPlayer => p !== null);
  const substitutes = firstArray(raw, ['substitutes', 'subs', 'bench', 'replacements'])
    .map(parsePlayer)
    .filter((p): p is LineupPlayer => p !== null);
  if (starters.length === 0 && substitutes.length === 0) return null;
  return { teamName, formation, starters, substitutes };
}

/**
 * Fetch + normalize lineups for a provider match id. Resolves to `null`
 * when lineups aren't published (or parseable) for this match.
 */
export async function fetchMatchLineups(
  matchId: string | number,
  names?: { homeName?: string; awayName?: string },
  options: { force?: boolean } = {},
): Promise<MatchLineups | null> {
  const key = String(matchId);
  const cached = lineupsCache.get(key);
  if (!options.force && cached && Date.now() - cached.ts < MISS_TTL_MS) return cached.data;
  const missedAt = missCache.get(key);
  if (!options.force && missedAt != null && Date.now() - missedAt < MISS_TTL_MS) return null;

  try {
    const res = await fetch(`${LINEUPS_URL}/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${publicAnonKey}` },
    });
    if (!res.ok) {
      missCache.set(key, Date.now());
      return null;
    }
    const body: unknown = await res.json();
    const payload = isRecord(body) && 'lineups' in body ? body.lineups : body;
    const sides = sideEntries(payload).map(parseSide).filter((s): s is TeamLineup => s !== null);
    if (sides.length === 0) {
      missCache.set(key, Date.now());
      return null;
    }

    // Assign sides by team name when we can; otherwise trust provider order.
    let home = sides[0];
    let away = sides[1] ?? null;
    const wantHome = normalizeTeamName(names?.homeName ?? '');
    const wantAway = normalizeTeamName(names?.awayName ?? '');
    if (sides.length >= 2 && (wantHome || wantAway)) {
      const score = (side: TeamLineup, want: string) => {
        if (!want) return 0;
        const got = normalizeTeamName(side.teamName);
        if (!got) return 0;
        if (got === want) return 2;
        return got.includes(want) || want.includes(got) ? 1 : 0;
      };
      const [a, b] = sides;
      const normal = score(a, wantHome) + score(b, wantAway);
      const swapped = score(b, wantHome) + score(a, wantAway);
      if (swapped > normal) {
        home = b;
        away = a;
      }
    }
    // Single-side payloads (rare) attach to whichever name matches, else home.
    if (!away && wantAway && normalizeTeamName(home.teamName) === wantAway) {
      away = home;
      home = { teamName: names?.homeName ?? '', starters: [], substitutes: [] };
    }
    if (!away) {
      away = { teamName: names?.awayName ?? '', starters: [], substitutes: [] };
    }
    const result = { home, away };
    lineupsCache.set(key, { data: result, ts: Date.now() });
    missCache.delete(key);
    return result;
  } catch {
    missCache.set(key, Date.now());
    return null;
  }
}
