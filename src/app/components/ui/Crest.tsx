import React, { useState } from 'react';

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

/** Team crest with a safe React-rendered abbreviation when an image fails. */
export function Crest({ src, alt, fallback, bgColor, size = 32, shape = 'circle', className = '' }: CrestProps) {
  // Track the failed URL, not a boolean: a carousel can reuse this component
  // for a different team whose logo should still be attempted.
  const [failedSrc, setFailedSrc] = useState<string | undefined>();
  const showImage = Boolean(src) && failedSrc !== src;

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden ring-1 ring-border ${shape === 'rounded' ? 'rounded-xl' : 'rounded-full'} ${className}`}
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
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <span
          className={`font-bold uppercase text-white ${size > 40 ? 'text-lg' : 'text-[10px]'}`}
          style={bgColor ? undefined : { color: 'var(--text-secondary)' }}
        >
          {fallback ?? alt.slice(0, 3)}
        </span>
      )}
    </span>
  );
}
