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
  type MatchStatistics,
} from '@/app/services/matchStatistics';

interface Props {
  match: LiveMatch;
  summary: EspnSummary | null;
  summaryState: EspnSummaryLoadState;
  edgeStats: MatchStatistics | null;
  edgeStatsState: CentreSectionState;
  disabled?: boolean;
}

/** Only compare plain numeric values. Ratios (e.g. 38-82), clocks and
 * missing values remain text instead of misleading percentage bars. */
function comparisonWidth(home: string | null, away: string | null): number | null {
  if (home == null || away == null || !/^\d+(?:\.\d+)?%?$/.test(home) || !/^\d+(?:\.\d+)?%?$/.test(away)) return null;
  const h = parseFloat(home), a = parseFloat(away);
  return h + a > 0 ? h / (h + a) * 100 : null;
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
  homeWidth: number | null;
  homeColor: string;
  awayColor: string;
  featured?: boolean;
}) {
  return (
    <div className={featured ? 'rounded-lg bg-accent/5 px-3 py-2' : 'py-2'}>
      <div className="mb-1 grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)] items-center gap-2 break-words text-xs">
        <span className={`font-mono font-bold tabular-nums ${featured ? 'text-base text-foreground' : 'text-foreground'}`}>
          {home}
        </span>
        <span className={`text-center font-semibold uppercase tracking-wider text-muted-foreground ${featured ? 'text-xs' : 'text-[11px]'}`}>
          {label}
        </span>
        <span className={`font-mono font-bold tabular-nums ${featured ? 'text-base text-foreground' : 'text-foreground'}`}>
          {away}
        </span>
      </div>
      {homeWidth != null && <div
        className={`flex overflow-hidden rounded-full bg-white/5 ${featured ? 'h-2.5' : 'h-1.5'}`}
        role="img"
        aria-label={`${label}: home ${home}, away ${away}`}
      >
        <div className="h-full" style={{ width: `${homeWidth}%`, backgroundColor: homeColor }} />
        <div className="h-full" style={{ width: `${100 - homeWidth}%`, backgroundColor: awayColor }} />
      </div>}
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

export function MatchStatsPanel({ match, summary, summaryState, edgeStats, edgeStatsState, disabled = false }: Props) {
  const homeColor = summary?.home.color ?? match.homeColor ?? '#f59e0b';
  const awayColor = summary?.away.color ?? match.awayColor ?? '#60a5fa';
  // Legacy summaries can still carry the typed soccer subset. Current
  // summaries preserve all published team statistics, regardless of sport.
  const legacyRows = summary?.hasSoccerStats ? ESPN_STAT_ROWS.map(row => {
    const h = summary.home.stats?.[row.key], a = summary.away.stats?.[row.key];
    return { key: row.key, label: row.label, home: h == null ? null : `${h}${row.suffix ?? ''}`,
      away: a == null ? null : `${a}${row.suffix ?? ''}` };
  }).filter(row => row.home != null || row.away != null) : [];
  const espnRows = summary?.teamStatistics?.length ? summary.teamStatistics : legacyRows;
  const rows = disabled ? [] : espnRows.length ? espnRows : edgeStats ? orderStats(edgeStats) : [];
  const loading = !disabled && (summaryState === 'loading' || edgeStatsState === 'loading');
  const scheduled = summary?.statusState ? summary.statusState === 'pre' : match.status === 'scheduled';

  if (rows.length === 0 && loading) {
    return <div role="status" className="rounded-xl border border-border bg-card p-6 text-sm text-white">
      <Loader2 className="mr-2 inline h-4 w-4 animate-spin text-accent" /> Loading match statistics…
    </div>;
  }
  if (rows.length === 0) {
    return <div className="rounded-xl border border-border bg-card p-6 text-center">
      <BarChart3 className="mx-auto h-8 w-8 text-white" />
      <p className="mt-2 text-sm font-semibold text-foreground">Statistics unavailable</p>
      <p className="mt-1 text-xs text-white">
        {disabled ? 'Live statistics are unavailable for demo fixtures.'
          : scheduled ? 'Statistics may become available after kickoff, depending on provider coverage.'
          : 'No published statistics could be loaded for this match. Coverage varies by competition.'}
      </p>
    </div>;
  }
  return <section aria-label="Match statistics" className="rounded-xl border border-border bg-card p-4 sm:p-5">
    <TeamsHeader home={summary?.home.abbreviation ?? match.homeTeam} away={summary?.away.abbreviation ?? match.awayTeam} />
    {rows.map((row) => <StatBar key={row.label} label={row.label}
      home={row.home ?? '—'} away={row.away ?? '—'}
      homeWidth={comparisonWidth(row.home, row.away)} homeColor={homeColor} awayColor={awayColor}
      featured={row.label.toLowerCase() === 'possession'} />)}
    <p className="mt-3 text-xs text-white">Published team statistics · {espnRows.length ? 'ESPN' : 'Stats provider'} · — means not reported</p>
  </section>;
}
