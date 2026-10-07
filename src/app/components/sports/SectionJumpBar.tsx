import React from 'react';
import { ChevronDown } from 'lucide-react';

export interface JumpTarget {
  /** DOM id of the section that already exists on the page. */
  id: string;
  /** Chip label, e.g. "Matches". */
  label: string;
}

/**
 * Mobile-only quick jump between the sections of a long landing page (matches,
 * headlines, explore). It does not shorten the page — every target is already
 * rendered — it just removes the thumb-scroll to reach them.
 *
 * Phone-only by design: on wider viewports the sections are close enough to
 * scroll and the extra chrome would compete with the page heading. Moving focus
 * to the target keeps keyboard and screen-reader users oriented after a tap,
 * and the scroll honours `prefers-reduced-motion`.
 */
export function SectionJumpBar({ targets }: { targets: JumpTarget[] }) {
  if (targets.length === 0) return null;

  const jumpTo = (id: string) => {
    const target = document.getElementById(id);
    if (!target) return;

    const reduceMotion =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
        : false;

    // jsdom (and any ancient engine) has no scrollIntoView — the focus move
    // below still lands the visitor in the right place.
    if (typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    }
    if (typeof (target as HTMLElement).focus === 'function') {
      (target as HTMLElement).focus({ preventScroll: true });
    }
  };

  return (
    <nav aria-label="Jump to section" className="sm:hidden">
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {targets.map((target) => (
          <button
            key={target.id}
            type="button"
            onClick={() => jumpTo(target.id)}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:border-accent/50 hover:text-foreground"
          >
            <ChevronDown className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            {target.label}
          </button>
        ))}
      </div>
    </nav>
  );
}

export default SectionJumpBar;
