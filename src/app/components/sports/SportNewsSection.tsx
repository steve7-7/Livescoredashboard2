import { Link } from 'react-router';
import { ArrowRight, Clock, ExternalLink, Loader2, Newspaper, Radio, Wifi } from 'lucide-react';
import { articleReaderPath, type NewsArticle, type Sport } from '@/app/data/sportsData';
import { useSportNews } from './useSportNews';
import { relativeUpdated } from '@/app/services/freshness';
import type { LeagueTest } from '@/app/hooks/useSportPageMatches';

type SportKey = Exclude<Sport, 'all'>;

const MAX_ARTICLES = 6;

function ArticleThumb({ article }: { article: NewsArticle }) {
  if (article.image) {
    return (
      <span className="relative block h-24 w-28 shrink-0 overflow-hidden rounded-lg bg-surface-raised sm:h-28 sm:w-36">
        <img
          src={article.image}
          alt=""
          aria-hidden="true"
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition-transform group-hover:scale-105"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
        />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex h-24 w-28 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-accent/20 to-accent-deep/20 sm:h-28 sm:w-36"
    >
      <Newspaper className="h-8 w-8 text-accent/60" />
    </span>
  );
}

function ArticleCard({ article }: { article: NewsArticle }) {
  const external = Boolean(article.url);
  const content = (
    <>
      <ArticleThumb article={article} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="mb-1.5 flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-text-tertiary">
          <span className="truncate text-accent">{article.league ?? article.category}</span>
          <span aria-hidden="true">·</span>
          <span className="shrink-0">{article.time}</span>
          {external && (
            <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-text-tertiary">
              ESPN <ExternalLink className="h-3 w-3" />
            </span>
          )}
        </span>
        <span className="line-clamp-2 text-sm font-bold leading-snug text-foreground transition-colors group-hover:text-accent">
          {article.title}
        </span>
        <span className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-text-secondary">
          {article.excerpt}
        </span>
        <span className="mt-auto flex items-center gap-2 pt-2 text-[11px] text-text-tertiary">
          <span className="truncate">{article.author}</span>
          <span aria-hidden="true">·</span>
          <span className="shrink-0">{article.readTime}</span>
        </span>
      </span>
    </>
  );

  const className =
    'group flex gap-4 rounded-xl border border-border bg-surface p-4 transition-all hover:border-accent/30 hover:bg-surface-raised';

  // Every story opens in the on-site reader (full text for demo stories,
  // the complete summary plus related stories for ESPN items).
  return (
    <Link to={articleReaderPath(article)} className={className} aria-label={`Read "${article.title}"`}>
      {content}
    </Link>
  );
}

export interface SportNewsSectionProps {
  sport: SportKey;
  /** Narrows live headlines to one competition (NFL page, EPL pages, …). */
  leagueTest?: LeagueTest;
  /**
   * Keep the competition filter even when it leaves the section empty, so the
   * heading and the stories always describe the same competition.
   */
  strictLeague?: boolean;
  /** Section heading, e.g. "NBA News". */
  title: string;
  /** Anchor id so a page-level jump nav can land on the headlines. */
  id?: string;
}

/**
 * Per-sport headlines for the sport pages, rendered after the match browser:
 * the basketball page shows basketball news, the NFL page NFL news, and so on.
 * Live ESPN headlines replace the seeded fallback per sport; an empty section
 * renders nothing rather than an empty box.
 */
export function SportNewsSection({
  sport,
  leagueTest,
  strictLeague = false,
  title,
  id,
}: SportNewsSectionProps) {
  const { articles, source, loading, updatedAt } = useSportNews(sport, leagueTest, {
    strictLeague,
  });
  const visible = articles.slice(0, MAX_ARTICLES);

  if (!loading && visible.length === 0) return null;

  return (
    <section
      id={id}
      tabIndex={id ? -1 : undefined}
      aria-label={title}
      className="space-y-6"
    >
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="section-title text-xs text-accent">Stay updated</p>
          <h2 className="mt-1 flex items-center gap-3 text-2xl font-semibold text-foreground">
            <Newspaper className="h-6 w-6 text-accent" />
            {title}
          </h2>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {loading ? (
            <span
              role="status"
              className="flex items-center gap-1.5 rounded-full border border-yellow-500/20 bg-yellow-500/10 px-2.5 py-1 text-yellow-400"
            >
              <Loader2 className="h-3 w-3 animate-spin" />
              Loading...
            </span>
          ) : source === 'espn-live' ? (
            <>
              <span
                role="status"
                className="flex items-center gap-1.5 rounded-full border border-green-500/20 bg-green-500/10 px-2.5 py-1 text-green-400"
              >
                <Wifi className="h-3 w-3" />
                Live · ESPN
              </span>
              {/* Only ever shown for live stories — demo seeds carry no date. */}
              {updatedAt != null && (
                <span className="flex items-center gap-1.5 text-text-tertiary">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  Updated {relativeUpdated(updatedAt)}
                </span>
              )}
            </>
          ) : (
            <span
              role="status"
              className="flex items-center gap-1.5 rounded-full border border-accent/20 bg-accent/10 px-2.5 py-1 text-accent"
            >
              <Radio className="h-3 w-3" />
              Demo News
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {visible.map((article) => (
          <ArticleCard key={article.id} article={article} />
        ))}
      </div>

      <div>
        <Link
          to="/sports-news"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline"
        >
          More sports news
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </section>
  );
}

export default SportNewsSection;
