import { Link } from 'react-router';
import { ArrowRightLeft, Loader2, Newspaper, Wifi } from 'lucide-react';
import { espnStoryUrl } from '@/app/services/espnTransfers';
import { useTransfers } from './useTransfersHook';

const TransfersFeed: React.FC = () => {
  const { stories, source, loading } = useTransfers();

  return (
    <section className="py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="section-title flex items-center gap-3 text-2xl text-foreground">
              <ArrowRightLeft className="h-6 w-6 text-accent" />
              Transfer Headlines
            </h2>
            <p className="mt-2 text-sm text-text-secondary">Football transfer-related news and rumours from ESPN.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-accent/20 bg-accent/10 px-2.5 py-1 text-xs text-accent">
              {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wifi className="h-3 w-3" />}
              {loading ? 'Loading' : source === 'espn-live' ? 'ESPN news' : 'No stories'}
            </span>
            <Link to="/transfers" className="text-sm font-semibold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
              View all transfers <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </div>

        {loading && stories.length === 0 ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="animate-pulse rounded-xl border border-white/5 bg-surface p-4">
                <div className="mb-3 h-28 rounded-lg bg-white/5" />
                <div className="mb-2 h-4 w-3/4 rounded bg-white/10" />
                <div className="h-3 w-full rounded bg-white/5" />
              </div>
            ))}
          </div>
        ) : stories.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface p-8 text-center">
            <Newspaper className="mx-auto mb-3 h-8 w-8 text-white" />
            <p className="font-semibold text-white">No transfer stories right now</p>
            <p className="mt-1 text-sm text-white">
              ESPN has no matching headlines right now, or the news feed may be unavailable.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {stories.map((story) => {
              const link = espnStoryUrl(story.link);
              return (
                <article
                  key={story.id}
                  className="flex flex-col overflow-hidden rounded-xl border border-white/5 bg-surface transition-colors hover:border-accent/20 hover:bg-surface-raised"
                >
                  {story.image ? (
                    <div className="h-32 overflow-hidden bg-gradient-to-br from-accent/20 to-accent-deep/20">
                      <img decoding="async"
                        src={story.image}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    </div>
                  ) : null}
                  <div className="flex flex-1 flex-col p-4">
                    <div className="mb-2 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider">
                      <span className="truncate text-accent">{story.league || 'Transfers'}</span>
                      <span className="shrink-0 text-white">{story.timeLabel}</span>
                    </div>
                    <h3 className="line-clamp-2 font-semibold leading-snug text-white">{story.headline}</h3>
                    {story.summary && story.summary !== story.headline ? (
                      <p className="mt-2 line-clamp-2 text-sm text-white">{story.summary}</p>
                    ) : null}
                    {link ? (
                      <a
                        href={link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 inline-flex items-center gap-1 border-t border-white/5 pt-3 text-xs font-semibold text-accent hover:underline"
                      >
                        Read on ESPN <span aria-hidden="true">↗</span>
                      </a>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};

export default TransfersFeed;
