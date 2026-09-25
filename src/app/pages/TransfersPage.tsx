import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, ArrowRightLeft, ExternalLink, Loader2, Newspaper, RefreshCw, Search } from 'lucide-react';
import { PageContainer } from '../components/ui/PageContainer';
import { useTransfers } from '../components/sports/useTransfersHook';
import { espnStoryUrl } from '../services/espnTransfers';
import { setPageMeta } from '@/utils/seoMeta';

const PAGE_STORY_LIMIT = 24;

export function TransfersPage() {
  useEffect(() => { setPageMeta('transfers'); }, []);

  const { stories, loading, refresh } = useTransfers(PAGE_STORY_LIMIT);
  const [query, setQuery] = useState('');
  const [selectedLeague, setSelectedLeague] = useState('all');
  // A story image URL that 404s must not leave an empty band — the card
  // swaps to its gradient emblem instead.
  const [failedImages, setFailedImages] = useState<ReadonlySet<string>>(new Set());
  const markImageFailed = (url: string) =>
    setFailedImages((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });

  const leagues = useMemo(
    () => [...new Set(stories.map((story) => story.league).filter((league): league is string => Boolean(league)))].sort(),
    [stories],
  );
  // A refreshed feed may no longer include the previously selected league.
  const league = leagues.includes(selectedLeague) ? selectedLeague : 'all';
  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return stories.filter((story) => {
      if (league !== 'all' && story.league !== league) return false;
      return !term || [story.headline, story.summary, story.league || ''].some((value) =>
        value.toLocaleLowerCase().includes(term),
      );
    });
  }, [stories, league, query]);

  return (
    <PageContainer>
      <div className="space-y-8 pb-8">
        <header className="relative overflow-hidden rounded-2xl border border-border bg-surface px-6 py-10 sm:px-10 sm:py-12">
          <div aria-hidden="true" className="pointer-events-none absolute -right-28 -top-36 h-80 w-80 rounded-full bg-accent/10 blur-3xl" />
          <div className="relative max-w-3xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-accent">
              <ArrowRightLeft className="h-3.5 w-3.5" /> Football coverage
            </span>
            <h1 className="font-display mt-5 text-4xl font-semibold uppercase tracking-wide text-foreground sm:text-5xl">
              Football transfer news
            </h1>
            <p className="mt-4 text-base leading-7 text-text-secondary sm:text-lg">
              Browse the latest transfer-related football headlines from ESPN, including reports on rumours, bids, loans and signings. Search the stories or narrow them by league.
            </p>
            <div className="mt-6 flex flex-wrap gap-2 text-xs text-text-secondary">
              <span className="rounded-full border border-border bg-background px-3 py-1.5">Source: ESPN soccer news</span>
              <span className="rounded-full border border-border bg-background px-3 py-1.5">Auto-refreshes every 15 minutes while open</span>
            </div>
          </div>
        </header>

        <aside className="rounded-xl border border-accent/20 bg-accent/5 px-5 py-4 text-sm leading-6 text-text-secondary">
          <p className="font-semibold text-foreground">About these headlines</p>
          <p>Stories are selected by transfer-related keywords in ESPN news. They may include unconfirmed reports; this is not a verified list of completed transactions. Open a story on ESPN for the original reporting.</p>
        </aside>

        <section aria-labelledby="transfer-stories-heading">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="section-title text-xs text-accent">From the news wire</p>
              <h2 id="transfer-stories-heading" className="mt-1 text-2xl font-semibold text-foreground">Transfer stories</h2>
            </div>
            <button
              type="button"
              onClick={refresh}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Refreshing…' : 'Refresh stories'}
            </button>
          </div>

          <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(12rem,16rem)]">
            <div>
              <label htmlFor="transfer-search" className="mb-1.5 block text-sm font-medium text-foreground">Search stories</label>
              <div className="relative">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="transfer-search"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search players, clubs or keywords"
                  className="w-full rounded-lg border border-border bg-surface py-2.5 pl-10 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
                />
              </div>
            </div>
            <div>
              <label htmlFor="transfer-league" className="mb-1.5 block text-sm font-medium text-foreground">League</label>
              <select
                id="transfer-league"
                value={league}
                onChange={(event) => setSelectedLeague(event.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-sm text-foreground focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
              >
                <option value="all">All leagues</option>
                {leagues.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </div>
          </div>

          <p className="mb-5 text-sm text-text-secondary" role="status" aria-live="polite">
            {loading && stories.length === 0 ? 'Loading transfer headlines…' : `Showing ${filtered.length} of ${stories.length} stories${loading ? ' · Refreshing…' : ''}`}
          </p>

          {loading && stories.length === 0 ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="h-64 animate-pulse rounded-xl border border-border bg-surface p-5">
                  <div className="mb-6 h-4 w-1/3 rounded bg-white/10" />
                  <div className="mb-3 h-5 w-4/5 rounded bg-white/10" />
                  <div className="h-4 w-2/3 rounded bg-white/5" />
                </div>
              ))}
            </div>
          ) : stories.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface px-6 py-12 text-center">
              <Newspaper className="mx-auto mb-4 h-9 w-9 text-accent" aria-hidden="true" />
              <h3 className="text-lg font-semibold text-foreground">No transfer stories available</h3>
              <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-text-secondary">
                ESPN has no matching football headlines at the moment, or its news feed may be unavailable. Try refreshing later.
              </p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface px-6 py-12 text-center">
              <Search className="mx-auto mb-4 h-9 w-9 text-accent" aria-hidden="true" />
              <h3 className="text-lg font-semibold text-foreground">No stories match your filters</h3>
              <p className="mt-2 text-sm text-text-secondary">Try a different search term or league.</p>
              <button type="button" className="mt-4 text-sm font-semibold text-accent hover:underline" onClick={() => { setQuery(''); setSelectedLeague('all'); }}>
                Clear filters
              </button>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((story) => {
                const url = espnStoryUrl(story.link);
                const hasImage = Boolean(story.image) && !failedImages.has(story.image ?? '');
                return (
                  <article
                    key={story.id}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-surface transition-all duration-300 hover:-translate-y-1 hover:border-accent/40 hover:shadow-xl hover:shadow-black/40"
                  >
                    <div className="relative h-44 shrink-0 overflow-hidden bg-gradient-to-br from-accent/25 via-surface to-background">
                      {hasImage ? (
                        <img
                          src={story.image}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                          onError={() => story.image && markImageFailed(story.image)}
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <ArrowRightLeft className="h-12 w-12 text-accent/25 transition-transform duration-500 group-hover:scale-110" aria-hidden="true" />
                        </div>
                      )}
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-background/70 via-transparent to-transparent" aria-hidden="true" />
                      <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-background-deep/80 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-accent backdrop-blur">
                          {story.league || 'Football'}
                        </span>
                        <span className="rounded-full bg-background-deep/80 px-2.5 py-1 text-[10px] font-semibold text-white/85 backdrop-blur">
                          {story.timeLabel}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-1 flex-col p-5">
                      <h3 className="line-clamp-3 text-base font-bold leading-snug text-foreground transition-colors group-hover:text-accent sm:text-lg">
                        {story.headline}
                      </h3>
                      {story.summary && story.summary !== story.headline && (
                        <p className="mt-3 line-clamp-3 text-sm leading-6 text-text-secondary">{story.summary}</p>
                      )}
                      {url && (
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-auto inline-flex items-center gap-1.5 border-t border-border/60 pt-4 text-sm font-bold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                        >
                          Read on ESPN <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <nav aria-label="Related coverage" className="flex flex-wrap items-center gap-5 border-t border-border pt-6 text-sm font-semibold text-accent">
          <Link to="/sports-news" className="inline-flex items-center gap-1 hover:underline">More sports news <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
          <Link to="/matches" className="inline-flex items-center gap-1 hover:underline">Match center <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
        </nav>
      </div>
    </PageContainer>
  );
}

export default TransfersPage;
