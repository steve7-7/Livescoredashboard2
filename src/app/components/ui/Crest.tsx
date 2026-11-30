import React, { useState } from 'react';
import { crestImageUrl, isCrestUrl } from '../../services/teamCrest';

interface CrestProps {
  src?: string;
  alt: string;
  /** Fallback text when no src or on image error (usually an abbreviation). */
  fallback?: string;
  /** Fallback background color (e.g. team color) when no logo exists. */
  bgColor?: string;
  size?: number;
  shape?: 'circle' | 'rounded';
  className?: string;
}

/**
 * Team crest with a safe React-rendered abbreviation when an image fails.
 *
 * Two rules keep the picture still while the data underneath churns:
 *
 *   • **The last good image wins.** List rows re-render constantly (polling,
 *     re-sorting, a feed that drops artwork for one payload), and the crest
 *     uri arrives as a prop that can briefly turn `undefined` or be replaced by
 *     a placeholder. Rather than blinking to initials and back, the component
 *     keeps painting the last url it successfully loaded *for this badge* and
 *     only swaps when a new real crest arrives.
 *   • **Placeholders are not crests.** `ui-avatars.com` and friends render
 *     remote initials — a third-party request per row that looks nothing like
 *     the local badge. Those urls are refused, so the initials are drawn here,
 *     immediately, with the team's own colours.
 */
export function Crest({ src, alt, fallback, bgColor, size = 32, shape = 'circle', className = '' }: CrestProps) {
  // Track the failed URL, not a boolean: a carousel can reuse this component
  // for a different team whose logo should still be attempted.
  const [failedSrc, setFailedSrc] = useState<string | undefined>();
  // What last painted *and* which badge it painted for. The alt is the club
  // identity here, so a recycled slot (a scrolled-out row reused for another
  // fixture) can never keep the previous club's crest.
  const [loaded, setLoaded] = useState<{ src: string; alt: string } | undefined>();

  const usable = (url: string | undefined): url is string => Boolean(url) && url !== failedSrc;
  // Ask the CDN for a crest no bigger than this slot actually paints.
  const requested = isCrestUrl(src) ? crestImageUrl(src, size) : undefined;
  const sticky = loaded && loaded.alt === alt ? loaded.src : undefined;
  // The crest this render wants if it can still be shown, else the one that
  // already painted for the same badge.
  const painted = usable(requested) ? requested : usable(sticky) ? sticky : undefined;
  const letterFallback = fallback ?? alt.slice(0, 3);

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden ring-1 ring-border ${shape === 'rounded' ? 'rounded-xl' : 'rounded-full'} ${className}`}
      style={{
        width: size,
        height: size,
        backgroundColor: painted ? undefined : (bgColor ?? 'var(--surface-raised)'),
      }}
      aria-label={alt}
    >
      {painted ? (
        <img
          decoding="async"
          src={painted}
          alt={alt}
          className="h-full w-full object-contain"
          loading="lazy"
          // A failed crest falls back to the initials badge on the next render,
          // and never to the third-party placeholder it was given.
          onLoad={() => setLoaded({ src: painted, alt })}
          onError={() => setFailedSrc(painted)}
        />
      ) : (
        <span
          className={`font-bold uppercase text-white ${size > 40 ? 'text-lg' : 'text-[10px]'}`}
          style={bgColor ? undefined : { color: 'var(--text-secondary)' }}
        >
          {letterFallback}
        </span>
      )}
    </span>
  );
}
