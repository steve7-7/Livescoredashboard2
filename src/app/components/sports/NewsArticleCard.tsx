import { ArrowRight, ExternalLink, UserRound } from 'lucide-react';
import { Link } from 'react-router';
import { articleReaderPath, type NewsArticle } from '@/app/data/sportsData';

/**
 * One headline card linking to the on-site article reader. Shared by the
 * sports-news hub and the per-team news pages so every news surface looks
 * and behaves the same (live stories badge "ESPN"; every story opens in the
 * reader instead of bouncing to the provider).
 */
export function NewsArticleCard({ article }: { article: NewsArticle }) {
  const external = Boolean(article.url);
  const href = articleReaderPath(article);
  return (
    <Link
      id={`article-${article.id}`}
      to={href}
      aria-label={`Read "${article.title}"`}
      className="overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-accent/40"
    >
      <div className="h-44 overflow-hidden bg-surface">
        {article.image ? (
          <img
            src={article.image}
            alt=""
            loading="lazy"
            decoding="async"
            width="800"
            height="480"
            className="h-full w-full object-cover"
            onError={(e) => {
              e.currentTarget.src =
                'https://images.unsplash.com/photo-1574629810360-7efbbe195018?w=800';
            }}
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-accent/20 to-accent-deep/20" />
        )}
      </div>
      <div className="p-5">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          <span className="text-accent">{article.league ?? article.category}</span>
          <span aria-hidden="true">•</span>
          <span>{article.readTime}</span>
          {external && (
            <>
              <span aria-hidden="true">•</span>
              <span className="inline-flex items-center gap-1 text-green-400">
                ESPN <ExternalLink className="h-3 w-3" />
              </span>
            </>
          )}
        </div>
        <h3 className="mt-3 text-xl font-semibold leading-tight text-foreground">{article.title}</h3>
        <p className="mt-3 text-sm leading-6 text-text-secondary">{article.excerpt}</p>
        <div className="mt-5 flex items-center justify-between border-t border-border pt-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <UserRound className="h-3.5 w-3.5" /> {article.author}
          </span>
          <span>{article.time}</span>
        </div>
        <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-accent">
          Read story <ArrowRight className="h-3.5 w-3.5" />
        </span>
      </div>
    </Link>
  );
}

export default NewsArticleCard;
