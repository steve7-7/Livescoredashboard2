import React from 'react';
import { Activity, Check, Clock3, Pause, Star } from 'lucide-react';
import { LiveMatch } from '@/app/data/sportsData';
import { formatKickoffTime, formatMatchDay } from '@/app/services/matchTime';
import { useScoreFlash } from '@/app/hooks/useScoreFlash';

/**
 * Small team badge for score-list rows. The provider logo rides on top of a
 * colored initials chip (team color + abbreviation), so rows missing a crest
 * — or linking to a dead one — still read like the cards: an onError on the
 * img just reveals the chip underneath, no swap logic needed.
 */
const MiniLogo: React.FC<{
  src?: string;
  color?: string;
  fallback: string;
}> = ({ src, color, fallback }) => (
  <span
    className="relative flex h-[18px] w-[18px] shrink-0 items-center justify-center overflow-hidden rounded-full sm:h-5 sm:w-5"
    style={{ backgroundColor: color || '#64748B' }}
    aria-hidden="true"
  >
    <span className="text-[7px] font-black text-white">{fallback.slice(0, 3).toUpperCase()}</span>
    {src && (
      <img
        loading="lazy"
        decoding="async"
        src={src}
        alt=""
        className="absolute inset-0 h-full w-full rounded-full bg-white/95 object-contain p-px"
        onError={(e) => {
          e.currentTarget.style.display = 'none';
        }}
      />
    )}
  </span>
);

/**
 * The match row card shared by the dashboard's Live | Upcoming | Finished
 * panels and Match Center's phone list. The homepage variant is a strict
 * 3-column match grid — home (5/12) | score & timing (2/12) | away (5/12) —
 * with everything the row carries kept in place: status + minute/kickoff ride
 * under the score in the center box, the league/kickoff-day context stays on
 * its own line below, and the favorite button remains at the row edge.
 *
 * `sourceBadge` relabels the status box when the data is not live (demo or
 * cached) so a stand-in score is never passed off as in-play. Tapping the row
 * opens the same match modal the full cards do.
 */
