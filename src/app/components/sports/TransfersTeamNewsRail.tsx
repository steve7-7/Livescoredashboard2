import { ArrowRightLeft, Newspaper } from 'lucide-react';
import { Link } from 'react-router';
import { espnStoryUrl } from '@/app/services/espnTransfers';
import { articleReaderPath } from '@/app/data/sportsData';
import { useTransfers } from './useTransfersHook';
import { useNews } from './useNewsHook';

const MAX_ITEMS = 2;
const TEAM_NEWS_RE = /\b(injur(?:y|ies|ed)|fitness|doubtful|ruled out|returns?|back in training|line[- ]?up|starting xi|squad|suspended|suspension|team news|available for selection)\b/i;

/** Compact feed for transfer headlines and reported injuries/lineup updates. */
export function TransfersTeamNewsRail() {
  const { stories: transfers, loading: transfersLoading } = useTransfers(4);
  const { articles, source: newsSource, loading: newsLoading } = useNews();
  const teamNews = articles.filter((article) => TEAM_NEWS_RE.test(`${article.title} ${article.excerpt}`)).slice(0, MAX_ITEMS);
  const isDemo = newsSource === 'fallback-demo';

  return (
    <section aria-labelledby="transfers-team-news-heading" className="rounded-xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 id="transfers-team-news-heading" className="text-xs font-bold uppercase tracking-widest text-text-tertiary">
          Transfers &amp; team news
        </h3>
        <Link to="/transfers" className="shrink-0 text-xs font-bold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
          Transfer desk
        </Link>
      </div>

      <div className="space-y-4">
        <div>
          <h4 className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-text-secondary">
            <ArrowRightLeft className="h-3 w-3 text-accent" aria-hidden="true" /> Recent moves
          </h4>
          {transfersLoading ? (
            <p role="status" className="text-xs text-text-tertiary">Loading transfer headlines…</p>
          ) : transfers.length ? (
            <ul className="space-y-2">
              {transfers.slice(0, MAX_ITEMS).map((story) => {
                const href = espnStoryUrl(story.link);
                return (
                  <li key={story.id}>
                    {href ? (
                      <a href={href} target="_blank" rel="noopener noreferrer" className="block text-xs font-semibold leading-snug text-foreground hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
                        {story.headline}
                        <span className="mt-0.5 block text-[10px] font-normal text-text-tertiary">{story.timeLabel} · ESPN</span>
                      </a>
                    ) : (
                      <p className="text-xs font-semibold leading-snug text-foreground">{story.headline}<span className="mt-0.5 block text-[10px] font-normal text-text-tertiary">{story.timeLabel} · ESPN</span></p>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs leading-5 text-text-tertiary">No transfer headlines are available right now.</p>
          )}
        </div>

        <div className="border-t border-border/70 pt-3">
          <h4 className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-text-secondary">
            <Newspaper className="h-3 w-3 text-accent" aria-hidden="true" /> Injuries &amp; lineups
          </h4>
          {newsLoading ? (
            <p role="status" className="text-xs text-text-tertiary">Checking team updates…</p>
          ) : teamNews.length ? (
            <ul className="space-y-2">
              {teamNews.map((article) => (
                <li key={article.id}>
                  <Link to={articleReaderPath(article)} className="block text-xs font-semibold leading-snug text-foreground hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
                    {article.title}
                    <span className="mt-0.5 block text-[10px] font-normal text-text-tertiary">{article.time}{isDemo ? ' · Example' : ''}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs leading-5 text-text-tertiary">
              {isDemo ? 'No live injury or lineup updates are available.' : 'No injury or lineup updates in the latest headlines.'}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

export default TransfersTeamNewsRail;
