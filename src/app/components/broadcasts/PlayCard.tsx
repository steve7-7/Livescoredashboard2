// The play card: a broadcast you can actually start from the grid.
//
// It is a link to `/broadcasts/<source>/<sport>/<id>`, not a button: a broadcast
// has its own page now, so the card navigates the way a card should — a real
// href, middle-click, open in new tab, a URL that can be shared.
//
// Modelled on what the high-traffic stream sites converged on — artwork, the
// two sides, the score, one obvious play affordance — but with the honesty
// those sites skip: the card only claims what the listing knows. It does not
// promise a feed count before the detail call has answered, and it says
// "kicked off" rather than inventing a live clock.

import { Link } from 'react-router';
import { Lock, Play, Radio, CalendarClock } from 'lucide-react';
import { sportCategoryIcon } from '@/app/data/sportCategoryIcons';
import { MatchArtwork } from './MatchArtwork';
import { broadcastPath } from '@/app/services/broadcastLinks';
import { formatKickoffLabel } from '@/app/services/matchTime';
import type { SportSrcMatch } from '@/app/services/sportSrcStreams';

export interface PlayCardProps {
  match: SportSrcMatch;
  /**
   * Whether to print the competition on the artwork.
   *
   * False inside the grouped listing: the card already sits under a league
   * header, and repeating the competition on every tile under it is noise.
   */
  showLeague?: boolean;
  /**
   * Render the same card without the link.
   *
   * A seamless marquee draws its list twice. The second pass is decoration, so
   * it must not become a second tab stop or a second link with the same name —
   * this renders it as an inert, hidden-from-a11y copy instead.
   */
  decorative?: boolean;
}

