import React, { useState } from 'react';

interface CrestProps {
  src?: string;
  alt: string;
  /** Fallback text when no src or on image error (usually an abbreviation). */
  fallback?: string;
  /** Fallback background color (e.g. team color) when no logo exists. */
  bgColor?: string;
  size?: number;
  className?: string;
}

/**
 * Circular team crest with abbreviation fallback — classic scoreboard look.
 */
export function Crest({ src, alt, fallback, bgColor, size = 32, className = '' }: CrestProps) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(src) && !failed;

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full ring-1 ring-border ${className}`}
      style={{
        width: size,
        height: size,
        backgroundColor: showImage ? undefined : (bgColor ?? 'var(--surface-raised)'),
      }}
      aria-label={alt}
    >
      {showImage ? (
        <img decoding="async"
          src={src}
          alt={alt}
          className="h-full w-full object-contain"
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <span
          className={`text-[10px] font-bold uppercase text-white ${size > 40 ? 'text-xs' : ''}`}
          style={bgColor && !showImage ? undefined : { color: 'var(--text-secondary)' }}
        >
          {fallback ?? alt.slice(0, 3)}
        </span>
      )}
    </span>
  );
}
