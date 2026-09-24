import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { ArrowLeft, ArrowRight, ExternalLink, Loader2, Newspaper } from 'lucide-react';
import {
  articleReaderPath,
  articleSport,
  newsArticles as seedNews,
  seedArticleBody,
  type NewsArticle,
  type Sport,
} from '@/app/data/sportsData';
import { ESPN_NEWS_LEAGUES_BY_SPORT, fetchEspnNews } from '@/app/services/espnNews';
import { PageContainer } from '@/app/components/ui/PageContainer';
import { setPageMeta } from '@/utils/seoMeta';

type SportKey = Exclude<Sport, 'all'>;

const SPORT_KEYS: SportKey[] = ['football', 'basketball', 'soccer', 'baseball', 'tennis', 'hockey', 'golf', 'mma', 'motorsport'];

function isSportKey(value: string | null): value is SportKey {
  return value != null && (SPORT_KEYS as string[]).includes(value.toLowerCase());
}

/** Every league ScoreHub follows — only polled when the sport is unknown. */
const ALL_LEAGUES = Object.values(ESPN_NEWS_LEAGUES_BY_SPORT).flat();

const SPORT_SCORES_LINKS: Record<SportKey, { href: string; label: string }> = {
  football: { href: '/nfl-scores', label: 'NFL scores' },
  basketball: { href: '/nba-scores', label: 'NBA scores' },
  soccer: { href: '/football-live-scores', label: 'Football scores' },
  baseball: { href: '/mlb-scores', label: 'MLB scores' },
  tennis: { href: '/tennis-scores', label: 'Tennis scores' },
  hockey: { href: '/nhl-scores', label: 'NHL scores' },
  golf: { href: '/golf-scores', label: 'Golf scores' },
  mma: { href: '/mma-scores', label: 'UFC scores' },
  motorsport: { href: '/f1-scores', label: 'F1 scores' },
};

/**
 * On-site article reader (`/sports-news/:id`).
 *
 * Seed (demo) stories are hosted here in full. Live ESPN items only ever
 * carry a headline + summary — the feed has no full text — so the reader
 * shows the complete summary with related on-site stories, plus one
 * clearly-labeled link to the full article on ESPN.
 */
