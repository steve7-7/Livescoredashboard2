import React, { useEffect } from 'react';
import { Loader2, MessageSquareText } from 'lucide-react';
import { LiveMatch } from '@/app/data/sportsData';
import { classifyEvent } from '@/app/services/espnSummary';
import { useEspnSummary } from '@/app/hooks/useEspnSummary';

interface Props {
  match: LiveMatch;
  /**
   * Called when the load settles: true when real commentary is showing.
   * Mirrors MatchEventsTimeline so parents can treat the two uniformly.
   */
  onAvailability?: (available: boolean) => void;
  /** Max items rendered (newest first cut). Defaults to 30. */
  limit?: number;
}

/** Scoring plays outside soccer get the sport's ball instead of a soccer ball. */
const SCORING_ICON: Record<string, string> = {
  soccer: '⚽',
  basketball: '🏀',
  football: '🏈',
  baseball: '⚾',
  tennis: '🎾',
  hockey: '🏒',
};

/**
 * Key-moment icon for a commentary line, or null for routine play. "Goal
 * kick" needs an explicit carve-out — it contains the word "goal" but is the
 * opposite of a key moment.
 */
function highlightIconFor(text: string, sport: string): string | null {
  if (/^\s*goal kick\b/i.test(text)) return null;
  const kind = classifyEvent('', text, '', false);
  if (kind === 'goal') return SCORING_ICON[sport] ?? '⭐';
  if (kind === 'yellow') return '🟨';
  if (kind === 'red') return '🟥';
  return null;
}

/**
 * Minute-by-minute ESPN play-by-play for the match modal. Scheduled fixtures
 * render nothing — there is no commentary before kickoff. Finished matches
 * keep their full feed, so the modal doubles as a match report.
 */
export function MatchCommentary({ match, onAvailability, limit = 30 }: Props) {
  const isScheduled = match.status === 'scheduled';
  const { state, summary } = useEspnSummary(isScheduled ? null : match);

  useEffect(() => {
    if (state === 'ready') {
      onAvailability?.((summary?.commentary.length ?? 0) > 0);
    } else if (state === 'unavailable') {
      onAvailability?.(false);
    }
  }, [state, summary, onAvailability]);

  if (isScheduled) return null;

  const header = (
    <div className="mb-3 flex items-center justify-between">
      <div className="flex items-center gap-2">
        <MessageSquareText className="h-4 w-4 text-accent" />
        <span className="text-xs font-semibold uppercase text-gray-400">Live Commentary</span>
      </div>
      {summary?.statusState === 'in' ? (
        <span className="flex items-center gap-1.5 text-[10px] font-bold text-red-400">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" />
          UPDATING LIVE
        </span>
      ) : (
        <span className="text-[10px] font-semibold text-gray-500">via ESPN</span>
      )}
    </div>
  );

  if (state === 'idle' || state === 'loading') {
    return (
      <div className="rounded-lg bg-white/5 p-4">
        {header}
        <div className="flex items-center gap-2 text-sm text-gray-400">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          Loading commentary…
        </div>
      </div>
    );
  }

  if (state === 'unavailable' || !summary) {
    return (
      <div className="rounded-lg bg-white/5 p-4">
        {header}
        <p className="text-sm text-gray-400">Live commentary unavailable for this match.</p>
      </div>
    );
  }

  const items = summary.commentary;
  const visible = items.slice(0, limit);
  const hidden = items.length - visible.length;

  return (
    <div className="rounded-lg bg-white/5 p-4">
      {header}
      {items.length === 0 ? (
        <p className="text-sm text-gray-400">No commentary reported yet.</p>
      ) : (
        <>
          {hidden > 0 && (
            <p className="mb-2 text-xs text-gray-500">
              Showing latest {visible.length} of {items.length} updates
            </p>
          )}
          <ol className="max-h-80 space-y-1 overflow-y-auto">
            {visible.map((item) => {
              const icon = highlightIconFor(item.text, match.sport);
              return (
                <li
                  key={item.id}
                  className={`flex items-start gap-3 rounded-md px-2 py-1.5 ${
                    icon ? 'bg-white/[0.04]' : ''
                  }`}
                >
                  <span className="flex min-w-[52px] shrink-0 items-center gap-1.5">
                    {icon && (
                      <span aria-hidden="true" className="text-sm leading-none">
                        {icon}
                      </span>
                    )}
                    <span
                      className={`font-mono text-xs font-bold ${
                        icon ? 'text-accent' : 'text-gray-500'
                      }`}
                    >
                      {item.minute || '—'}
                    </span>
                  </span>
                  <span
                    className={`flex-1 text-[13px] leading-snug ${
                      icon ? 'font-semibold text-white' : 'text-gray-300'
                    }`}
                  >
                    {item.text}
                  </span>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}

export default MatchCommentary;
