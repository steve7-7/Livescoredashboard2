import React, { useEffect } from 'react';
import { Activity, Loader2 } from 'lucide-react';
import { LiveMatch } from '@/app/data/sportsData';
import { EspnTimelineEvent } from '@/app/services/espnSummary';
import { useEspnSummary } from '@/app/hooks/useEspnSummary';

interface Props {
  match: LiveMatch;
  /**
   * Called when the load settles: true when real events are showing. Lets the
   * parent fall back to another events source only when ESPN has nothing.
   */
  onAvailability?: (available: boolean) => void;
  /** Max events rendered (latest first cut). Defaults to 25. */
  limit?: number;
}

const KIND_ICON: Record<EspnTimelineEvent['kind'], string> = {
  goal: '⚽',
  yellow: '🟨',
  red: '🟥',
  substitution: '🔄',
  other: '•',
};

/** Scoring plays outside soccer get the sport's ball instead of a soccer ball. */
const SCORING_ICON: Record<string, string> = {
  soccer: '⚽',
  basketball: '🏀',
  football: '🏈',
  baseball: '⚾',
  tennis: '🎾',
  hockey: '🏒',
};

const KIND_LABEL: Record<EspnTimelineEvent['kind'], string> = {
  goal: 'Goal',
  yellow: 'Yellow card',
  red: 'Red card',
  substitution: 'Substitution',
  other: 'Event',
};

function iconFor(kind: EspnTimelineEvent['kind'], sport: string): string {
  if (kind === 'goal') return SCORING_ICON[sport] ?? '⭐';
  return KIND_ICON[kind];
}

function labelFor(kind: EspnTimelineEvent['kind'], sport: string): string {
  if (kind === 'goal' && sport !== 'soccer') return 'Score';
  return KIND_LABEL[kind];
}

/**
 * Compact key-events timeline (goals, cards, substitutions) for the match
 * modal. Scheduled fixtures render nothing — there are no events yet.
 */
export function MatchEventsTimeline({ match, onAvailability, limit = 25 }: Props) {
  const isScheduled = match.status === 'scheduled';
  const { state, summary } = useEspnSummary(isScheduled ? null : match);

  useEffect(() => {
    if (state === 'ready') {
      onAvailability?.((summary?.timeline.length ?? 0) > 0);
    } else if (state === 'unavailable') {
      onAvailability?.(false);
    }
  }, [state, summary, onAvailability]);

  if (isScheduled) return null;

  const header = (
    <div className="mb-3 flex items-center justify-between">
      <div className="flex items-center gap-2">
        <Activity className="h-4 w-4 text-accent" />
        <span className="text-xs font-semibold uppercase text-gray-400">Match Events</span>
      </div>
      <span className="text-[10px] font-semibold text-gray-500">Live via ESPN</span>
    </div>
  );

  if (state === 'idle' || state === 'loading') {
    return (
      <div className="rounded-lg bg-white/5 p-4">
        {header}
        <div className="flex items-center gap-2 text-sm text-gray-400">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          Loading match events…
        </div>
      </div>
    );
  }

  if (state === 'unavailable' || !summary) {
    return (
      <div className="rounded-lg bg-white/5 p-4">
        {header}
        <p className="text-sm text-gray-400">Match events unavailable for this match.</p>
      </div>
    );
  }

  const timeline = summary.timeline;
  const visible = timeline.slice(-limit);
  const hidden = timeline.length - visible.length;

  return (
    <div className="rounded-lg bg-white/5 p-4">
      {header}
      {timeline.length === 0 ? (
        <p className="text-sm text-gray-400">No key events reported yet.</p>
      ) : (
        <>
          {hidden > 0 && (
            <p className="mb-2 text-xs text-gray-500">
              Showing latest {visible.length} of {timeline.length} events
            </p>
          )}
          <ol className="max-h-80 space-y-2 overflow-y-auto">
            {visible.map((ev) => (
              <li
                key={ev.id}
                aria-label={`${labelFor(ev.kind, match.sport)} ${ev.minute || ''}`.trim()}
                className="flex items-start gap-3 border-b border-white/5 py-2 last:border-0"
              >
                <span className="flex min-w-[52px] shrink-0 items-center gap-1.5">
                  <span aria-hidden="true" className="text-sm leading-none">
                    {iconFor(ev.kind, match.sport)}
                  </span>
                  <span className="font-mono text-xs font-bold text-accent">
                    {ev.minute || '—'}
                  </span>
                </span>
                <span className="flex-1 text-sm text-white">{ev.text}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

export default MatchEventsTimeline;
