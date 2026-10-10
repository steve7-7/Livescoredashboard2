// Club matches rail for the team news pages — live, upcoming and recently
// finished fixtures for one club, pulled from ESPN's keyless team-schedule
// endpoint (services/espnSchedule). Grouping/result helpers are pure and
// unit-tested; the component only orchestrates fetch + render.

import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { CalendarClock, Loader2 } from 'lucide-react';
import type { TeamHub } from '@/app/data/teamHubs';
import { fetchTeamSchedule, type ScheduleGame } from '@/app/services/espnSchedule';
import { normalizeTeamName } from '@/app/services/espnTeams';

/** Rows shown per group; the rail is a snapshot, not a full-season list. */
const GROUP_LIMIT = 8;

export interface TeamMatchGroups {
  /** Kickoff passed but not completed — treated as in play. */
  live: ScheduleGame[];
  upcoming: ScheduleGame[];
  finished: ScheduleGame[];
}

/**
 * Split a season schedule into the three rail groups. Kickoff order within
 * each group: upcoming soonest-first, finished most-recent-first.
 */
export function groupTeamSchedule(
  games: ScheduleGame[],
  now: number = Date.now(),
): TeamMatchGroups {
  const live: ScheduleGame[] = [];
  const upcoming: ScheduleGame[] = [];
  const finished: ScheduleGame[] = [];
  for (const g of games || []) {
    if (g.completed) {
      finished.push(g);
      continue;
    }
    const t = g.date ? new Date(g.date).getTime() : NaN;
    if (Number.isFinite(t) && t < now) live.push(g);
    else upcoming.push(g);
  }
  live.sort((a, b) => String(a.date ?? '').localeCompare(String(b.date ?? '')));
  upcoming.sort((a, b) => String(a.date ?? '').localeCompare(String(b.date ?? '')));
  finished.sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));
  return { live, upcoming: upcoming.slice(0, GROUP_LIMIT), finished: finished.slice(0, GROUP_LIMIT) };
}

function sideOf(game: ScheduleGame, teamName: string): 'home' | 'away' | 'unknown' {
  const want = normalizeTeamName(teamName);
  if (!want) return 'unknown';
  const home = normalizeTeamName(game.homeTeam);
  const away = normalizeTeamName(game.awayTeam);
  if (home === want || home.includes(want)) return 'home';
  if (away === want || away.includes(want)) return 'away';
  return 'unknown';
}

/** W/D/L from the club's perspective; null when scores are missing. */
export function resultFor(game: ScheduleGame, teamName: string): 'W' | 'D' | 'L' | null {
  if (!game.completed || game.homeScore == null || game.awayScore == null) return null;
  const side = sideOf(game, teamName);
  const ours = side === 'away' ? game.awayScore : game.homeScore;
  const theirs = side === 'away' ? game.homeScore : game.awayScore;
  if (ours > theirs) return 'W';
  if (ours < theirs) return 'L';
  return 'D';
}

function kickoffLabel(iso: string | undefined): string {
  if (!iso) return 'Kickoff TBC';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Kickoff TBC';
  return d.toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const RESULT_STYLE: Record<'W' | 'D' | 'L', string> = {
  W: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  D: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  L: 'bg-red-500/15 text-red-400 border-red-500/30',
};

function MatchRow({ game, teamName, finished }: {
  game: ScheduleGame;
  teamName: string;
  finished?: boolean;
}) {
  const side = sideOf(game, teamName);
  const opponent =
    side === 'home' ? game.awayTeam : side === 'away' ? game.homeTeam : `${game.homeTeam} vs ${game.awayTeam}`;
  const venueTag = side === 'home' ? 'H' : side === 'away' ? 'A' : null;
  const result = finished ? resultFor(game, teamName) : null;

  const body = (
    <>
      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-[10px] font-bold text-muted-foreground">
        {venueTag ?? '—'}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-foreground">
          {side === 'home' ? `vs ${opponent}` : side === 'away' ? `@ ${opponent}` : opponent}
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {finished
            ? (game.statusDetail || 'Full time')
            : game.statusDetail && !/^\d{1,2}[/:.]/.test(game.statusDetail)
              ? game.statusDetail
              : kickoffLabel(game.date)}
        </span>
      </span>
      {finished ? (
        <span className="flex shrink-0 items-center gap-2">
          <span className="text-sm font-bold text-foreground">
            {game.homeScore != null && game.awayScore != null
              ? `${game.homeScore}–${game.awayScore}`
              : '—'}
          </span>
          {result && (
            <span className={`inline-flex h-6 w-6 items-center justify-center rounded-md border text-[11px] font-bold ${RESULT_STYLE[result]}`}>
              {result}
            </span>
          )}
        </span>
      ) : (
        <span className="shrink-0 text-xs font-semibold text-accent">
          {game.date && new Date(game.date).getTime() < Date.now() ? 'Live' : ''}
        </span>
      )}
    </>
  );

  const className =
    'flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5 transition-colors';

  if (!finished) {
    return (
      <Link to={`/match/${encodeURIComponent(game.id)}`} className={`${className} hover:border-accent/40`}>
        {body}
      </Link>
    );
  }
  return <div className={className}>{body}</div>;
}

function GroupList({ title, games, teamName, finished, emptyNote }: {
  title: string;
  games: ScheduleGame[];
  teamName: string;
  finished?: boolean;
  emptyNote: string;
}) {
  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
      {games.length ? (
        <div className="space-y-2">
          {games.map((g) => (
            <MatchRow key={g.id} game={g} teamName={teamName} finished={finished} />
          ))}
        </div>
      ) : (
        <p className="rounded-lg border border-border bg-surface px-3 py-2.5 text-xs text-muted-foreground">
          {emptyNote}
        </p>
      )}
    </div>
  );
}

export function TeamMatchesSection({ hub }: { hub: TeamHub }) {
  const [games, setGames] = useState<ScheduleGame[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    setGames(null);
    fetchTeamSchedule({ sportPath: hub.sportPath, slug: hub.leagueSlug, teamId: hub.espnTeamId }).then(
      (result) => {
        if (!cancelled) setGames(result);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [hub]);

  const groups = useMemo(() => (games ? groupTeamSchedule(games) : null), [games]);

  return (
    <section aria-label={`${hub.name} matches`} className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-foreground">{hub.shortName} matches</h2>
        {groups && groups.live.length > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-xs font-semibold text-red-400">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" aria-hidden="true" />
            Live now
          </span>
        )}
      </div>

      {!groups ? (
        <div role="status" className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading {hub.shortName} fixtures…
        </div>
      ) : groups.live.length === 0 && groups.upcoming.length === 0 && groups.finished.length === 0 ? (
        <p className="rounded-lg border border-border bg-surface px-3 py-4 text-sm text-muted-foreground">
          No fixtures available right now — the schedule feed may be unavailable or the season is between rounds.
        </p>
      ) : (
        <div className="space-y-5">
          {groups.live.length > 0 && (
            <GroupList
              title="Live now"
              games={groups.live}
              teamName={hub.name}
              emptyNote="No live matches right now."
            />
          )}
          <GroupList
            title="Upcoming"
            games={groups.upcoming}
            teamName={hub.name}
            emptyNote="No upcoming fixtures listed."
          />
          <GroupList
            title="Recent results"
            games={groups.finished}
            teamName={hub.name}
            finished
            emptyNote="No recent results yet."
          />
        </div>
      )}
    </section>
  );
}

export default TeamMatchesSection;
