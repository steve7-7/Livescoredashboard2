import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowRight,
  CalendarDays,
  Clock3,
  ExternalLink,
  Loader2,
  Radio,
  RefreshCw,
  Search,
  UserRound,
  Wifi,
} from 'lucide-react';
import { PageContainer } from '../components/ui/PageContainer';
import { useNews } from '../components/sports/useNewsHook';
import { ESPN_NEWS_LEAGUES } from '../services/espnNews';
import { setPageMeta } from '@/utils/seoMeta';

type Chip = { code: string; label: string };

const ALL_CHIP: Chip = { code: 'All', label: 'All leagues' };

export function SportsNewsPage() {
  useEffect(() => {
    setPageMeta('news');
  }, []);

  const { articles, source, loading, refresh } = useNews();
  const [query, setQuery] = useState('');
  const [activeCode, setActiveCode] = useState<string>('All');

  const chips: Chip[] = useMemo(
    () => [ALL_CHIP, ...ESPN_NEWS_LEAGUES.map((l) => ({ code: l.code, label: l.label }))],
    []
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return articles.filter((a) => {
      if (activeCode !== 'All' && a.leagueCode && a.leagueCode !== activeCode) {
        // Fallback articles don't carry leagueCode — show them under "All".
        return false;
      }
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.excerpt.toLowerCase().includes(q) ||
        (a.league ?? a.category).toLowerCase().includes(q)
      );
    });
  }, [articles, query, activeCode]);

  const live = source === 'espn-live';

  return (
    <PageContainer>
      <article className="space-y-10">
        <header className="max-w-3xl">
          <p className="section-title text-xs text-accent">Sports desk</p>
          <h1 className="font-display mt-2 text-4xl font-semibold uppercase tracking-wide text-foreground sm:text-5xl">
            Sports News &amp; Match Analysis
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
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5">
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-yellow-400" />
              ) : live ? (
                <Wifi className="h-3.5 w-3.5 text-green-400" />
              ) : (
                <Radio className="h-3.5 w-3.5 text-accent" />
              )}
              {loading ? 'Loading headlines…' : live ? 'Live from ESPN' : 'Demo headlines'}
            </span>
          </div>
        </header>

        <section aria-labelledby="news-list-heading">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="section-title text-xs text-accent">Latest coverage</p>
              <h2 id="news-list-heading" className="mt-1 text-2xl font-semibold text-foreground">
                Match stories and competition updates
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => refresh?.()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-raised"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <Link to="/matches" className="hidden items-center gap-1.5 text-sm font-semibold text-accent hover:underline sm:inline-flex">
                Open match center <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          {/* Filters */}
          <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-2" id="news-chips" role="tablist" aria-label="Filter by league">
              {chips.map((chip) => {
                const active = activeCode === chip.code;
                return (
                  <button
                    key={chip.code}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-league={chip.code}
                    onClick={() => setActiveCode(chip.code)}
                    className={
                      'rounded-full border px-3 py-1 text-xs font-semibold transition-colors ' +
                      (active
                        ? 'border-accent bg-accent text-background'
                        : 'border-border bg-surface text-muted-foreground hover:border-accent/40 hover:text-foreground')
                    }
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
            <label className="relative inline-flex items-center sm:w-64">
              <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-muted-foreground" />
              <input
                id="news-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search headlines…"
                className="w-full rounded-lg border border-border bg-surface py-2 pl-8 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
              />
            </label>
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-10 text-center">
              <p className="text-sm text-muted-foreground">
                {query
                  ? `No headlines match "${query}". Try a different team, league or keyword.`
                  : 'No headlines available right now. Showing demo content shortly…'}
              </p>
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {filtered.map((article) => {
                const external = Boolean(article.url);
                const href = external ? article.url! : `/sports-news#article-${article.id}`;
                const body = (
                  <>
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
                      <h3 className="mt-3 text-xl font-semibold leading-tight text-foreground">
                        {article.title}
                      </h3>
                      <p className="mt-3 text-sm leading-6 text-text-secondary">{article.excerpt}</p>
                      <div className="mt-5 flex items-center justify-between border-t border-border pt-4 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          <UserRound className="h-3.5 w-3.5" /> {article.author}
                        </span>
                        <span>{article.time}</span>
                      </div>
                      {external ? (
                        <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline">
                          Read on ESPN <ArrowRight className="h-3.5 w-3.5" />
                        </span>
                      ) : (
                        <Link to="/matches" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline">
                          Check related scores <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      )}
                    </div>
                  </>
                );
                return external ? (
                  <a
                    id={`article-${article.id}`}
                    key={article.id}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-accent/40"
                  >
                    {body}
                  </a>
                ) : (
                  <article
                    id={`article-${article.id}`}
                    key={article.id}
                    className="overflow-hidden rounded-xl border border-border bg-card"
                  >
                    {body}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-6 sm:p-8">
          <h2 className="text-2xl font-semibold text-foreground">How to use our coverage</h2>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-text-secondary">
            Headlines are pulled live from ESPN's public news feed across the Premier League, La Liga, Bundesliga, Serie A, Ligue 1 and the Champions League, then deduplicated and sorted by publish time. Scores, fixtures and provider availability can change, so check the match center for the most recent status before sharing or acting on a result.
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
