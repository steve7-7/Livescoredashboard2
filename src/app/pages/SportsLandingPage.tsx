import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { ArrowRight, BarChart3, CalendarDays, ShieldCheck } from 'lucide-react';
import { PageContainer } from '../components/ui/PageContainer';
import SportMatchBrowser from '../components/sports/SportMatchBrowser';
import SportNewsSection from '../components/sports/SportNewsSection';
import { useSportPageMatches, type LeagueTest } from '@/app/hooks/useSportPageMatches';
import { useSportFilter } from '@/app/hooks/useSportFilter';
import type { Sport } from '../data/sportsData';
import { premierLeagueStandings } from '../data/mockData';
import { getSeoPageDefinition, type SeoPageDefinition } from '@/utils/seoPages';
import { setPageMeta } from '@/utils/seoMeta';

/** Module-level predicates stay referentially stable for the matches hook. */
const isPremierLeague: LeagueTest = (league) => league.toLowerCase().includes('premier league');
/**
 * NFL rows arrive under two labels: the live feed stamps ESPN's full league
 * name ("National Football League" — scoreboard leagues[0].name) while seed
 * rows and news carry the short "NFL". The strict `=== 'NFL'` test this used
 * to have silently excluded every live row and left the page stuck on its
 * demo fallback even during NFL games. Accept both labels — and still never
 * match college football.
 */
const isNfl: LeagueTest = (league) => {
  const label = (league || '').trim().toLowerCase();
  return label === 'nfl' || label.includes('national football league');
};

interface LandingFilter {
  sport: Exclude<Sport, 'all'>;
  leagueTest?: LeagueTest;
  newsTitle: string;
}

/**
 * Which slice of the feed each landing page shows. Competition pages narrow
 * to their league (the NFL page excludes college football; the Premier League
 * page excludes the rest of soccer); sport pages take the whole sport. Each
 * page also gets a matching news section below its matches.
 */
const LANDING_FILTERS: Record<string, LandingFilter> = {
  footballScores: { sport: 'soccer', newsTitle: 'Football News' },
  premierLeagueScores: { sport: 'soccer', leagueTest: isPremierLeague, newsTitle: 'Premier League News' },
  nbaScores: { sport: 'basketball', newsTitle: 'NBA News' },
  mlbScores: { sport: 'baseball', newsTitle: 'MLB News' },
  tennisScores: { sport: 'tennis', newsTitle: 'Tennis News' },
  nhlScores: { sport: 'hockey', newsTitle: 'NHL News' },
  golfScores: { sport: 'golf', newsTitle: 'Golf News' },
  mmaScores: { sport: 'mma', newsTitle: 'MMA News' },
  f1Scores: { sport: 'motorsport', newsTitle: 'Racing News' },
  nflScores: { sport: 'football', leagueTest: isNfl, newsTitle: 'NFL News' },
};

function FilteredBrowser({ filter }: { filter: LandingFilter }) {
  const { matches, source } = useSportPageMatches(filter.sport, filter.leagueTest);
  const { searchQuery } = useSportFilter();
  return (
    <SportMatchBrowser
      sport={filter.sport}
      matches={matches}
      source={source}
      searchQuery={searchQuery}
    />
  );
}