export function PlayCard({ match, showLeague = true, decorative = false }: PlayCardProps) {
  const isLive = match.status === 'live';
  const hasScore = match.homeScore !== undefined && match.awayScore !== undefined;
  const kickoff = formatKickoffLabel(
    match.startsAt ? new Date(match.startsAt).toISOString() : undefined,
  );
  // V3.5: a league outside the plan arrives in full, with no play link. The
  // card keeps the fixture and the score and says so instead of promising a
  // player it cannot open.
  const locked = match.league.locked === true;

  const sportLabel = match.sport.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
  const competition = match.league.name !== 'Broadcasts' ? match.league.name : undefined;
  const metadata = [showLeague ? competition : undefined, isLive ? kickoff : undefined].filter(Boolean).join(' · ');

  // The score is drawn on the artwork, which is decorative — so it goes into
  // the label too, or a screen reader would never hear it.
  const scoreLabel = hasScore ? `, ${match.homeScore} to ${match.awayScore}` : '';

  const cardLabel = `${match.title} — ${isLive ? 'live now' : (match.statusDetail ?? kickoff ?? 'upcoming')}${scoreLabel}${locked ? ', not available on current plan' : ''}`;
  const cardClass =
    'group relative block w-full overflow-hidden rounded-xl border border-border text-left transition-all hover:border-accent/60 hover:shadow-lg hover:shadow-black/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

  const card = (
    <>
      <MatchArtwork match={match} variant="card">
        {/* A bounded status/sport rail stays legible on a narrow ticker card. */}
        <span className="absolute left-2 right-2 top-2 z-10 flex items-start justify-between gap-2">
          {isLive ? (
            <span title={match.statusDetail ?? 'Live'} className="inline-flex min-w-0 max-w-[55%] items-center gap-1.5 rounded-full bg-destructive px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-destructive-foreground shadow">
              <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-destructive-foreground motion-reduce:animate-none" aria-hidden="true" />
              <span className="truncate">{match.statusDetail ?? 'Live'}</span>
            </span>
          ) : (
            <span className="inline-flex min-w-0 max-w-[55%] items-center gap-1 rounded-full border border-border bg-background-deep/90 px-2 py-0.5 text-[10px] font-semibold text-foreground backdrop-blur-sm">
              <CalendarClock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
              <span className="truncate" title={match.status === 'finished' ? 'Ended' : kickoff}>{match.status === 'finished' ? 'Ended' : (kickoff ?? 'Kickoff TBC')}</span>
            </span>
          )}
          <span title={sportLabel} className="inline-flex min-w-0 max-w-[60%] items-center gap-1 rounded-full border border-border bg-background-deep/90 px-2 py-0.5 text-[10px] font-semibold text-foreground backdrop-blur-sm">
            <span aria-hidden="true">{sportCategoryIcon(match.sport)}</span>
            <span className="truncate">{sportLabel}</span>
          </span>
        </span>

        {/* The play affordance. It selects the fixture; the feeds appear beside it.
            A locked league has no play link to offer, so the affordance says so. */}
        <span className="absolute inset-0 z-10 flex items-center justify-center">
          {locked ? (
            <span className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-background-deep/85 px-3.5 ring-1 ring-border backdrop-blur-sm">
              <Lock className="h-4 w-4 text-text-secondary" aria-hidden="true" />
              <span className="text-[10px] font-bold uppercase tracking-wider text-text-secondary">
                Locked
              </span>
            </span>
          ) : (
            <span
              className={
                'flex h-11 w-11 items-center justify-center rounded-full bg-background-deep/85 ring-1 ring-accent/60 backdrop-blur-sm transition-transform ' +
                'group-hover:scale-110 group-hover:bg-background-deep group-focus-visible:scale-110'
              }
            >
              <Play className="ml-0.5 h-5 w-5 fill-accent text-accent" aria-hidden="true" />
            </span>
          )}
        </span>

        {/* Competition and kickoff share one line; grouped grids suppress the league. */}
        {metadata && (
          <span className="absolute bottom-2 left-2 right-2 z-10 flex min-w-0 items-center gap-1.5 rounded-md bg-background-deep/90 px-2 py-1 text-foreground backdrop-blur-sm">
            {showLeague && competition && match.league.flag && (
              <img src={match.league.flag} alt="" aria-hidden="true" loading="lazy" decoding="async" className="h-3 w-4 shrink-0 rounded-sm object-cover ring-1 ring-border" />
            )}
            <span title={metadata} className="truncate text-[10px] font-medium">{metadata}</span>
          </span>
        )}
      </MatchArtwork>

      {/* Names live here, not on the artwork, so they stay legible at any size.
          The score is deliberately not repeated: it is already on the plate,
          and printing it twice within 60 px reads as a rendering bug. */}
      <div className="flex items-center gap-2 bg-surface px-3 py-2">
        <span className="min-w-0 flex-1">
          <span title={match.homeTeam ?? match.title} className="block truncate text-xs font-semibold text-foreground">
            {match.homeTeam ?? match.title}
          </span>
          <span title={match.awayTeam} className="block truncate text-xs font-medium text-text-secondary">{match.awayTeam}</span>
        </span>

        {/* The round is per-match, unlike the league header above the group,
            so it stays on the card. The live state is already on the plate. */}
        {match.league.round ? (
          <span className="max-w-[25%] shrink-0 truncate text-[10px] font-medium text-text-tertiary">
            {match.league.round}
          </span>
        ) : (
          <Radio
            className={`h-3.5 w-3.5 shrink-0 ${isLive ? 'text-destructive' : 'text-text-tertiary'}`}
            aria-hidden="true"
          />
        )}
      </div>
    </>
  );

  if (decorative) {
    return (
      <div aria-hidden="true" className={cardClass}>
        {card}
      </div>
    );
  }

  return (
    <Link to={broadcastPath(match)} state={(match.source === 'v1' && match.sport !== 'football') || (match.source === 'v2' && match.sport === 'football')
      ? {broadcastPlayback: {source: match.source, sport: match.sport, id: match.id}} : undefined}
      aria-label={cardLabel} className={cardClass} data-locked={locked ? '' : undefined}>
      {card}
    </Link>
  );
}

export default PlayCard;
