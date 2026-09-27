import React from 'react';
import { Link } from 'react-router';
import { Newspaper } from 'lucide-react';
import { articleReaderPath } from '@/app/data/sportsData';
import { useNews } from './useNewsHook';

const MAX_STORIES = 4;

/**
 * The dashboard's right-rail headlines module: compact story rows (thumb,
 * headline, time) with the same honesty labels the homepage always carried —
 * sample stories are marked as examples, never presented as live news.
 * Carries `id="news"` so the mobile jump bar's News tap still lands here.
 */
export function TopHeadlinesRail() {
  const { articles, source, loading } = useNews();
  const demo = source === 'fallback-demo';
  const stories = loading ? [] : articles.slice(0, MAX_STORIES);

  return (
    <section id="news" aria-labelledby="top-headlines-heading" className="scroll-mt-24 rounded-xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 id="top-headlines-heading" className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-text-tertiary">
          <Newspaper className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          Top headlines
        </h3>
        <Link
          to="/sports-news"
          className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          More news
        </Link>
      </div>

      {demo && (
        <p className="mb-3 text-xs font-medium text-yellow-300">Sample headlines — live news is unavailable.</p>
      )}

      {loading ? (
        <div role="status" aria-label="Loading headlines" className="space-y-3">
          {Array.from({ length: 2 }).map((_, index) => (
            <div key={index} className="flex gap-3">
              <div className="h-12 w-12 shrink-0 animate-pulse rounded-lg bg-white/5" />
              <div className="flex-1 space-y-1.5 py-0.5">
                <div className="h-3 animate-pulse rounded bg-white/5" />
                <div className="h-3 w-2/3 animate-pulse rounded bg-white/5" />
              </div>
            </div>
          ))}
        </div>
      ) : stories.length > 0 ? (
        <ul className="space-y-3">
          {stories.map((story) => (
            <li key={`${story.id}-${story.sport || story.category}`}>
              <Link
                to={articleReaderPath(story)}
                className="group flex items-start gap-3 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
              >
                <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-accent-deep/35 to-surface">
                  {story.image && (
                    <img
                      src={story.image}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="absolute inset-0 h-full w-full object-cover"
                      onError={(event) => {
                        event.currentTarget.style.display = 'none';
                      }}
                    />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-xs font-semibold leading-snug text-foreground transition-colors group-hover:text-accent">
                    {story.title}
                  </span>
                  <span className="mt-1 block text-[10px] text-text-tertiary">
                    {story.time}
                    {demo ? ' · Example' : ''}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs leading-5 text-text-tertiary">
          Headlines will appear here when the news desk publishes them.
        </p>
      )}
    </section>
  );
}

export default TopHeadlinesRail;