export const CompactScoreRow: React.FC<{
  match: LiveMatch;
  isFavorite: boolean;
  onToggleFavorite: (match: LiveMatch) => void;
  onClick: (match: LiveMatch) => void;
  testId?: string;
  homepage?: boolean;
  /** 'demo' | 'cached' — overrides the status label when the feed is a stand-in. */
  sourceBadge?: 'demo' | 'cached';
}> = ({ match, isFavorite, onToggleFavorite, onClick, testId, homepage = false, sourceBadge }) => {
  // A score that moved between refreshes washes green for a beat.
  const scoreChanged = useScoreFlash(match.homeScore, match.awayScore);
  const showScore = match.status !== 'scheduled';
  const statusCopy = sourceBadge
    ? sourceBadge === 'demo'
      ? 'Demo'
      : 'Cached'
    : match.status === 'live'
      ? 'Live'
      : match.status === 'halftime'
        ? 'Half time'
        : match.status === 'final'
          ? 'Finished'
          : 'Upcoming';
  const StatusIcon = sourceBadge
    ? Clock3
    : match.status === 'live'
      ? Activity
      : match.status === 'halftime'
        ? Pause
        : match.status === 'final'
          ? Check
          : Clock3;
  const statusTone = sourceBadge
    ? 'text-yellow-300'
    : match.status === 'live'
      ? 'text-accent-success'
      : match.status === 'halftime'
        ? 'text-amber-300'
        : match.status === 'scheduled'
          ? 'text-accent'
          : 'text-text-tertiary';
  const kickoffDateLabel = match.status === 'scheduled'
    ? (match.kickoffAt ? formatMatchDay(match.kickoffAt) : match.scheduleDate)
    : undefined;
  const fallbackKickoffTime = match.scheduleDate && match.time.toLocaleLowerCase().startsWith(match.scheduleDate.toLocaleLowerCase())
    ? match.time.slice(match.scheduleDate.length).replace(/^[,·\s—-]+/, '')
    : match.time;
  const statusDetail = match.status === 'live'
    ? match.minute ?? match.time
    : match.status === 'scheduled'
      ? (match.kickoffAt ? formatKickoffTime(match.kickoffAt) : fallbackKickoffTime) || 'Time TBD'
      : match.time;
  const compactStatusLabel =
    match.status === 'live'
      ? match.minute ?? match.time
      : match.status === 'halftime'
        ? 'HT'
        : match.status === 'final'
          ? 'FT'
          : match.time;

  // A row is a role="button" full of fragments; give it one plain-language
  // name so screen readers and name queries hear the scoreline, not the parts.
  const ariaLabel = [
    sourceBadge === 'demo' ? 'Demo match: ' : sourceBadge === 'cached' ? 'Cached match: ' : '',
    match.status === 'scheduled'
      ? `${match.homeTeam} versus ${match.awayTeam}`
      : `${match.homeTeam} ${match.homeScore} to ${match.awayScore} ${match.awayTeam}`,
    statusDetail ? `, ${statusDetail}` : '',
  ].join('');

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={ariaLabel}
      onClick={() => onClick(match)}
      onKeyDown={(e) => {
        // A keypress on the nested Favorite button must not open the match.
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onClick(match);
        }
      }}
      data-testid={testId}
      className={`flex w-full items-center gap-2.5 rounded-lg border border-border bg-surface px-3 py-2.5 text-left transition-colors hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent active:bg-surface-raised sm:gap-4 sm:px-4 sm:py-3 ${scoreChanged ? 'goal-flash' : ''}`}
    >
      {homepage ? (
        <div className="min-w-0 flex-1">
          <div className="grid grid-cols-12 items-center gap-1">
            {/* 1. HOME TEAM — right-aligned so it anchors cleanly against the score */}
            <div className="col-span-5 flex items-center justify-end gap-2.5 text-right">
              <span className="min-w-0 truncate text-sm font-semibold leading-tight text-foreground">
                {match.homeTeam}
              </span>
              <MiniLogo src={match.homeLogo} color={match.homeColor} fallback={match.homeAbbr} />
            </div>

            {/* 2. SCORES & TIMING — perfectly centered regardless of text width */}
            <div className="col-span-2 mx-auto flex min-w-[56px] flex-col items-center justify-center rounded-lg bg-surface-raised/60 px-2 py-1">
              <span className="text-base font-black tabular-nums tracking-wider text-foreground">
                {showScore ? `${match.homeScore} - ${match.awayScore}` : 'v'}
              </span>
              <span className={`flex items-center gap-1 text-[10px] font-bold leading-tight ${statusTone}`}>
                <StatusIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="min-w-0 truncate">{statusCopy}</span>
              </span>
              {statusDetail && (
                match.status === 'scheduled' && match.kickoffAt ? (
                  <time
                    dateTime={match.kickoffAt}
                    title="Kickoff shown in your local time"
                    className="block max-w-full truncate text-[10px] font-semibold tabular-nums text-text-secondary"
                  >
                    {statusDetail}
                  </time>
                ) : (
                  <span className="block max-w-full truncate text-[10px] font-semibold tabular-nums text-text-secondary">
                    {statusDetail}
                  </span>
                )
              )}
            </div>

            {/* 3. AWAY TEAM — left-aligned so it anchors cleanly against the score */}
            <div className="col-span-5 flex items-center justify-start gap-2.5 text-left">
              <MiniLogo src={match.awayLogo} color={match.awayColor} fallback={match.awayAbbr} />
              <span className="min-w-0 truncate text-sm font-semibold leading-tight text-foreground">
                {match.awayTeam}
              </span>
            </div>
          </div>

          {/* League / kickoff-day context line (kept from the previous row) */}
          <div className="mt-1 flex items-center justify-center gap-1.5 text-[10px] uppercase tracking-wide text-text-tertiary">
            {kickoffDateLabel && (
              <>
                <span
                  title={kickoffDateLabel}
                  className="min-w-0 truncate normal-case tracking-normal"
                >
                  {kickoffDateLabel}
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span className="min-w-0 truncate">
              {match.league}
              {match.note ? ` · ${match.note}` : ''}
            </span>
          </div>
        </div>
      ) : (
        <>
          <span
            className={`w-14 shrink-0 text-[11px] font-bold tabular-nums ${
              match.status === 'live' ? 'text-accent-success' : 'text-text-tertiary'
            }`}
          >
            {compactStatusLabel || '—'}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground sm:text-sm">
              <MiniLogo src={match.homeLogo} color={match.homeColor} fallback={match.homeAbbr} />
              <span className="min-w-0 truncate">{match.homeTeam}</span>
              {showScore ? (
                <span className="shrink-0 tabular-nums text-accent">
                  {match.homeScore}-{match.awayScore}
                </span>
              ) : (
                <span className="shrink-0 text-text-tertiary">v</span>
              )}
              <span className="min-w-0 truncate text-right">{match.awayTeam}</span>
              <MiniLogo src={match.awayLogo} color={match.awayColor} fallback={match.awayAbbr} />
            </span>
            <span className="mt-0.5 block truncate text-[10px] uppercase tracking-wide text-text-tertiary">
              {match.league}
              {match.note ? ` · ${match.note}` : ''}
            </span>
          </span>
        </>
      )}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleFavorite(match);
        }}
        aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
        aria-pressed={isFavorite}
        className={`shrink-0 rounded-md transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent active:bg-white/10 ${
          homepage ? 'grid min-h-11 min-w-11 place-items-center' : 'p-1.5'
        }`}
      >
        <Star
          className={`h-4 w-4 ${
            isFavorite ? 'fill-yellow-400 text-yellow-400' : 'text-text-tertiary'
          }`}
        />
      </button>
    </div>
  );
};

export default CompactScoreRow;
