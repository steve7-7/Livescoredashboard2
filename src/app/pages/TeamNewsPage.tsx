import { useEffect, useMemo } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowRight, Loader2, Radio, RefreshCw, Wifi } from 'lucide-react';
import { PageContainer } from '../components/ui/PageContainer';
import { NewsArticleCard } from '../components/sports/NewsArticleCard';
import { useNews } from '../components/sports/useNewsHook';
import { articlesForTeam, otherTeamHubs } from '../services/teamNews';
import { ALL_CLUB_HUBS, TOP_CLUB_HUBS, resolveTeamHub, teamNewsPath } from '../data/teamHubs';
import { TeamMatchesSection } from '../components/team/TeamMatchesSection';
import { BASKETBALL_OG_IMAGE, NFL_OG_IMAGE, setPageMeta } from '@/utils/seoMeta';
import { clubHubFaqs } from '@/utils/seoFaqs';
import { SITE_URL } from '@/utils/siteUrl';

/**
 * Per-club news page: /team/arsenal → "Arsenal News".
 *
 * The fan-searchable page ("Arsenal news") with a stable, shareable URL.
 * Stories come from the same shared ESPN feeds as the news hub — live items
 * carry team tags, seed items are matched by club keywords — so there is no
 * extra network fan-out. Unknown slugs get a friendly fallback that points
 * back at the clubs we do cover.
 */
export function TeamNewsPage() {
  const { teamSlug } = useParams<{ teamSlug: string }>();
  const hub = resolveTeamHub(teamSlug);
  const { articles, source, loading, refresh } = useNews();

  useEffect(() => {
    if (!hub) return;
    setPageMeta('news', {
      title: `${hub.name} News — Latest Headlines & Updates | ScoreHub`,
      description: hub.blurb,
      keywords: `${hub.name} news, ${hub.shortName} headlines, ${hub.name} transfers, ${hub.leagueLabel} news`,
      canonicalUrl: `${SITE_URL}${teamNewsPath(hub.slug)}`,
      // A club page is about a club, not a league: it shares its sport's wide
      // card rather than borrowing a competition's crest.
      ...(hub.sportPath === 'basketball' ? { ogImage: BASKETBALL_OG_IMAGE } : {}),
      ...(hub.sportPath === 'football' ? { ogImage: NFL_OG_IMAGE } : {}),
      // The registry's launch flag gates prerender and sitemap; the runtime
      // meta must agree, or a noindex club leaks into search on client-side
      // navigation.
      robots: hub.indexable === false ? 'noindex, nofollow' : 'index, follow',
      // The question names the club, so it is built here where the hub is
      // already resolved rather than looked up by route in `seoFaqs`.
      faqs: clubHubFaqs(hub),
    });
  }, [hub]);

  const stories = useMemo(
    () => (hub ? articlesForTeam(articles, hub) : []),
    [articles, hub],
  );

  const live = source === 'espn-live';

  if (!hub) {
    return (
      <PageContainer>
        <div className="max-w-2xl space-y-6 py-12">
          <p className="section-title text-xs text-accent">Club news</p>
          <h1 className="font-display text-4xl font-semibold uppercase tracking-wide text-foreground">
            Club not found
          </h1>
          <p className="text-base leading-7 text-text-secondary">
            We don&apos;t have a news page for that club yet. Start with one of the
            covered clubs below, or browse every headline on the sports news hub.
          </p>
          <div className="flex flex-wrap gap-3">
            {TOP_CLUB_HUBS.map((club) => (
              <Link
                key={club.slug}
                to={teamNewsPath(club.slug)}
                className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/40"
              >
                <img src={club.crest} alt="" className="h-4 w-4" loading="lazy" />
                {club.name}
              </Link>
            ))}
            <Link
              to="/sports-news"
              className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-background hover:opacity-90"
            >
              All sports news
            </Link>
          </div>
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <article className="space-y-10">
        <header className="max-w-3xl">
          <nav aria-label="Team navigation" className="mb-4 flex flex-wrap gap-4 text-sm text-accent">
            <Link to="/teams">All teams</Link>
            <Link to={`/teams#league-${hub.sportPath}/${hub.leagueSlug}`}>{hub.leagueLabel} teams</Link>
            {hub.sportPath === 'basketball' && <Link to="/basketball">Basketball hub</Link>}
            {hub.sportPath === 'football' && <Link to="/nfl">NFL hub</Link>}
          </nav>
          <p className="section-title text-xs text-accent">{hub.leagueLabel} club news</p>
          <div className="mt-3 flex items-center gap-4">
            <img
              src={hub.crest}
              alt={`${hub.name} crest`}
              width={64}
              height={64}
              className="h-16 w-16"
            />
            <h1 className="font-display text-4xl font-semibold uppercase tracking-wide text-foreground sm:text-5xl">
              {hub.name} News
            </h1>
          </div>
          <p className="mt-4 text-base leading-7 text-text-secondary sm:text-lg">{hub.blurb}</p>
          <div className="mt-5 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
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
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5">
              {stories.length} {stories.length === 1 ? 'story' : 'stories'} tracked
            </span>
            <button
              type="button"
              onClick={() => refresh?.()}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 font-semibold text-foreground transition-colors hover:bg-surface-raised"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <Link
              to="/sports-news"
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 font-semibold text-accent transition-colors hover:bg-surface-raised"
            >
              All sports news <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </header>

        <TeamMatchesSection hub={hub} />

        <section aria-labelledby="team-news-list-heading">
          <div className="mb-6">
            <p className="section-title text-xs text-accent">Latest coverage</p>
            <h2 id="team-news-list-heading" className="mt-1 text-2xl font-semibold text-foreground">
              {hub.shortName} headlines and storylines
            </h2>
          </div>

          {stories.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-10 text-center">
              <p className="text-sm text-muted-foreground">
                No {hub.name} stories right now. Check back soon, or browse the full{' '}
                <Link to="/sports-news" className="font-semibold text-accent hover:underline">
                  sports news hub
                </Link>{' '}
                while you wait.
              </p>
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {stories.map((article) => (
                <NewsArticleCard key={article.id} article={article} />
              ))}
            </div>
          )}
        </section>

        <nav aria-label="More club news pages" className="rounded-xl border border-border bg-card p-6 sm:p-8">
          <h2 className="text-2xl font-semibold text-foreground">More club news pages</h2>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-text-secondary">
            Follow a different club? Every covered team has its own headlines page.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            {otherTeamHubs(hub.slug, ALL_CLUB_HUBS).map((club) => (
              <Link
                key={club.slug}
                to={teamNewsPath(club.slug)}
                className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-2 text-sm font-semibold text-foreground hover:bg-surface-raised"
              >
                <img src={club.crest} alt="" className="h-4 w-4" loading="lazy" />
                {club.name} news
              </Link>
            ))}
          </div>
        </nav>
      </article>
    </PageContainer>
  );
}

export default TeamNewsPage;
