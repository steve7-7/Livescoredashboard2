// Match Centre statistics tab: possession-led stat bars.
//
// Prefers ESPN's boxscore (live, quota-free); falls back to the provider's
// edge statistics for provider-sourced matches. Pre-match, stats simply
// don't exist yet — the panel says so instead of showing zeros.

import { BarChart3, Loader2 } from 'lucide-react';
import type { LiveMatch } from '@/app/data/sportsData';
import type { EspnSummary, EspnTeamStats } from '@/app/services/espnSummary';
import type { EspnSummaryLoadState } from '@/app/hooks/useEspnSummary';
import type { CentreSectionState } from '@/app/hooks/useMatchCentreData';
import {
  orderStats,
  homeBarWidth,
  type MatchStatistics,
} from '@/app/services/matchStatistics';

interface Props {
  match: LiveMatch;
  summary: EspnSummary | null;
  summaryState: EspnSummaryLoadState;
  edgeStats: MatchStatistics | null;
  edgeStatsState: CentreSectionState;
}

function shareWidths(home: number, away: number): [number, number] {
  const total = home + away;
  if (total <= 0) return [50, 50];
  const h = Math.max(4, Math.min(96, Math.round((home / total) * 100)));
  return [h, 100 - h];
}

function StatBar({
  label,
  home,
  away,
  homeWidth,
  homeColor,
  awayColor,
  featured,
}: {
  label: string;
  home: string | number;
  away: string | number;
  homeWidth: number;
  homeColor: string;
  awayColor: string;
  featured?: boolean;
}) {
  return (
    <div className={featured ? 'rounded-lg bg-accent/5 px-3 py-2' : 'py-2'}>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className={`font-mono font-bold tabular-nums ${featured ? 'text-base text-foreground' : 'text-foreground'}`}>
          {home}
        </span>
        <span className={`font-semibold uppercase tracking-wider text-muted-foreground ${featured ? 'text-xs' : 'text-[11px]'}`}>
          {label}
        </span>
        <span className={`font-mono font-bold tabular-nums ${featured ? 'text-base text-foreground' : 'text-foreground'}`}>
          {away}
        </span>
      </div>
      <div
        className={`flex overflow-hidden rounded-full bg-white/5 ${featured ? 'h-2.5' : 'h-1.5'}`}
        role="img"
        aria-label={`${label}: home ${home}, away ${away}`}
      >
        <div className="h-full" style={{ width: `${homeWidth}%`, backgroundColor: homeColor }} />
        <div className="h-full" style={{ width: `${100 - homeWidth}%`, backgroundColor: awayColor }} />
      </div>
    </div>
  );
}

function TeamsHeader({ home, away }: { home: string; away: string }) {
  return (
    <div className="mb-2 grid grid-cols-3 items-center gap-2 border-b border-border pb-2 text-xs font-bold">
      <span className="truncate text-left text-foreground">{home}</span>
      <span className="text-center uppercase tracking-wider text-muted-foreground">Stat</span>
      <span className="truncate text-right text-foreground">{away}</span>
    </div>
  );
}

const ESPN_STAT_ROWS: Array<{ label: string; key: keyof EspnTeamStats; suffix?: string }> = [
  { label: 'Possession', key: 'possession', suffix: '%' },
  { label: 'Shots', key: 'shots' },
  { label: 'Shots on target', key: 'shotsOnTarget' },
  { label: 'Corners', key: 'corners' },
  { label: 'Fouls', key: 'fouls' },
  { label: 'Yellow cards', key: 'yellowCards' },
  { label: 'Red cards', key: 'redCards' },
];

export function MatchStatsPanel({ match, summary, summaryState, edgeStats, edgeStatsState }: Props) {
  const homeColor = summary?.home.color ?? match.homeColor ?? '#f59e0b';
  const awayColor = summary?.away.color ?? match.awayColor ?? '#60a5fa';

  const espnStats =
    summary?.hasSoccerStats && summary.home.stats && summary.away.stats
      ? { home: summary.home.stats, away: summary.away.stats }
      : null;
  const edgeRows = !espnStats && edgeStats ? orderStats(edgeStats) : [];

  const loading =
    (summaryState === 'loading' || summaryState === 'idle') ||
    (edgeStatsState === 'loading' && !espnStats);

  if (!espnStats && edgeRows.length === 0 && loading) {
    return (
      <div className="rounded-xl border border-border bg-card p-6">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          Loading match statistics…
        </div>
      </div>
    );
  }

  if (!espnStats && edgeRows.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-center">
        <BarChart3 className="mx-auto h-8 w-8 text-muted-foreground" />
        <p className="mt-2 text-sm font-semibold text-foreground">
          {match.status === 'scheduled' ? 'Stats go live at kickoff' : 'Statistics unavailable'}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {match.status === 'scheduled'
            ? 'Possession, shots and the full stat sheet will appear here once the match starts.'
            : 'Neither ESPN nor the stats feed has numbers for this match yet.'}
        </p>
      </div>
    );
  }

  return (
    <section aria-label="Match statistics" className="rounded-xl border border-border bg-card p-5">
      {espnStats ? (
        <>
          <TeamsHeader
            home={summary?.home.abbreviation ?? match.homeTeam}
            away={summary?.away.abbreviation ?? match.awayTeam}
          />
          {ESPN_STAT_ROWS.map((row, i) => {
            const h = espnStats.home[row.key];
            const a = espnStats.away[row.key];
            const [hw] = shareWidths(h, a);
            return (
              <StatBar
                key={row.label}
                label={row.label}
                home={`${h}${row.suffix ?? ''}`}
                away={`${a}${row.suffix ?? ''}`}
                homeWidth={hw}
                homeColor={homeColor}
                awayColor={awayColor}
                featured={i === 0}
              />
            );
          })}
          <p className="mt-3 text-[10px] text-muted-foreground">Live team stats · ESPN</p>
        </>
      ) : (
        <>
          <TeamsHeader home={match.homeTeam} away={match.awayTeam} />
          {edgeRows.map((row, i) => (
            <StatBar
              key={row.label}
              label={row.label}
              home={row.home}
              away={row.away}
              homeWidth={homeBarWidth(row.home, row.away, row.label)}
              homeColor={homeColor}
              awayColor={awayColor}
              featured={i === 0}
            />
          ))}
        </>
      )}
    </section>
  );
}
