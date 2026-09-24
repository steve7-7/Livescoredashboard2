// Pure match-alert derivation — no side effects, unit-testable.
// Generates in-app notifications for followed teams whenever the live feed
// shows a match starting, a score changing, or a match finishing.

import { LiveMatch } from '@/app/data/sportsData';

export type MatchAlertType = 'live' | 'goal' | 'final';

export interface MatchAlert {
  id: string;
  matchId: number;
  type: MatchAlertType;
  title: string;
  detail: string;
  timestamp: number;
  read: boolean;
}

export function normalizeTeamName(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * The minimum these team-name helpers need. Both {@link LiveMatch} and
 * `UpcomingMatch` satisfy it, so the same follow/favourite logic works for
 * live and upcoming cards without a cast at the call site.
 */
export interface MatchTeams {
  homeTeam: string;
  awayTeam: string;
}

export function teamsInMatch(match: MatchTeams): string[] {
  return [match.homeTeam, match.awayTeam];
}

export function matchInvolvesFavorite(match: MatchTeams, favorites: string[]): boolean {
  if (favorites.length === 0) return false;
  const favs = new Set(favorites.map(normalizeTeamName));
  return teamsInMatch(match).some((team) => favs.has(normalizeTeamName(team)));
}

/**
 * Compute the next favorites list after following/unfollowing a whole match.
 * Starring a match follows both teams; unstarring removes both.
 */
export function nextFavoritesForMatch(favorites: string[], match: MatchTeams): string[] {
  const teamKeys = new Set(teamsInMatch(match).map(normalizeTeamName));
  if (matchInvolvesFavorite(match, favorites)) {
    return favorites.filter((t) => !teamKeys.has(normalizeTeamName(t)));
  }
  const next = [...favorites];
  const known = new Set(favorites.map(normalizeTeamName));
  for (const team of teamsInMatch(match)) {
    const key = normalizeTeamName(team);
    if (!known.has(key)) {
      next.push(team);
      known.add(key); // avoid duplicates (home === away)
    }
  }
  return next;
}

const SCORE_KEY = (m: LiveMatch) => `${m.homeScore}-${m.awayScore}`;

/* Sport-aware copy: "X scores!" reads right on a soccer pitch and wrong on a
 * tennis set, a golf point, or an MMA verdict. Alert TYPES stay the same
 * (the bell icons key on them) — only the wording branches per sport. */

function sideUp(m: LiveMatch, prev: LiveMatch): string | null {
  if (m.homeScore > prev.homeScore) return m.homeTeam;
  if (m.awayScore > prev.awayScore) return m.awayTeam;
  return null;
}

function finalSide(m: LiveMatch): { winner: string; loser: string } | null {
  if (m.homeScore > m.awayScore) return { winner: m.homeTeam, loser: m.awayTeam };
  if (m.awayScore > m.homeScore) return { winner: m.awayTeam, loser: m.homeTeam };
  return null;
}

function startTitle(m: LiveMatch): string {
  // F1-style synthesized rows are [event, session phase] — name the session.
  if (m.sport === 'motorsport') return `${m.awayTeam} is under way — ${m.homeTeam}`;
  if (m.sport === 'mma') return `Fight is live: ${m.homeTeam} vs ${m.awayTeam}`;
  return `${m.homeTeam} vs ${m.awayTeam} is live`;
}

function scoreTitle(m: LiveMatch, prev: LiveMatch): string {
  const scoreLine = `${m.homeTeam} ${m.homeScore}-${m.awayScore} ${m.awayTeam}`;
  const leader = sideUp(m, prev);
  switch (m.sport) {
    case 'tennis':
      return leader ? `Set to ${leader} — ${scoreLine}` : `Score move — ${scoreLine}`;
    case 'golf':
      // Team formats move by one point per won match; leaderboards carry no
      // per-player score on these rows, so this only fires for team events.
      return leader ? `${leader} take the point — ${scoreLine}` : `Score move — ${scoreLine}`;
    case 'mma':
      return `Bout scored: ${scoreLine}`;
    default:
      return `${leader ?? 'Score'} scores! ${scoreLine}`;
  }
}

function finalTitle(m: LiveMatch): string {
  const scoreLine = `${m.homeTeam} ${m.homeScore}-${m.awayScore} ${m.awayTeam}`;
  const verdict = finalSide(m);
  switch (m.sport) {
    case 'mma':
      return verdict
        ? `${verdict.winner} def. ${verdict.loser} — fight over`
        : `Fight ends level: ${scoreLine}`;
    case 'tennis':
      return verdict
        ? `Match over: ${verdict.winner} d. ${verdict.loser} ${m.homeScore}-${m.awayScore}`
        : `Match over: ${scoreLine}`;
    case 'golf':
      return `Session closed: ${scoreLine}`;
    case 'motorsport':
      return `${m.awayTeam} complete — ${m.homeTeam}`;
    default:
      return `Full time: ${scoreLine}`;
  }
}

/** Panel subtitle: the league, plus any one-line context the row carries. */
function alertDetail(m: LiveMatch): string {
  return m.note ? `${m.league} · ${m.note}` : m.league;
}

function makeAlert(
  match: LiveMatch,
  type: MatchAlertType,
  title: string,
  detail: string,
  timestamp: number
): MatchAlert {
  return {
    id: `${type}-${match.id}-${timestamp}`,
    matchId: match.id,
    type,
    title,
    detail,
    timestamp,
    read: false,
  };
}

/**
 * Compare the previous and current match snapshots and return new alerts for
 * followed teams. The first snapshot is treated as a baseline (no 'live'
 * alerts on initial load — otherwise following a team would spam the panel).
 */
export function deriveMatchAlerts(
  previous: LiveMatch[],
  current: LiveMatch[],
  favorites: string[],
  now = Date.now()
): MatchAlert[] {
  const alerts: MatchAlert[] = [];
  const prevById = new Map(previous.map((m) => [m.id, m]));
  const hasBaseline = previous.length > 0;

  for (const match of current) {
    if (!matchInvolvesFavorite(match, favorites)) continue;

    const prev = prevById.get(match.id);

    if (!prev) {
      // Match newly appeared in the feed — only alert if we already had a
      // snapshot (i.e. this is a mid-session start, not the initial load).
      if (hasBaseline && match.status === 'live') {
        alerts.push(
          makeAlert(match, 'live', startTitle(match), alertDetail(match), now)
        );
      }
      continue;
    }

    if (prev.status === 'scheduled' && match.status === 'live') {
      // Kickoff of a fixture that was already on the board — the row id is
      // stable so this transition, not feed appearance, is the start signal.
      alerts.push(
        makeAlert(match, 'live', startTitle(match), alertDetail(match), now)
      );
    } else if (prev.status !== 'final' && match.status === 'final') {
      alerts.push(
        makeAlert(match, 'final', finalTitle(match), alertDetail(match), now)
      );
    } else if (prev.status !== 'final' && SCORE_KEY(prev) !== SCORE_KEY(match)) {
      alerts.push(
        makeAlert(
          match,
          'goal',
          scoreTitle(match, prev),
          alertDetail(match),
          now
        )
      );
    }
  }

  return alerts;
}

/** Relative "x min ago" label for the notification panel. */
export function formatAlertTime(timestamp: number, now = Date.now()): string {
  const diffMinutes = Math.max(0, Math.floor((now - timestamp) / 60000));
  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const hours = Math.floor(diffMinutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
