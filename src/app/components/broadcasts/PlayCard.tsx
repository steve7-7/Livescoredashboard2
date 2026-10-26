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
import { Play, Radio, CalendarClock } from 'lucide-react';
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

  // The score is drawn on the artwork, which is decorative — so it goes into
  // the label too, or a screen reader would never hear it.
  const scoreLabel = hasScore ? `, ${match.homeScore} to ${match.awayScore}` : '';

  const cardLabel = `${match.title} — ${isLive ? 'live now' : (match.statusDetail ?? kickoff ?? 'upcoming')}${scoreLabel}`;
  const cardClass =
    'group relative block w-full overflow-hidden rounded-xl border border-border text-left transition-all hover:border-accent/60 hover:shadow-lg hover:shadow-black/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

  const card = (
    <>
      <MatchArtwork match={match} variant="card">
        {/* Status, over the artwork, where it reads first. */}
        <span className="absolute left-2 top-2 z-10">
          {isLive ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white shadow">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" aria-hidden="true" />
              {match.statusDetail ?? 'Live'}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white/90 backdrop-blur-sm">
              <CalendarClock className="h-2.5 w-2.5" aria-hidden="true" />
              {kickoff ?? 'TBC'}
            </span>
          )}
        </span>

        {/* The play affordance. It selects the fixture; the feeds appear beside it. */}
        <span className="absolute inset-0 z-10 flex items-center justify-center">
          <span
            className={
              'flex h-11 w-11 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/40 backdrop-blur-sm transition-transform ' +
              'group-hover:scale-110 group-hover:bg-white/25 group-focus-visible:scale-110'
            }
          >
            <Play className="ml-0.5 h-5 w-5 fill-white text-white" aria-hidden="true" />
          </span>
        </span>

        {/* The competition, bottom-left, when the card is not already under it. */}
        {showLeague && (
          <span className="absolute bottom-2 left-2 right-2 z-10 flex items-center gap-1.5">
            {match.league.flag && (
              <img
                src={match.league.flag}
                alt=""
                aria-hidden="true"
                loading="lazy"
                decoding="async"
                className="h-3 w-4 shrink-0 rounded-[2px] object-cover ring-1 ring-white/20"
              />
            )}
            <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-white/80">
              {match.league.name}
            </span>
          </span>
        )}
      </MatchArtwork>

      {/* Names live here, not on the artwork, so they stay legible at any size.
          The score is deliberately not repeated: it is already on the plate,
          and printing it twice within 60 px reads as a rendering bug. */}
      <div className="flex items-center gap-2 bg-surface px-3 py-2">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-semibold text-foreground">
            {match.homeTeam ?? match.title}
          </span>
          <span className="block truncate text-xs text-text-secondary">{match.awayTeam}</span>
        </span>

        {/* The round is per-match, unlike the league header above the group,
            so it stays on the card. The live state is already on the plate. */}
        {match.league.round ? (
          <span className="max-w-[45%] shrink-0 truncate text-[10px] font-medium text-text-tertiary">
            {match.league.round}
          </span>
        ) : (
          <Radio
            className={`h-3.5 w-3.5 shrink-0 ${isLive ? 'text-red-400' : 'text-text-tertiary'}`}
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
    <Link to={broadcastPath(match)} aria-label={cardLabel} className={cardClass}>
      {card}
    </Link>
  );
}

export default PlayCard;
