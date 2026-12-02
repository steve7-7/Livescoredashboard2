import { Trophy } from 'lucide-react';
import {
  useLeagueLeaders,
  statOptionsFor,
  isFootballLeague,
  type LeaderStat,
} from '@/app/hooks/useLeagueLeaders';
import { crestImageUrl } from '@/app/services/teamCrest';

function initials(name: string): string {
  const parts = (name || '?').trim().split(/\s+/);
  return ((parts[0]?.[0] || '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/** Heading fallback per league, so the section never says "NBA" while WNBA
 *  leaders load — and never before the first byte of the response arrives. */
const LEAGUE_NAMES: Record<string, string> = {
  nba: 'NBA',
  wnba: 'WNBA',
  'mens-college-basketball': 'NCAA Men',
  'womens-college-basketball': 'NCAA Women',
  nfl: 'NFL',
};

interface LeagueLeadersProps {
  league?: string;
  limit?: number;
  id?: string;
}

/**
 * Stat leaders for a league — points and rebounds for basketball, passing,
 * rushing and receiving yards for football.
 *
 * The tabs follow the sport, and shrink to the ones the payload actually
 * carried, so a tap can never land on an empty table on a week when ESPN has
 * not published a category yet.
 */
export default function LeagueLeaders({ league = 'nba', limit = 8, id }: LeagueLeadersProps) {
  const { data, loading, error, stat, setStat, options } = useLeagueLeaders(league, limit);
  // The API names the league once it answers; until then the page's own league
  // does, so the heading is right during the fetch on every basketball page.
  const leagueName = data?.name || LEAGUE_NAMES[league] || 'NBA';
  const football = isFootballLeague(league);

  /**
   * Tabs to offer. The server's `available` list wins when it has one and the
   * current tab is in it; otherwise every stat for the sport is offered and the
   * table answers for itself.
   */
  const tabs = (() => {
    const available = data?.available;
    if (!available || available.length === 0) return options;
    if (!available.includes(stat)) return options;
    return options.filter((option) => available.includes(option.key));
  })();

  const statMeta = statOptionsFor(league).find((option) => option.key === stat);
  const statLabel = data?.label || statMeta?.label || stat;

  return (
    <section id={id} aria-labelledby="league-leaders-heading" className="space-y-4">
      <div>
        <p className="section-title text-xs text-accent">Stat leaders</p>
        <h2 id="league-leaders-heading" className="mt-1 flex items-center gap-2 text-2xl font-semibold text-foreground">
          <Trophy className="h-5 w-5 text-accent" />
          {leagueName} League Leaders
        </h2>
        <p className="mt-2 text-sm text-text-secondary">
          {football
            ? 'Season leaders by volume — passing, rushing and receiving yards — live from ESPN.'
            : 'Top performers across key statistical categories, live from ESPN.'}
        </p>
      </div>

      {/* Stat tabs */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Stat categories">
        {tabs.map((s) => (
          <button
            key={s.key}
            role="tab"
            aria-selected={s.key === stat}
            onClick={() => setStat(s.key as LeaderStat)}
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
              s.key === stat
                ? 'bg-accent text-background'
                : 'border border-border bg-card text-foreground hover:bg-surface-raised'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-2 rounded-xl border border-border bg-card p-4" aria-hidden="true">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-14 animate-pulse rounded-lg bg-surface" />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-xl border border-border bg-card p-6 text-sm text-text-secondary">
          Live leader data is temporarily unavailable. Try again shortly.
        </div>
      ) : data && data.players.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[520px] text-left text-sm">
            <caption className="sr-only">
              {data.name} {data.label || statLabel} leaders
            </caption>
            <thead className="border-b border-border bg-surface text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Rank</th>
                <th className="px-4 py-3">Player</th>
                <th className="px-4 py-3">Team</th>
                <th className="px-4 py-3 text-center">{data.label || statLabel}</th>
              </tr>
            </thead>
            <tbody>
              {data.players.map((player, i) => (
                <tr key={`${player.name}-${i}`} className="border-b border-border/60 last:border-0 hover:bg-surface-raised">
                  <td className="px-4 py-3">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-accent/15 text-sm font-bold text-accent">
                      {i + 1}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent/15 text-xs font-bold text-accent">
                        {initials(player.name)}
                        {player.headshot && (
                          <img
                            decoding="async"
                            src={player.headshot}
                            alt=""
                            loading="lazy"
                            className="absolute inset-0 h-full w-full bg-surface object-cover object-top"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                          />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-foreground">{player.name}</p>
                        {player.position && (
                          <p className="text-xs text-muted-foreground">{player.position}</p>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex min-w-0 items-center gap-2">
                      {player.team_logo && (
                        <img
                          decoding="async"
                          src={crestImageUrl(player.team_logo, 20)}
                          alt=""
                          loading="lazy"
                          className="h-5 w-5 shrink-0 object-contain"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      )}
                      <span className="min-w-0 truncate text-text-secondary">{player.team}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className="inline-flex items-center justify-center rounded-lg bg-accent/15 px-3 py-1 text-sm font-bold text-accent">
                      {player.display}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card p-6 text-sm text-text-secondary">
          No leader data available for this stat right now.
        </div>
      )}
    </section>
  );
}
