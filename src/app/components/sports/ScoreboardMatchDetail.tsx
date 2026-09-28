import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Star, X } from 'lucide-react';
import type { LiveMatch } from '@/app/data/sportsData';
import { useEspnSummary } from '@/app/hooks/useEspnSummary';
import { MatchScoreHeader } from '@/app/components/match/MatchScoreHeader';
import { MatchStatsPanel } from '@/app/components/match/MatchStatsPanel';
import { MatchLineupsPanel } from '@/app/components/match/MatchLineupsPanel';
import { EspnMatchSummaryContent } from '@/app/components/EspnMatchSummary';

interface Props {
  match: LiveMatch;
  source?: string;
  isFavorite: boolean;
  onToggleFavorite: (match: LiveMatch) => void;
  onOpen: (match: LiveMatch) => void;
  onClose: () => void;
}

/** Mounted only for the selected desktop match; one summary poll serves all views. */
export default function ScoreboardMatchDetail({ match, source, isFavorite, onToggleFavorite, onOpen, onClose }: Props) {
  const demo = source === 'fallback-demo';
  const cached = source === 'cache' || source === 'espn-day';
  const result = useEspnSummary(match, {
    disabled: demo || cached,
    poll: match.status === 'live' || match.status === 'halftime',
    resolveScheduled: true,
  });
  const [section, setSection] = useState<'overview' | 'stats' | 'lineups'>('overview');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  const buttonClass = 'min-h-11 rounded-lg border border-border px-3 text-xs font-semibold text-foreground hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent';

  return (
    <section id="scoreboard-match-detail" aria-labelledby="scoreboard-detail-heading"
      className="space-y-3 rounded-xl border border-accent/25 bg-surface/50 p-3"
      onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}>
      <div className="flex items-center justify-between gap-2">
        <h3 ref={heading} tabIndex={-1} id="scoreboard-detail-heading" className="text-sm font-bold text-foreground focus:outline-none">Match preview</h3>
        <button type="button" onClick={onClose} aria-label="Close match preview" className={`${buttonClass} grid w-11 place-items-center`}><X className="h-4 w-4" /></button>
      </div>
      {demo && <p role="status" className="text-xs text-yellow-300">Demo fixture — not a current result. Live details are disabled.</p>}
      {cached && <p role="status" className="text-xs text-text-secondary">{source === 'cache' ? 'Cached scores — live details are paused.' : 'Date view — live details are paused. Open Match Centre for current details.'}</p>}
      <MatchScoreHeader match={match} summary={result.summary} detail={null} />
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={isFavorite} onClick={() => onToggleFavorite(match)} className={`${buttonClass} inline-flex items-center gap-2`}>
          <Star className={`h-4 w-4 ${isFavorite ? 'fill-yellow-400 text-yellow-400' : ''}`} />Follow teams
        </button>
        <button type="button" onClick={() => onOpen(match)} className={`${buttonClass} inline-flex items-center gap-2`}>Full Match Centre<ArrowUpRight className="h-4 w-4" /></button>
      </div>
      <div role="group" aria-label="Match preview sections" className="flex gap-1 rounded-lg bg-background p-1">
        {(['overview', 'stats', 'lineups'] as const).map((item) => (
          <button key={item} type="button" aria-pressed={section === item} aria-controls="scoreboard-detail-content" onClick={() => setSection(item)}
            className={`min-h-11 flex-1 rounded-md px-2 text-xs font-semibold capitalize focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${section === item ? 'bg-accent/15 text-accent' : 'text-text-secondary hover:bg-white/5'}`}>{item}</button>
        ))}
      </div>
      <div id="scoreboard-detail-content">
        {section === 'overview' && (demo || cached
          ? <p className="p-3 text-sm text-text-secondary">Live events are unavailable in this view.</p>
          : <EspnMatchSummaryContent match={match} result={result} hideFacts />)}
        {section === 'stats' && (cached ? <p className="p-3 text-sm text-text-secondary">Statistics are paused in this view. Open Match Centre for current details.</p> : <MatchStatsPanel match={match} summary={result.summary} summaryState={result.state} edgeStats={null} edgeStatsState="unavailable" disabled={demo} />)}
        {section === 'lineups' && (cached
          ? <p className="p-3 text-sm text-text-secondary">Lineups are paused in this view. Open Match Centre for current details.</p>
          : <MatchLineupsPanel match={match} disabled={demo} summary={result.summary} summaryState={result.state} onRefreshSummary={result.refresh} />)}
      </div>
    </section>
  );
}
