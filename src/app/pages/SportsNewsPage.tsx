import { useEffect } from 'react';
import { Link } from 'react-router';
import { ArrowRight, CalendarDays, Clock3, UserRound } from 'lucide-react';
import { PageContainer } from '../components/ui/PageContainer';
import { newsArticles } from '../data/sportsData';
import { setPageMeta } from '@/utils/seoMeta';

export function SportsNewsPage() {
  useEffect(() => {
    setPageMeta('news');
  }, []);

  return (
    <PageContainer>
      <article className="space-y-10">
        <header className="max-w-3xl">
          <p className="section-title text-xs text-accent">Sports desk</p>
          <h1 className="font-display mt-2 text-4xl font-semibold uppercase tracking-wide text-foreground sm:text-5xl">
            Sports News & Match Analysis
          </h1>
          <p className="mt-4 text-base leading-7 text-text-secondary sm:text-lg">
            Catch up on match context, rivalry storylines, player performances and competition updates, then use the ScoreHub match center to check the score behind the story.
          </p>
          <div className="mt-5 flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5">
              <CalendarDays className="h-3.5 w-3.5 text-accent" /> Match previews and reports
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5">
              <Clock3 className="h-3.5 w-3.5 text-accent-success" /> Read time shown on every story
            </span>
          </div>
        </header>

        <section aria-labelledby="news-list-heading">
          <div className="mb-5 flex items-end justify-between gap-4">
            <div>
              <p className="section-title text-xs text-accent">Latest coverage</p>
              <h2 id="news-list-heading" className="mt-1 text-2xl font-semibold text-foreground">
                Match stories and competition updates
              </h2>
            </div>
            <Link to="/matches" className="hidden items-center gap-1.5 text-sm font-semibold text-accent hover:underline sm:inline-flex">
              Open match center <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {newsArticles.map((article) => (
              <article id={`article-${article.id}`} key={article.id} className="overflow-hidden rounded-xl border border-border bg-card">
                <div className="h-44 overflow-hidden bg-surface">
                  <img
                    src={article.image}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    width="800"
                    height="480"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="p-5">
                  <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <span className="text-accent">{article.category}</span>
                    <span aria-hidden="true">•</span>
                    <span>{article.readTime}</span>
                  </div>
                  <h3 className="mt-3 text-xl font-semibold leading-tight text-foreground">{article.title}</h3>
                  <p className="mt-3 text-sm leading-6 text-text-secondary">{article.excerpt}</p>
                  <div className="mt-5 flex items-center justify-between border-t border-border pt-4 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5"><UserRound className="h-3.5 w-3.5" /> {article.author}</span>
                    <span>{article.time}</span>
                  </div>
                  <Link to="/matches" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline">
                    Check related scores <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-border bg-card p-6 sm:p-8">
          <h2 className="text-2xl font-semibold text-foreground">How to use our coverage</h2>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-text-secondary">
            News gives you the context; the match center gives you the live state. Scores, fixtures and provider availability can change, so check the match page for the most recent status before sharing or acting on a result.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link to="/football-live-scores" className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-background hover:opacity-90">
              Football scores
            </Link>
            <Link to="/nba-scores" className="rounded-lg border border-border bg-surface px-4 py-2 text-sm font-semibold text-foreground hover:bg-surface-raised">
              NBA scores
            </Link>
            <Link to="/results" className="rounded-lg border border-border bg-surface px-4 py-2 text-sm font-semibold text-foreground hover:bg-surface-raised">
              Recent results
            </Link>
          </div>
        </section>
      </article>
    </PageContainer>
  );
}

export default SportsNewsPage;
