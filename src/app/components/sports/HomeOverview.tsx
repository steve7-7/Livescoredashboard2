import React from 'react';
import { Link } from 'react-router';
import { ArrowRight, Newspaper, Radio } from 'lucide-react';
import { articleReaderPath, type LiveMatch, type NewsArticle } from '@/app/data/sportsData';
import { Crest } from '@/app/components/ui/Crest';
import { useNews } from './useNewsHook';

interface HomeOverviewProps {
  matches: LiveMatch[];
  source: string;
  onMatchClick: (match: LiveMatch) => void;
}

const isInPlay = (match: LiveMatch) => match.status === 'live' || match.status === 'halftime';

/** The screenshot's score-and-headline split, backed by the actual providers. */
export function HomeOverview({ matches, source, onMatchClick }: HomeOverviewProps) {
  const { articles, source: newsSource, loading: newsLoading } = useNews();
  const live = matches.filter(isInPlay).slice(0, 3);
  const demo = source === 'fallback-demo';
  const cached = source === 'cache';
  const checking = source === 'loading';
  const stories: NewsArticle[] = newsLoading ? [] : articles.slice(0, 2);

  return (
    <section id="match-snapshot" aria-label="Latest matches and headlines" className="scroll-mt-24">
      <div className="mx-auto grid max-w-7xl gap-8 border-b border-white/10 px-4 py-10 sm:px-6 lg:grid-cols-2 lg:gap-10 lg:py-12">
        <div className="min-w-0">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Radio className="h-5 w-5 text-accent-success" aria-hidden="true" />
              <h2 className="font-display text-2xl font-semibold uppercase tracking-wide text-foreground">Live matches</h2>
            </div>
            {(demo || cached) && (
              <span className="rounded-full border border-yellow-500/30 bg-yellow-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-yellow-300">
                {demo ? 'Demo scores' : 'Cached scores'}
              </span>
            )}
          </div>

          <div className="overflow-hidden rounded-xl border border-border bg-card">
            {checking && live.length === 0 ? (
              <div role="status" aria-label="Checking matches" className="space-y-1 p-3">
                {Array.from({ length: 3 }).map((_, index) => <div key={index} className="h-14 animate-pulse rounded-lg bg-white/5" />)}
              </div>
            ) : live.length > 0 ? (
              <ul className="divide-y divide-white/10">
                {live.map((match) => (
                  <li key={match.id}>
                    <button
                      type="button"
                      onClick={() => onMatchClick(match)}
                      aria-label={`${demo ? 'Demo match: ' : cached ? 'Cached match: ' : ''}${match.homeTeam} ${match.homeScore} to ${match.awayScore} ${match.awayTeam}, ${match.time || 'in play'}`}
                      className="flex w-full min-w-0 items-center gap-2.5 px-3 py-3 text-left transition-colors hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:gap-3 sm:px-4"
                    >
                      <Crest src={match.homeLogo} alt="" fallback={match.homeAbbr} bgColor={match.homeColor} size={28} shape="rounded" />
                      <span className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground sm:text-sm">{match.homeTeam}</span>
                      <span className="shrink-0 font-display text-lg font-bold tabular-nums text-white">{match.homeScore} : {match.awayScore}</span>
                      <span className="min-w-0 flex-1 truncate text-right text-xs font-semibold text-foreground sm:text-sm">{match.awayTeam}</span>
                      <Crest src={match.awayLogo} alt="" fallback={match.awayAbbr} bgColor={match.awayColor} size={28} shape="rounded" />
                      <span className={`hidden w-14 shrink-0 text-right text-[10px] font-bold uppercase sm:block ${demo || cached ? 'text-yellow-300' : 'text-accent-success'}`}>
                        {demo ? 'Demo' : cached ? 'Cached' : match.status === 'halftime' ? 'HT' : match.time || 'Live'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex min-h-44 flex-col items-center justify-center px-5 py-8 text-center">
                <Radio className="h-7 w-7 text-text-tertiary" aria-hidden="true" />
                <p className="mt-3 text-sm font-semibold text-foreground">No matches in play right now</p>
                <p className="mt-1 text-xs leading-5 text-text-tertiary">Upcoming fixtures and recent results are in Match Center.</p>
              </div>
            )}
          </div>

          <Link to="/matches" className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent-deep px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-accent-deep/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
            View all live scores <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div id="news" className="min-w-0 scroll-mt-24 lg:border-l lg:border-white/10 lg:pl-10">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Newspaper className="h-5 w-5 text-accent" aria-hidden="true" />
              <h2 className="font-display text-2xl font-semibold uppercase tracking-wide text-foreground">Top headlines</h2>
            </div>
            <Link to="/sports-news" className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
              More news <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          {newsSource === 'fallback-demo' && (
            <p className="mb-3 text-xs font-medium text-yellow-300">Sample headlines — live news is unavailable.</p>
          )}

          {newsLoading ? (
            <div role="status" aria-label="Loading headlines" className="space-y-3">
              {Array.from({ length: 2 }).map((_, index) => <div key={index} className="h-28 animate-pulse rounded-xl border border-border bg-surface" />)}
            </div>
          ) : stories.length > 0 ? (
            <ul className="space-y-3">
              {stories.map((story) => (
                <li key={`${story.id}-${story.sport || story.category}`}>
                  <Link to={articleReaderPath(story)} className="group flex min-h-28 overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-accent/30 hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
                    <span className="relative w-28 shrink-0 bg-gradient-to-br from-accent-deep/35 to-surface sm:w-36">
                      {story.image && (
                        <img
                          src={story.image}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                          onError={(event) => { event.currentTarget.style.display = 'none'; }}
                        />
                      )}
                      <span className="absolute inset-0 bg-gradient-to-r from-transparent to-card/30" aria-hidden="true" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col justify-center px-4 py-3">
                      <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-accent">{story.league || story.category}</span>
                      <span className="mt-1 line-clamp-2 text-sm font-bold leading-snug text-foreground transition-colors group-hover:text-accent sm:text-base">{story.title}</span>
                      <span className="mt-1 text-[11px] text-text-tertiary">{story.time}{newsSource === 'fallback-demo' ? ' · Example' : ''}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-xl border border-border bg-card px-5 py-10 text-sm text-text-secondary">
              Headlines will appear here when the news desk publishes them.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default HomeOverview;