export function ArticleReaderPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const sportHint = searchParams.get('sport');
  const sport: SportKey | null = isSportKey(sportHint) ? (sportHint.toLowerCase() as SportKey) : null;
  const numericId = Number(id);

  // Seeds resolve instantly; the live feed overrides when it carries the id.
  const seed = Number.isFinite(numericId) ? seedNews.find((a) => a.id === numericId) : undefined;
  const [live, setLive] = useState<NewsArticle | null>(null);
  const [feed, setFeed] = useState<NewsArticle[]>([]);
  const [resolved, setResolved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setResolved(false);
    setLive(null);
    setFeed([]);
    (async () => {
      try {
        const leagues = sport ? ESPN_NEWS_LEAGUES_BY_SPORT[sport] : ALL_LEAGUES;
        if (leagues.length === 0) {
          if (!cancelled) setResolved(true);
          return;
        }
        const { articles } = await fetchEspnNews(undefined, leagues);
        if (cancelled) return;
        setFeed(articles);
        setLive(articles.find((a) => a.id === numericId) ?? null);
        setResolved(true);
      } catch {
        if (!cancelled) setResolved(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [numericId, sport]);

  const article = live ?? seed;
  const articleSportKey = article ? articleSport(article) : sport;

  useEffect(() => {
    if (article) {
      setPageMeta('news', {
        title: `${article.title} | ScoreHub`,
        description: article.excerpt,
        ogImage: article.image || undefined,
      });
    }
  }, [article]);

  const related = useMemo(() => {
    if (!article) return [];
    const pool =
      feed.length > 0
        ? feed
        : seedNews.filter((a) => articleSport(a) === articleSportKey);
    const tagOf = (a: NewsArticle) => a.league ?? a.category;
    const tag = tagOf(article);
    return [
      ...pool.filter((a) => a.id !== article.id && tagOf(a) === tag),
      ...pool.filter((a) => a.id !== article.id && tagOf(a) !== tag),
    ].slice(0, 4);
  }, [article, feed, articleSportKey]);

  if (!article && !resolved) {
    return (
      <PageContainer>
        <div className="mx-auto max-w-3xl space-y-4 py-8" aria-label="Loading story">
          <div className="h-4 w-32 animate-pulse rounded bg-surface-raised" />
          <div className="h-10 w-3/4 animate-pulse rounded bg-surface-raised" />
          <div className="h-64 animate-pulse rounded-xl bg-surface-raised" />
          <div className="h-4 w-full animate-pulse rounded bg-surface-raised" />
          <div className="h-4 w-5/6 animate-pulse rounded bg-surface-raised" />
          <p className="flex items-center gap-2 text-sm text-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading story…
          </p>
        </div>
      </PageContainer>
    );
  }

  if (!article) {
    return (
      <PageContainer>
        <div className="mx-auto max-w-3xl py-16 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/5">
            <Newspaper className="h-8 w-8 text-text-tertiary" />
          </div>
          <p className="section-title text-xs text-accent">Sports desk</p>
          <h1 className="mt-2 text-3xl font-semibold text-foreground">Story not found</h1>
          <p className="mt-3 text-text-secondary">
            This story may have expired from the live feed. Head back for the latest headlines.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              to="/sports-news"
              className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-background hover:opacity-90"
            >
              All sports news
            </Link>
            <Link
              to="/matches"
              className="rounded-lg border border-border bg-surface px-4 py-2 text-sm font-semibold text-foreground hover:bg-surface-raised"
            >
              Match center
            </Link>
          </div>
        </div>
      </PageContainer>
    );
  }

  const paragraphs = article.body ?? seedArticleBody(article.id) ?? [article.excerpt];
  const isFullText = (article.body ?? seedArticleBody(article.id)) != null;
  const scoresLink = articleSportKey ? SPORT_SCORES_LINKS[articleSportKey] : null;

  return (
    <PageContainer>
      <article className="mx-auto max-w-3xl space-y-8">
        <nav aria-label="Breadcrumb">
          <Link
            to="/sports-news"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline"
          >
            <ArrowLeft className="h-4 w-4" /> All sports news
          </Link>
        </nav>

        <header className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider">
            <span className="rounded-full bg-accent/15 px-2.5 py-1 text-accent">
              {article.league ?? article.category}
            </span>
            {live ? (
              <span className="rounded-full border border-green-500/30 bg-green-500/10 px-2.5 py-1 text-green-400">
                ESPN summary
              </span>
            ) : (
              <span className="rounded-full border border-border bg-surface px-2.5 py-1 text-text-secondary">
                Demo story
              </span>
            )}
          </div>
          <h1 className="text-3xl font-bold leading-tight text-foreground sm:text-4xl">
            {article.title}
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-secondary">
            <span className="font-semibold text-foreground">{article.author}</span>
            <span aria-hidden="true">·</span>
            <span>{article.time}</span>
            <span aria-hidden="true">·</span>
            <span>{article.readTime}</span>
          </div>
        </header>

        {article.image ? (
          <figure className="overflow-hidden rounded-xl border border-border">
            <img loading="lazy" decoding="async"
              src={article.image}
              alt={article.title}
              className="aspect-video w-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </figure>
        ) : (
          <div
            aria-hidden="true"
            className="flex aspect-video items-center justify-center rounded-xl border border-border bg-gradient-to-br from-accent/20 to-accent-deep/20"
          >
            <Newspaper className="h-12 w-12 text-accent/60" />
          </div>
        )}

        <div className="space-y-5 text-base leading-8 text-text-secondary">
          {paragraphs.map((paragraph, index) => (
            <p
              key={index}
              className={
                index === 0 ? 'text-lg font-medium leading-8 text-foreground' : undefined
              }
            >
              {paragraph}
            </p>
          ))}
        </div>

        {!isFullText && article.url && (
          <div className="rounded-xl border border-green-500/30 bg-green-500/10 p-5 sm:p-6">
            <h2 className="text-lg font-semibold text-foreground">Read the complete article</h2>
            <p className="mt-2 text-sm leading-6 text-text-secondary">
              This page shows the story summary published by ESPN. The full article lives on
              ESPN — continue there for the complete text.
            </p>
            <a
              href={article.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-background hover:opacity-90"
            >
              Read the complete article on ESPN <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        )}

        {related.length > 0 && (
          <section aria-labelledby="related-stories-heading" className="space-y-4">
            <h2 id="related-stories-heading" className="text-2xl font-semibold text-foreground">
              Related stories
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {related.map((item) => (
                <Link
                  key={item.id}
                  to={articleReaderPath(item)}
                  className="group flex gap-3 rounded-xl border border-border bg-card p-3 transition-all hover:border-accent/50 hover:bg-surface-raised"
                >
                  {item.image ? (
                    <span className="block h-20 w-24 shrink-0 overflow-hidden rounded-lg bg-surface-raised">
                      <img
                        src={item.image}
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
                  ) : (
                    <span
                      aria-hidden="true"
                      className="flex h-20 w-24 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-accent/20 to-accent-deep/20"
                    >
                      <Newspaper className="h-6 w-6 text-accent/60" />
                    </span>
                  )}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-accent">
                      {item.league ?? item.category}
                    </span>
                    <span className="mt-1 line-clamp-2 text-sm font-semibold leading-snug text-foreground group-hover:text-accent">
                      {item.title}
                    </span>
                    <span className="mt-auto pt-1 text-[11px] text-text-tertiary">{item.time}</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <div className="flex flex-wrap gap-3 border-t border-border pt-6">
          {scoresLink && (
            <Link
              to={scoresLink.href}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-background hover:opacity-90"
            >
              {scoresLink.label} <ArrowRight className="h-4 w-4" />
            </Link>
          )}
          <Link
            to="/matches"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-4 py-2 text-sm font-semibold text-foreground hover:bg-surface-raised"
          >
            Match center <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </article>
    </PageContainer>
  );
}

export default ArticleReaderPage;
