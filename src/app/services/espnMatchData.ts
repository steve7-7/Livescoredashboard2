import type { MatchLineups, TeamLineup, LineupPlayer } from './matchLineups';

export interface EspnStatRow {
  key: string;
  label: string;
  home: string | null;
  away: string | null;
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const list = (v: unknown): Record<string, unknown>[] => Array.isArray(v) ? v.filter(record) : [];
const text = (v: unknown): string | undefined => typeof v === 'string' && v.trim() ? v.trim() : undefined;

/** Match by provider team ID or explicit side, never by array order. */
function teamEntry(entries: unknown, id: string | undefined, side: 'home' | 'away') {
  const rows = list(entries);
  return rows.find(r => id != null && record(r.team) && String(r.team.id) === id)
    ?? rows.find(r => r.homeAway === side);
}

export function espnTeamStatistics(boxTeams: unknown, competitor: Record<string, unknown>, side: 'home' | 'away') {
  const id = record(competitor.team) && competitor.team.id != null ? String(competitor.team.id) : undefined;
  const box = teamEntry(boxTeams, id, side);
  const stats = new Map<string, Record<string, unknown>>();
  // Header fallback first; published boxscore entries override matching keys.
  for (const row of [...list(competitor.statistics), ...list(box?.statistics)]) {
    const key = text(row.name) ?? text(row.label);
    if (key) stats.set(key, row);
  }
  return [...stats.values()];
}

function statValue(row?: Record<string, unknown>): string | null {
  const value = row?.displayValue ?? row?.value;
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null;
  const str = text(value);
  return !str || /^(?:--?|—|n\/?a|null)$/i.test(str) ? null : str;
}
const LABELS: Record<string, string> = {
  possessionPct: 'Possession', totalShots: 'Shots', shotsOnTarget: 'Shots on target',
  wonCorners: 'Corners', foulsCommitted: 'Fouls', yellowCards: 'Yellow cards', redCards: 'Red cards',
};
export function espnStatRows(home: Record<string, unknown>[], away: Record<string, unknown>[]): EspnStatRow[] {
  const h = new Map(home.map(r => [String(r.name ?? r.label), r]));
  const a = new Map(away.map(r => [String(r.name ?? r.label), r]));
  const keys = [...new Set([...h.keys(), ...a.keys()])];
  keys.sort((x, y) => Number(y === 'possessionPct') - Number(x === 'possessionPct'));
  return keys.map(key => {
    const row = h.get(key) ?? a.get(key)!;
    const label = LABELS[key] ?? text(row.displayName) ?? text(row.label)
      ?? key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase());
    const value = (r?: Record<string, unknown>) => {
      const v = statValue(r);
      return key === 'possessionPct' && v != null && !v.endsWith('%') ? `${v}%` : v;
    };
    return { key, label, home: value(h.get(key)), away: value(a.get(key)) };
  }).filter(row => row.home != null || row.away != null);
}

/** Only explicitly identified starters/bench players constitute a lineup.
 * ESPN also sends ordinary squad rosters: do not mislabel those as starting XIs. */
export function espnLineups(raw: Record<string, unknown>, home: { id?: string; name: string }, away: { id?: string; name: string }): MatchLineups | null {
  const box = record(raw.boxscore) ? raw.boxscore : {};
  function side(team: { id?: string; name: string }, sideName: 'home' | 'away'): TeamLineup {
    const roster = teamEntry(raw.rosters, team.id, sideName);
    const players = teamEntry(box.players, team.id, sideName);
    const rows = [
      ...list(roster?.roster), ...list(roster?.athletes),
      ...list(players?.statistics).flatMap(group => list(group.athletes)),
    ];
    const starters: LineupPlayer[] = [], substitutes: LineupPlayer[] = [];
    const seen = new Set<string>();
    for (const entry of rows) {
      if (entry.starter !== true && entry.starter !== false) continue;
      const athlete = record(entry.athlete) ? entry.athlete : entry;
      const name = text(athlete.displayName) ?? text(athlete.fullName) ?? text(athlete.name);
      if (!name) continue;
      const key = String(athlete.id ?? name);
      if (seen.has(key)) continue;
      seen.add(key);
      const jersey = entry.jersey ?? athlete.jersey;
      const number = ((typeof jersey === 'number' && Number.isFinite(jersey)) || (typeof jersey === 'string' && /^\d+$/.test(jersey))) ? Number(jersey) : undefined;
      const pos = record(entry.position) ? entry.position : record(athlete.position) ? athlete.position : {};
      const player = { name, number, position: text(pos.displayName) ?? text(pos.name) ?? text(pos.abbreviation) };
      (entry.starter ? starters : substitutes).push(player);
    }
    return { teamName: team.name, formation: text(roster?.formation), starters, substitutes };
  }
  const h = side(home, 'home'), a = side(away, 'away');
  return h.starters.length + h.substitutes.length + a.starters.length + a.substitutes.length ? { home: h, away: a } : null;
}
