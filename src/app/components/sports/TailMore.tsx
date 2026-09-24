import React, { ReactNode, useEffect } from 'react';
import { ChevronRight, ChevronUp } from 'lucide-react';
import { safeScrollIntoView, useIsCompact } from '@/app/hooks/useIsCompact';

interface TailMoreProps {
  /** Expanded (mobile only; desktop always renders its children). */
  open: boolean;
  /** Section id to scroll to once the tail has mounted; cleared via onJumped. */
  pendingJump: string | null;
  onJumped: () => void;
  /** Expand the tail, optionally heading for a section id. */
  onExpand: (jumpTarget?: string) => void;
  onCollapse: () => void;
  children: ReactNode;
}

/**
 * Quick anchors shown on the collapsed card. Each mirrors a real section id
 * inside the tail, so choosing one opens the tail AND lands on that section.
 */
const SHORTCUTS: Array<{ id: string; label: string; note: string }> = [
  { id: 'standings', label: 'Standings', note: 'Tables and scoring leaders' },
  { id: 'news', label: 'News feeds', note: 'Headlines and transfers' },
  { id: 'popular-leagues', label: 'Popular leagues', note: 'Straight to a competition hub' },
];

/**
 * The sections below the board — updates, favorites, links, tables, feeds.
 * On phones they are collapsed behind an honest summary card until asked for
 * (collapsed = not mounted, so nothing lazy-loads or fetches by accident);
 * from `sm` up they render exactly as before, unwrapped.
 */
const TailMore: React.FC<TailMoreProps> = ({
  open,
  pendingJump,
  onJumped,
  onExpand,
  onCollapse,
  children,
}) => {
  const isCompact = useIsCompact();

  // A jump requested while collapsed lands after expansion mounts the target.
  useEffect(() => {
    if (!open || !pendingJump) return;
    safeScrollIntoView(document.getElementById(pendingJump));
    onJumped();
  }, [open, pendingJump, onJumped]);

  if (!isCompact) return <>{children}</>;

  if (!open) {
    return (
      <section id="more-top" aria-labelledby="tail-more-heading" className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="rounded-xl border border-border bg-card p-5">
          <h2 id="tail-more-heading" className="text-lg font-semibold text-foreground">
            More on ScoreHub
          </h2>
          <p className="mt-1 text-xs text-text-tertiary">
            The rest of the dashboard stays off this page until you open it — no endless scroll
            to reach the scores above.
          </p>
          <div className="mt-4 flex flex-col gap-2">
            {SHORTCUTS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onExpand(s.id)}
                className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-3 py-2.5 text-left active:bg-surface-raised"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-foreground">{s.label}</span>
                  <span className="block truncate text-[11px] text-text-tertiary">{s.note}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-text-tertiary" aria-hidden="true" />
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onExpand()}
            data-testid="tail-show-all"
            className="mt-3 w-full rounded-lg bg-accent px-4 py-2.5 text-sm font-bold text-background active:opacity-90"
          >
            Show everything
          </button>
        </div>
      </section>
    );
  }

  return (
    <div id="more-top">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 pt-10 sm:px-6">
        <h2 className="text-lg font-semibold text-foreground">More on ScoreHub</h2>
        <button
          type="button"
          onClick={onCollapse}
          className="flex shrink-0 items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-bold text-text-secondary active:bg-surface-raised"
        >
          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          Collapse
        </button>
      </div>
      {children}
    </div>
  );
};

export default TailMore;
