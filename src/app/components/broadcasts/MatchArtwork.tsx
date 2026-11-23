// Artwork for a broadcast.
//
// Neither API reliably supplies a match photo, so this cannot be a simple
// `<img src={poster}>`:
//
//   V2 (football)  no image field at all — team badges and a league crest only,
//                  and even `venue.image` / `referee.photo` come back empty.
//   V1             has `poster`, but it is often the empty string: probed
//                  2026-10-26, Toulouse vs Troyes had `""` while Galatasaray vs
//                  Fenerbahçe had a real URL in the same response.
//
// So the artwork is *composed* from what every row does carry — both crests and
// the competition — and a real poster replaces the backdrop when one exists.
// That way a card is never a grey rectangle with a broken-image icon, which is
// what a naive `poster` binding would produce on most rows.

import { useMemo, useState, type ReactNode } from 'react';
import { Tv } from 'lucide-react';
import type { SportSrcMatch } from '@/app/services/sportSrcStreams';
import { plateGradient, resolveTeamTint } from '@/app/services/teamTint';

/** Initials for a crest we cannot load: "River Plate" → "RP". */
function initials(name: string | undefined): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).slice(0, 2);
  const joined = parts.map((part) => part[0]?.toUpperCase() ?? '').join('');
  return joined || '?';
}

function Crest({
  name,
  src,
  size,
}: {
  name: string | undefined;
  src: string | undefined;
  size: 'hero' | 'card' | 'thumb';
}) {
  const [broken, setBroken] = useState(false);

  const box =
    size === 'hero' ? 'h-16 w-16 sm:h-20 sm:w-20' : size === 'card' ? 'h-10 w-10' : 'h-5 w-5';
  const text = size === 'hero' ? 'text-lg' : size === 'card' ? 'text-xs' : 'text-[7px]';

  if (!src || broken) {
    return (
      <span
        aria-hidden="true"
        className={`flex ${box} ${text} shrink-0 items-center justify-center rounded-full bg-surface-raised font-bold text-text-secondary ring-1 ring-white/15`}
      >
        {initials(name)}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      onError={() => setBroken(true)}
      className={`${box} shrink-0 rounded-full object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]`}
    />
  );
}

/**
 * The centre of a fixture's artwork: the score once there is one, `VS` before.
 *
 * Only a real score is shown — a scheduled fixture renders `VS` rather than a
 * `0 - 0` it has not earned.
 */
function Scoreline({ match, size }: { match: SportSrcMatch; size: 'hero' | 'card' }) {
  const hasScore = match.homeScore !== undefined && match.awayScore !== undefined;
  const base = size === 'hero' ? 'text-2xl sm:text-3xl' : 'text-sm';

  if (!hasScore) {
    return (
      <span
        aria-hidden="true"
        className={`${base} font-black uppercase tracking-widest text-white/60`}
      >
        vs
      </span>
    );
  }

  return (
    <span className={`${base} font-black tabular-nums text-white`}>
      {match.homeScore}
      <span className="mx-1 text-white/40">-</span>
      {match.awayScore}
    </span>
  );
}

export interface MatchArtworkProps {
  match: SportSrcMatch;
  /** `hero` fills a player slot, `card` sits atop a listing tile, `thumb` is a chip. */
  variant?: 'hero' | 'card' | 'thumb';
  /** Overlaid on the artwork — the play affordance, a status pill, and so on. */
  children?: ReactNode;
  className?: string;
}

/**
 * The visual for one broadcast.
 *
 * Purely decorative in the accessibility tree: the title, teams and score are
 * already text in the surrounding card, so repeating them here would make a
 * screen reader read the same fixture twice.
 */
export function MatchArtwork({
  match,
  variant = 'card',
  children,
  className = '',
}: MatchArtworkProps) {
  const [failedPoster, setFailedPoster] = useState<string>();
  const poster = match.poster && failedPoster !== match.poster ? match.poster : undefined;
  const isChannel = match.kind === 'channel';

  // Two sides, two hues. Derived from the names because the provider sends no
  // colour (see teamTint.ts), and stable per team, so a plate looks the same
  // every time it is drawn.
  const tints = useMemo(
    () => ({
      home: resolveTeamTint(match.homeTeam ?? match.title, match.homeColor),
      away: resolveTeamTint(match.awayTeam ?? match.title, match.awayColor),
    }),
    [match.homeTeam, match.awayTeam, match.title, match.homeColor, match.awayColor],
  );
  const gradient = useMemo(
    () => (isChannel ? undefined : plateGradient(tints.home, tints.away)),
    [isChannel, tints],
  );

  if (variant === 'thumb') {
    return (
      <span
        className={`relative flex h-10 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-background-deep ring-1 ring-border ${className}`}
      >
        {poster ? (
          <img
            src={poster}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            onError={() => setFailedPoster(poster)}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : isChannel ? (
          <Tv className="h-4 w-4 text-text-tertiary" aria-hidden="true" />
        ) : (
          <span className="flex items-center gap-1">
            <Crest name={match.homeTeam} src={match.homeBadge} size="thumb" />
            <Crest name={match.awayTeam} src={match.awayBadge} size="thumb" />
          </span>
        )}
      </span>
    );
  }

  const isHero = variant === 'hero';

  return (
    <div
      className={`relative isolate overflow-hidden bg-background-deep ${
        isHero ? 'aspect-video w-full' : 'aspect-[16/9] w-full'
      } ${className}`}
    >
      {/* Backdrop: the provider's poster when there is one, else a composed plate. */}
      {poster ? (
        <>
          <img
            src={poster}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            onError={() => setFailedPoster(poster)}
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/45" />
        </>
      ) : (
        <>
          {gradient ? (
            <div
              className="absolute inset-0"
              style={{ backgroundImage: gradient }}
              data-tint-home={tints.home.hue}
              data-tint-away={tints.away.hue}
              aria-hidden="true"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-accent/25 via-background-deep to-accent-deep/30" />
          )}
          {/* The competition's mark, used as a watermark rather than a logo. */}
          {match.league.logo && (
            <img
              src={match.league.logo}
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              className="absolute left-1/2 top-1/2 h-32 w-32 -translate-x-1/2 -translate-y-1/2 object-contain opacity-10"
            />
          )}
          {/* Deepens the foot of the plate, so the names and the league label
              read against any hue the tint produces. */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/25" />
        </>
      )}

      {/* The fixture itself, centred on the plate. */}
      <div
        className={`relative flex h-full w-full items-center justify-center ${
          isHero ? 'gap-4 px-6 sm:gap-6' : 'gap-3 px-3'
        }`}
      >
        {isChannel ? (
          <span className="flex flex-col items-center gap-2">
            <Tv
              className={isHero ? 'h-10 w-10 text-white/70' : 'h-6 w-6 text-white/70'}
              aria-hidden="true"
            />
            {isHero && match.poster && (
              <span className="max-w-full truncate px-4 text-xs font-semibold text-white/80">
                {match.title}
              </span>
            )}
          </span>
        ) : (
          <>
            <Crest name={match.homeTeam} src={match.homeBadge} size={isHero ? 'hero' : 'card'} />
            <Scoreline match={match} size={isHero ? 'hero' : 'card'} />
            <Crest name={match.awayTeam} src={match.awayBadge} size={isHero ? 'hero' : 'card'} />
          </>
        )}
      </div>

      {children}
    </div>
  );
}

export default MatchArtwork;
