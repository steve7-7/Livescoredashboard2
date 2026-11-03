import { Trophy } from 'lucide-react';
import { useLeagueLeaders } from '@/app/hooks/useLeagueLeaders';

interface PlayerSpotlightProps {
  /** Basketball league key (`nba`, `wnba`, …) — follows the selected chip. */
  league: string;
  /** League name for the heading before the payload names itself. */
  leagueLabel: string;
  /** Caps the cards; the rail is short by design. */
  limit?: number;
}

function initials(name: string): string {
  const parts = (name || '?').trim().split(/\s+/);
  return ((parts[0]?.[0] || '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/**
 * The player rail beside the board.
 *
 * The reference layout puts "Player Details" down the right of the live board;
 * this is that column, with the one thing the app can honestly put there — the
 * league's own stat leaders, from the same `/api/leaders` table the leaders
 * section renders below (one shared request, see `useLeagueLeaders`).
 *
 * What it shows is what the feed returned: headshot, name, position, team and
 * the leader value in the category the table is currently on. It does not
 * invent a "champs" count or a matches total the payload never carried, and a
 * failed read says so instead of painting placeholder players.
 */
export function PlayerSpotlight({ league, leagueLabel, limit = 3 }: PlayerSpotlightProps) {
  const { data, loading, error } = useLeagueLeaders(league, limit);

  // The request already asks for `limit`, but the rail is short by contract: if
  // a payload carries more, the column still stops at the cap.
  const players = (data?.players ?? []).slice(0, limit);
  const heading = data?.name || leagueLabel;

  return (
    <aside
      aria-labelledby="player-spotlight-heading"
      data-testid="player-spotlight"
      className="rounded-xl border border-border bg-card p-3"
    >
      <div className="mb-3 flex items-center justify-between gap-2 px-1">
        <h2
          id="player-spotlight-heading"
          className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-text-tertiary"
        >
          <Trophy className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          Player Details
        </h2>
        {data?.label && (
          <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent">
            {data.label}
          </span>
        )}
      </div>

      {loading ? (
        <div className="space-y-2" aria-hidden="true">
          {Array.from({ length: limit }).map((_, index) => (
            <div key={index} className="h-24 animate-pulse rounded-lg bg-surface" />
          ))}
        </div>
      ) : error ? (
        <p className="rounded-lg border border-border bg-surface p-3 text-xs leading-5 text-text-secondary">
          Player leaders are unavailable right now.
        </p>
      ) : players.length === 0 ? (
        <p className="rounded-lg border border-border bg-surface p-3 text-xs leading-5 text-text-secondary">
          No {heading} leader data for this category yet.
        </p>
      ) : (
        <ol className="space-y-2">
          {players.map((player, index) => (
            <li
              key={`${player.name}-${index}`}
              className="flex items-center gap-2.5 rounded-lg border border-border bg-surface p-2"
            >
              <span className="relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-accent/15 text-xs font-bold text-accent">
                {initials(player.name)}
                {player.headshot && (
                  <img
                    decoding="async"
                    src={player.headshot}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 h-full w-full bg-surface object-cover object-top"
                    onError={(event) => {
                      event.currentTarget.style.display = 'none';
                    }}
                  />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-foreground">
                  {player.name}
                </span>
                <span className="block truncate text-[11px] text-text-tertiary">
                  {[player.position, player.team].filter(Boolean).join(' · ') || heading}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-sm font-bold tabular-nums text-accent">
                  {player.display}
                </span>
                {data?.label && (
                  <span className="block text-[10px] uppercase tracking-wide text-text-tertiary">
                    {data.label}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
    </aside>
  );
}

export default PlayerSpotlight;
