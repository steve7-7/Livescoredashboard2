import React from 'react';
import { LayoutGrid, ListMusic, Newspaper, Trophy } from 'lucide-react';

const SEGMENTS = [
  { id: 'live-scores', label: 'Scores', Icon: ListMusic },
  { id: 'standings', label: 'Standings', Icon: Trophy },
  { id: 'news', label: 'News', Icon: Newspaper },
  { id: 'more-top', label: 'More', Icon: LayoutGrid },
] as const;

interface MobileJumpBarProps {
  /** Section id to land on; the page decides whether that needs opening first. */
  onJump: (targetId: string) => void;
}

/**
 * Fixed thumb-reach navigation on phones: one tap to the board, standings,
 * the news feeds, or the rest of the page. It doesn't shorten the dashboard —
 * it makes the remaining scroll pointless to do manually. Standings/News
 * also flow through the page's reveal handler, so a tap while the tail is
 * collapsed opens it before landing.
 */
const MobileJumpBar: React.FC<MobileJumpBarProps> = ({ onJump }) => (
  <nav
    aria-label="Jump to section"
    className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 backdrop-blur [padding-bottom:env(safe-area-inset-bottom)] sm:hidden"
  >
    <div className="grid grid-cols-4">
      {SEGMENTS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          onClick={() => onJump(id)}
          className="flex flex-col items-center gap-0.5 py-2 text-[10px] font-bold uppercase tracking-wide text-text-secondary transition-colors hover:text-foreground active:bg-white/5"
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  </nav>
);

export default MobileJumpBar;