function DataSnapshot({ page }: { page: SeoPageDefinition }) {
  const filter = LANDING_FILTERS[page.key];

  if (page.key === 'premierLeagueTable') {
    return (
      <div className="space-y-10">
        <section aria-labelledby="landing-table-heading" className="space-y-4">
          <div>
            <p className="section-title text-xs text-accent">Competition snapshot</p>
            <h2 id="landing-table-heading" className="mt-1 text-2xl font-semibold text-foreground">
              Premier League standings
            </h2>
            <p className="mt-2 text-sm text-text-secondary">
              Compare position, points, results and goal difference. Always check the live feed for the latest update.
            </p>
          </div>
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[620px] text-left text-sm">
              <caption className="sr-only">Premier League standings snapshot</caption>
              <thead className="border-b border-border bg-surface text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Pos</th>
                  <th className="px-4 py-3">Team</th>
                  <th className="px-4 py-3 text-center">P</th>
                  <th className="px-4 py-3 text-center">W</th>
                  <th className="px-4 py-3 text-center">D</th>
                  <th className="px-4 py-3 text-center">L</th>
                  <th className="px-4 py-3 text-center">GD</th>
                  <th className="px-4 py-3 text-center">Pts</th>
                </tr>
              </thead>
              <tbody>
                {premierLeagueStandings.map((standing) => (
                  <tr key={standing.team} className="border-b border-border/60 last:border-0 hover:bg-surface-raised">
                    <td className="px-4 py-3 font-semibold text-accent">{standing.position}</td>
                    <td className="px-4 py-3 font-semibold text-foreground">{standing.team}</td>
                    <td className="px-4 py-3 text-center text-text-secondary">{standing.played}</td>
                    <td className="px-4 py-3 text-center text-text-secondary">{standing.won}</td>
                    <td className="px-4 py-3 text-center text-text-secondary">{standing.drawn}</td>
                    <td className="px-4 py-3 text-center text-text-secondary">{standing.lost}</td>
                    <td className="px-4 py-3 text-center text-text-secondary">
                      {standing.goalDifference > 0 ? '+' : ''}{standing.goalDifference}
                    </td>
                    <td className="px-4 py-3 text-center font-bold text-foreground">{standing.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <FilteredBrowser
          filter={{ sport: 'soccer', leagueTest: isPremierLeague, newsTitle: 'Premier League News' }}
        />
        <SportNewsSection
          sport="soccer"
          leagueTest={isPremierLeague}
          title="Premier League News"
        />
      </div>
    );
  }

  if (!filter) return null;

  return (
    <div className="space-y-10">
      <FilteredBrowser filter={filter} />
      <SportNewsSection
        sport={filter.sport}
        leagueTest={filter.leagueTest}
        title={filter.newsTitle}
      />
    </div>
  );
}

export function SportsLandingPage() {
  const location = useLocation();
  const page = getSeoPageDefinition(location.pathname) || getSeoPageDefinition('/');


  useEffect(() => {
    if (page) setPageMeta(page.key as Parameters<typeof setPageMeta>[0]);
  }, [page]);

  if (!page) return null;

  return (
    <PageContainer>
      <article className="space-y-10">
        <header className="max-w-4xl">
          <p className="section-title text-xs text-accent">{page.eyebrow}</p>
          <h1 className="font-display mt-2 text-4xl font-semibold uppercase tracking-wide text-foreground sm:text-5xl">
            {page.heading}
          </h1>
          <p className="mt-4 max-w-3xl text-base leading-7 text-text-secondary sm:text-lg">{page.intro}</p>
          <div className="mt-5 flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5">
              <CalendarDays className="h-3.5 w-3.5 text-accent" /> Updated with connected data feeds
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-accent-success" /> Transparent coverage notes
            </span>
          </div>
        </header>

        <DataSnapshot page={page} />

        <section aria-labelledby="landing-links-heading" className="space-y-4">
          <div>
            <p className="section-title text-xs text-accent">Keep exploring</p>
            <h2 id="landing-links-heading" className="mt-1 text-2xl font-semibold text-foreground">
              More from ScoreHub
            </h2>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {page.links.map((link) => (
              <Link
                key={`${link.href}-${link.label}`}
                to={link.href}
                className="group rounded-xl border border-border bg-card p-5 transition-all hover:-translate-y-0.5 hover:border-accent/50 hover:bg-surface-raised"
              >
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h3 className="font-semibold text-foreground">{link.label}</h3>
                  <ArrowRight className="h-4 w-4 text-accent transition-transform group-hover:translate-x-1" />
                </div>
                <p className="text-sm leading-6 text-text-secondary">{link.description}</p>
              </Link>
            ))}
          </div>
        </section>

        <section id="landing-methodology" aria-labelledby="landing-methodology-heading" className="rounded-xl border border-border bg-card p-6 sm:p-8">
          <div className="flex items-start gap-4">
            <div className="mt-1 rounded-lg bg-accent/15 p-2 text-accent">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <h2 id="landing-methodology-heading" className="text-xl font-semibold text-foreground">
                Useful context, not just a number
              </h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-text-secondary">
                ScoreHub pairs a score or fixture with competition, status, standings and available statistics. Coverage and timing depend on the data provider, so we show availability notes instead of pretending every feed is complete.
              </p>
            </div>
          </div>
        </section>

        {page.faqs?.length ? (
          <section aria-labelledby="landing-faq-heading" className="space-y-4">
            <h2 id="landing-faq-heading" className="text-2xl font-semibold text-foreground">
              Frequently asked questions
            </h2>
            <div className="space-y-3">
              {page.faqs.map((faq) => (
                <details key={faq.question} className="rounded-xl border border-border bg-card p-4">
                  <summary className="cursor-pointer font-semibold text-foreground">{faq.question}</summary>
                  <p className="mt-3 max-w-3xl text-sm leading-6 text-text-secondary">{faq.answer}</p>
                </details>
              ))}
            </div>
          </section>
        ) : null}
      </article>
    </PageContainer>
  );
}

export default SportsLandingPage;
