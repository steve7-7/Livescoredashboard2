// The feed picker: every language/quality variant the provider announced.
//
// Lifted out of the broadcasts page when the player moved to its own route —
// the listing no longer holds feeds, so this had exactly one caller left.

import { Languages } from 'lucide-react';
import { Badge } from '../ui/badge';
import { formatViewers, type SportSrcFeed } from '@/app/services/sportSrcStreams';

export function FeedList({
  feeds,
  active,
  onPick,
}: {
  feeds: SportSrcFeed[];
  active: SportSrcFeed | null;
  onPick: (feed: SportSrcFeed) => void;
}) {
  return (
    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2" aria-label="Available feeds">
      {feeds.map((feed) => {
        const isActive = active?.embedUrl === feed.embedUrl;
        return (
          <li key={feed.embedUrl}>
            <button
              type="button"
              onClick={() => onPick(feed)}
              aria-pressed={isActive}
              className={
                'flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
                (isActive
                  ? 'border-accent bg-surface-raised'
                  : 'border-border bg-surface hover:border-accent/60 hover:bg-surface-raised')
              }
            >
              <Languages className="h-3.5 w-3.5 shrink-0 text-text-tertiary" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-foreground">
                  {feed.language}
                </span>
                <span className="block text-[10px] text-text-secondary">
                  Feed {feed.streamNo} · {formatViewers(feed.viewers)} watching
                </span>
              </span>
              <Badge
                className={
                  'shrink-0 px-1.5 py-0 text-[9px] font-bold ' +
                  (feed.hd
                    ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : 'border border-border bg-surface-raised text-text-secondary')
                }
              >
                {feed.hd ? 'HD' : 'SD'}
              </Badge>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
