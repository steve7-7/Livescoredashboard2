// The first thing a visitor sees in the Overview: published match-day facts
// from ESPN or the match-detail provider. Keep these cards visible even when
// ESPN has no summary; never fill missing scorers or TV listings with guesses.

import { MapPin, Target, Trophy, Tv2 } from 'lucide-react';
import type { EspnScorerEntry, EspnSummary } from '@/app/services/espnSummary';
import type { MatchDetailExtra } from '@/app/services/matchDetail';
import { Crest } from '@/app/components/ui/Crest';

interface FactsMatch {
  homeTeam: string;
  awayTeam: string;
  status: string;
  sport?: string;
  venue?: string;
  broadcast?: string;
  homeColor?: string;
  awayColor?: string;
}

interface Props {
  match: FactsMatch;
  summary: EspnSummary | null;
  detail?: MatchDetailExtra | null;
  demo?: boolean;
  loadingSummary?: boolean;
  loadingDetail?: boolean;
}

function ScorerList({ entries }: { entries: EspnScorerEntry[] }) {
  return <ul className="min-w-0 space-y-1 break-words text-sm text-foreground">
    {entries.map((entry, index) => <li key={`${entry.name}-${entry.clock}-${index}`}>
      {entry.clock && <span className="mr-1 font-mono text-xs text-muted-foreground">{entry.clock}</span>}
      {entry.name}
    </li>)}
  </ul>;
}

export function MatchOverviewFacts({ match, summary, detail, demo = false,
  loadingSummary = false, loadingDetail = false }: Props) {
  const soccer = summary?.sportSlug
    ? summary.sportSlug.startsWith('soccer/')
    : match.sport === 'soccer';
  const venue = demo ? '' : detail?.venue?.trim() || summary?.venue?.trim() || match.venue?.trim() || '';
  const city = demo ? '' : detail?.city?.trim() || summary?.city?.trim() || '';
  const location = [venue, city && !venue.toLowerCase().includes(city.toLowerCase()) ? city : ''].filter(Boolean).join(', ');
  const broadcast = demo ? '' : summary?.broadcast?.trim() || match.broadcast?.trim() || '';
  const scorers = demo ? null : summary?.scorers;
  const hasScorers = Boolean(scorers?.home.length || scorers?.away.length);
  const homeLeader = demo ? null : summary?.home.topScorer;
  const awayLeader = demo ? null : summary?.away.topScorer;
  const hasLeaders = Boolean(homeLeader || awayLeader);
  const scheduled = summary?.statusState ? summary.statusState === 'pre' : match.status === 'scheduled';
  const venueMissing = demo ? 'Not available for demo fixtures' : loadingSummary || loadingDetail ? 'Checking provider…' : 'Not available from feeds';
  const broadcastMissing = demo ? 'Not available for demo fixtures' : loadingSummary ? 'Checking provider…' : 'Not available from feeds';

  return (
    <div className={`grid min-w-0 gap-4 ${soccer ? 'md:grid-cols-3' : ''}`}>
      <section aria-labelledby="overview-match-info" className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5">
        <h2 id="overview-match-info" className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
          <MapPin aria-hidden="true" className="h-4 w-4 shrink-0 text-accent" /> Match information
        </h2>
        <dl className="space-y-3 text-sm">
          <div className="flex min-w-0 items-start justify-between gap-3">
            <dt className="shrink-0 text-muted-foreground">Venue</dt>
            <dd className="min-w-0 break-words text-right text-foreground">{location || venueMissing}</dd>
          </div>
          <div className="flex min-w-0 items-start justify-between gap-3">
            <dt className="inline-flex shrink-0 items-center gap-1 text-muted-foreground"><Tv2 aria-hidden="true" className="h-3.5 w-3.5" /> Broadcast</dt>
            <dd className="min-w-0 break-words text-right text-foreground">{broadcast || broadcastMissing}</dd>
          </div>
        </dl>
        {broadcast && <p className="mt-3 text-xs text-muted-foreground">Provider listing · availability varies by region.</p>}
      </section>

      {soccer && <>
        <section aria-labelledby="overview-match-scorers" className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5">
          <h2 id="overview-match-scorers" className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
            <Target aria-hidden="true" className="h-4 w-4 shrink-0 text-accent" /> Match scorers
          </h2>
          {hasScorers && scorers ? (
            <div className="grid min-w-0 grid-cols-2 gap-3">
              {([
                { team: match.homeTeam, abbr: summary?.home.abbreviation, color: match.homeColor, entries: scorers.home, side: 'home' },
                { team: match.awayTeam, abbr: summary?.away.abbreviation, color: match.awayColor, entries: scorers.away, side: 'away' },
              ] as const).map(({ team, abbr, color, entries, side }) => <div key={side} className="min-w-0">
                <p className="mb-1 break-words text-xs font-semibold" style={{ color }}>{abbr || team}</p>
                {entries.length > 0 ? <ScorerList entries={entries} />
                  : <p className="text-xs text-muted-foreground">Not reported</p>}
              </div>)}
            </div>
          ) : <p className="text-sm text-muted-foreground">
            {demo ? 'No live scorers for demo fixtures.'
              : loadingSummary ? 'Checking published scorers…'
                : scheduled ? 'Scorers will appear after kickoff if reported.'
                  : 'Scorer names are unavailable from this match feed.'}
          </p>}
        </section>

        <section aria-labelledby="overview-team-leaders" className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5">
          <h2 id="overview-team-leaders" className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
            <Trophy aria-hidden="true" className="h-4 w-4 shrink-0 text-accent" /> Team top scorers <span className="text-xs font-normal text-muted-foreground">(season)</span>
          </h2>
          {hasLeaders ? <div className="grid min-w-0 gap-2 sm:grid-cols-2">
            {([
              { team: match.homeTeam, abbr: summary?.home.abbreviation, leader: homeLeader, color: match.homeColor, logo: summary?.home.logo, side: 'home' },
              { team: match.awayTeam, abbr: summary?.away.abbreviation, leader: awayLeader, color: match.awayColor, logo: summary?.away.logo, side: 'away' },
            ] as const).map(({ team, abbr, leader, color, logo, side }) => <div key={side}
              className="min-w-0 overflow-hidden rounded-lg border border-border/60 bg-surface">
              <p className="flex items-center gap-1.5 border-b border-border/60 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide"
                style={{ color }}>
                <Crest src={logo} alt={team} fallback={(abbr || team).slice(0, 3)} bgColor={color} size={12} />
                <span className="truncate">{abbr || team}</span>
              </p>
              {leader ? <div className="flex items-center gap-2.5 px-2.5 py-2">
                {/* Portrait block from the reference card — initials stand in
                    for a headshot this feed never publishes. */}
                <span aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-[11px] font-black text-accent">
                  {leader.name.trim().split(/\s+/).filter(Boolean).map((part) => part[0]).slice(0, 2).join('').toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold leading-tight text-foreground">{leader.name}</p>
                  <p className="font-mono text-[11px] font-bold text-accent-success">{leader.goals} goals</p>
                </div>
              </div> : <p className="px-2.5 py-2 text-xs text-muted-foreground">Not available</p>}
            </div>)}
          </div> : <p className="text-sm text-muted-foreground">
            {demo ? 'Season leaders are unavailable for demo fixtures.'
              : loadingSummary ? 'Checking published team leaders…'
                : 'Season scoring leaders are unavailable from this match feed.'}
          </p>}
        </section>
      </>}
    </div>
  );
}
