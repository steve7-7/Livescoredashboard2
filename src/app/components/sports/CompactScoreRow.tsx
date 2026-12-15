import React from 'react';
import { Activity, Check, Clock3, Pause, Pin, Star } from 'lucide-react';
import { LiveMatch } from '@/app/data/sportsData';
import { formatKickoffTime, formatMatchDay, matchProgressPercent, relativeKickoffLabel } from '@/app/services/matchTime';
import type { ScoreboardDensity } from '@/app/hooks/useScoreboardDensity';
import { useScoreFlash } from '@/app/hooks/useScoreFlash';
import { crestImageUrl } from '@/app/services/teamCrest';

/**
 * Small team badge for score-list rows. The provider logo rides on top of a
 * colored initials chip (team color + abbreviation), so rows missing a crest
 * — or linking to a dead one — still read like the cards: an onError on the
 * img just reveals the chip underneath, no swap logic needed.
 */
export const MiniLogo: React.FC<{
  src?: string;
  color?: string;
  fallback: string;
  large?: boolean;
  className?: string;
}> = ({ src, color, fallback, large = false, className = '' }) => (
  <span
    className={`${className} relative flex shrink-0 items-center justify-center overflow-hidden rounded-full ${large ? 'h-7 w-7 sm:h-8 sm:w-8' : 'h-[18px] w-[18px] sm:h-5 sm:w-5'}`}
    style={{ backgroundColor: color || '#64748B' }}
    aria-hidden="true"
  >
    <span className="text-[7px] font-black text-white">{fallback.slice(0, 3).toUpperCase()}</span>
    {src && (
      <img
        loading="lazy"
        decoding="async"
        src={crestImageUrl(src, large ? 32 : 20)}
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
  selected?: boolean;
  density?: ScoreboardDensity;
  isPinned?: boolean;
  pinLimitReached?: boolean;
  onTogglePin?: (match: LiveMatch) => void;
  /** 'demo' | 'cached' — overrides the status label when the feed is a stand-in. */
  sourceBadge?: 'demo' | 'cached';
  /** Ticking wall clock (ms) used to refresh the relative kickoff countdown. */
  nowTs?: number;
  /** Mini-hero treatment (HomeOverview panels): gradient card, league line on
   * top, favorite star top-right, large crests, generous p-4 padding. */
  cardStyle?: boolean;
}> = ({ match, isFavorite, onToggleFavorite, onClick, testId, homepage = false, sourceBadge, selected = false, density = 'compact', isPinned = false, pinLimitReached = false, onTogglePin, nowTs, cardStyle = false }) => {
  const comfortable = homepage && density === 'comfortable';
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

  // Live-progress bar: only when the feed ships a real minute clock (or the
  // interval). Period clocks get no bar — there is no honest percentage.
  const progressPct =
    match.status === 'halftime'
      ? 50
      : match.status === 'live'
        ? matchProgressPercent(match.minute ?? match.time)
        : undefined;

  // Relative kickoff countdown ("in 2h 15m"), refreshed by the panel's clock.
  const countdown = match.status === 'scheduled'
    ? relativeKickoffLabel(match.kickoffAt, nowTs)
    : undefined;

  // A settled result leads the eye: the winner stays full-strength, the loser
  // dims. A draw dims neither side.
  const winnerSide =
    match.status === 'final' && match.homeScore !== match.awayScore
      ? match.homeScore > match.awayScore ? 'home' : 'away'
      : null;
  const teamTone = (side: 'home' | 'away') =>
    winnerSide === null ? 'text-foreground' : winnerSide === side ? 'text-foreground' : 'text-text-tertiary';

  // Mini-hero cards carry the same crest size as the featured card.
  const crestLarge = comfortable || cardStyle;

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
      aria-expanded={selected ? true : undefined}
      aria-controls={selected ? 'scoreboard-match-detail' : undefined}
      onClick={(event) => { event.currentTarget.focus({ preventScroll: true }); onClick(match); }}
      onKeyDown={(e) => {
        // A keypress on the nested Favorite button must not open the match.
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onClick(match);
        }
      }}
      data-testid={testId}
      data-density={homepage ? density : undefined}
      className={`${cardStyle
        ? 'flex w-full flex-col items-stretch gap-2.5 rounded-lg border border-accent/25 bg-gradient-to-br from-accent/10 via-transparent to-transparent p-4 text-left transition-colors hover:border-accent/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent'
        : `${homepage ? 'relative ' : ''}flex w-full items-center gap-2.5 rounded-lg border border-border bg-surface text-left transition-colors hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent active:bg-surface-raised ${homepage ? (comfortable ? 'gap-3 px-3 py-4 sm:px-4 sm:py-5' : 'gap-3 px-3 py-2.5 sm:px-4 sm:py-3') : 'px-3 py-2.5 sm:gap-4 sm:px-4 sm:py-3'}`} ${selected ? 'ring-2 ring-accent/60 bg-accent/5' : ''} ${scoreChanged ? 'goal-flash' : ''}`}
    >
      {homepage ? (
        <div className="min-w-0 flex-1">
          {cardStyle && (
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-[10px] font-semibold uppercase tracking-wide text-text-tertiary">
                {match.league}
                {match.note ? ` · ${match.note}` : ''}
              </span>
              <div className="flex shrink-0 items-center">
                {kickoffDateLabel && (
                  <span title={kickoffDateLabel} className="mr-0.5 text-[10px] font-semibold text-text-tertiary">
                    {kickoffDateLabel}
                  </span>
                )}
                {onTogglePin && (
                  <button
                    type="button"
                    aria-label={`${isPinned ? 'Unpin' : 'Pin'} match: ${match.homeTeam} vs ${match.awayTeam}`}
                    aria-pressed={isPinned}
                    disabled={!isPinned && pinLimitReached}
                    title={!isPinned && pinLimitReached ? 'Unpin a match from the tray to make room' : 'Pinning does not follow teams'}
                    onClick={(event) => { event.stopPropagation(); onTogglePin(match); }}
                    className={`grid min-h-11 min-w-11 place-items-center rounded-md transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-35 ${isPinned ? 'text-accent' : 'text-text-tertiary'}`}
                  >
                    <Pin aria-hidden="true" className={`h-4 w-4 ${isPinned ? 'fill-current' : ''}`} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFavorite(match);
                  }}
                  aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                  aria-pressed={isFavorite}
                  className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-md transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <Star
                    className={`h-4 w-4 ${
                      isFavorite ? 'fill-yellow-400 text-yellow-400' : 'text-text-tertiary'
                    }`}
                  />
                </button>
              </div>
            </div>
          )}
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-1.5 sm:items-center sm:gap-2">
            {/* 1. HOME TEAM — mini-hero cards stack the crest over the name;
                dashboard rows keep the compact crest-at-side treatment. */}
            <div className={`flex min-w-0 ${cardStyle ? 'flex-col items-center gap-1 text-center' : 'items-center justify-end gap-1.5 text-right max-sm:flex-col-reverse max-sm:justify-start max-sm:text-center sm:gap-2.5'}`}>
              {cardStyle && <MiniLogo src={match.homeLogo} color={match.homeColor} fallback={match.homeAbbr} large={crestLarge} />}
              <span className={`min-w-0 font-semibold leading-tight ${teamTone('home')} ${cardStyle ? 'w-full break-words text-xs text-center sm:text-sm' : comfortable ? 'break-words text-sm sm:text-base' : 'line-clamp-2 w-full break-words text-[13px] max-sm:text-center sm:line-clamp-none sm:w-auto sm:truncate sm:text-sm'}`}>
                {match.homeTeam}
              </span>
              {!cardStyle && <MiniLogo src={match.homeLogo} color={match.homeColor} fallback={match.homeAbbr} large={crestLarge} />}
            </div>

            {/* 2. SCORES & TIMING — perfectly centered regardless of text width */}
            <div className="mx-auto flex min-w-[56px] max-w-[5.5rem] flex-col max-sm:self-center items-center justify-center rounded-lg bg-surface-raised/60 px-2 py-1">
              <span className={`whitespace-nowrap font-black tabular-nums tracking-wider text-foreground ${comfortable ? 'text-lg sm:text-xl' : 'text-base'} ${scoreChanged ? 'score-pop' : ''}`}>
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
              {countdown && (
                <span className="mt-0.5 max-w-full truncate rounded-full bg-accent/10 px-1.5 text-[9px] font-bold uppercase tracking-wide text-accent">
                  {countdown}
                </span>
              )}
              {progressPct !== undefined && (
                <span aria-hidden="true" className="mt-1 block h-0.5 w-full overflow-hidden rounded-full bg-white/10">
                  <span
                    className="block h-full animate-pulse rounded-full bg-accent-success"
                    style={{ width: `${progressPct}%` }}
                  />
                </span>
              )}
            </div>

            {/* 3. AWAY TEAM — mirrored from home for centered mini-hero cards. */}
            <div className={`flex min-w-0 ${cardStyle ? 'flex-col items-center gap-1 text-center' : 'items-center justify-start gap-1.5 text-left max-sm:flex-col max-sm:text-center sm:gap-2.5'}`}>
              <MiniLogo src={match.awayLogo} color={match.awayColor} fallback={match.awayAbbr} large={crestLarge} />
              <span className={`min-w-0 font-semibold leading-tight ${teamTone('away')} ${cardStyle ? 'w-full break-words text-xs text-center sm:text-sm' : comfortable ? 'break-words text-sm sm:text-base' : 'line-clamp-2 w-full break-words text-[13px] max-sm:text-center sm:line-clamp-none sm:w-auto sm:truncate sm:text-sm'}`}>
                {match.awayTeam}
              </span>
            </div>
          </div>

          {/* League / kickoff-day context line — mini-hero cards carry it on
              top instead, so it is skipped here for them. */}
          {!cardStyle && <div className="mt-1 flex items-center justify-center gap-1.5 text-[10px] uppercase tracking-wide text-text-tertiary max-sm:min-h-11 max-sm:justify-start max-sm:pr-[5.75rem]">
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
          </div>}
        </div>
      ) : (
        <>
          <span
            className={`w-14 shrink-0 text-[11px] font-bold tabular-nums max-sm:hidden ${
              match.status === 'live' ? 'text-accent-success' : 'text-text-tertiary'
            }`}
          >
            {compactStatusLabel || '—'}
          </span>
          <span className="min-w-0 flex-1">
            {/* Phones: a two-line scoreboard (home over away, score on the right) so
                names get the full row instead of being squeezed between crests. */}
            <span className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground max-sm:grid max-sm:grid-cols-[auto_minmax(0,1fr)_auto] max-sm:gap-x-2 max-sm:gap-y-1 sm:text-sm">
              <MiniLogo className="max-sm:col-start-1 max-sm:row-start-1" src={match.homeLogo} color={match.homeColor} fallback={match.homeAbbr} large={comfortable} />
              <span className={`min-w-0 truncate max-sm:col-start-2 max-sm:row-start-1 ${teamTone('home')}`}>{match.homeTeam}</span>
              {showScore ? (
                <span className="shrink-0 tabular-nums text-accent max-sm:col-start-3 max-sm:row-span-2 max-sm:row-start-1 max-sm:self-center max-sm:text-base">
                  {match.homeScore}-{match.awayScore}
                </span>
              ) : (
                <span className="shrink-0 text-text-tertiary max-sm:col-start-3 max-sm:row-span-2 max-sm:row-start-1 max-sm:self-center">v</span>
              )}
              <span className={`min-w-0 truncate text-right max-sm:col-start-2 max-sm:row-start-2 max-sm:text-left ${teamTone('away')}`}>{match.awayTeam}</span>
              <MiniLogo className="max-sm:col-start-1 max-sm:row-start-2" src={match.awayLogo} color={match.awayColor} fallback={match.awayAbbr} large={comfortable} />
            </span>
            {/* On phones the status label (minute / FT / kickoff) rides in front of the league line via CSS, since the side column is hidden there. */}
            <span
              data-status={compactStatusLabel || undefined}
              className={`mt-0.5 block truncate text-[10px] uppercase tracking-wide text-text-tertiary max-sm:before:mr-1.5 max-sm:before:text-[11px] max-sm:before:font-bold max-sm:before:content-[attr(data-status)] ${match.status === 'live' ? 'max-sm:before:text-accent-success' : ''}`}
            >
              {match.league}
              {match.note ? ` · ${match.note}` : ''}
            </span>
          </span>
        </>
      )}
      {!cardStyle && <div className={`flex shrink-0 flex-col items-center ${homepage ? 'max-sm:absolute max-sm:bottom-2 max-sm:right-2 max-sm:flex-row' : ''}`}>
      {onTogglePin && <button
        type="button"
        aria-label={`${isPinned ? 'Unpin' : 'Pin'} match: ${match.homeTeam} vs ${match.awayTeam}`}
        aria-pressed={isPinned}
        disabled={!isPinned && pinLimitReached}
        title={!isPinned && pinLimitReached ? 'Unpin a match from the tray to make room' : 'Pinning does not follow teams'}
        onClick={(event) => { event.stopPropagation(); onTogglePin(match); }}
        className={`grid min-h-11 min-w-11 place-items-center rounded-md transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-35 ${isPinned ? 'text-accent' : 'text-text-tertiary'}`}>
        <Pin aria-hidden="true" className={`h-4 w-4 ${isPinned ? 'fill-current' : ''}`} />
      </button>}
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
      </div>}
    </div>
  );
};

export default CompactScoreRow;
