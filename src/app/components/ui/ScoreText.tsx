import React from 'react';

interface ScoreTextProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Tabular-numeral score text — digits never jitter while scores update.
 */
export function ScoreText({ children, className = '' }: ScoreTextProps) {
  return <span className={`tabular-nums ${className}`}>{children}</span>;
}
