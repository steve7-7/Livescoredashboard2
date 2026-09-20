import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { ArrowRight, BarChart3, CalendarDays, Radio, ShieldCheck } from 'lucide-react';
import { PageContainer } from '../components/ui/PageContainer';
import { useMatchModal } from '../components/sports/AppLayout';
import { liveMatches, type LiveMatch } from '../data/sportsData';
import { fetchEspnMatches } from '@/app/services/espnMatches';
import { premierLeagueStandings } from '../data/mockData';
import { getSeoPageDefinition, type SeoPageDefinition } from '@/utils/seoPages';
import { setPageMeta } from '@/utils/seoMeta';

function matchFilterForPage(page: SeoPageDefinition, matches: LiveMatch[]) {
  switch (page.key) {
    case 'footballScores':
      return matches.filter((match) => match.sport === 'soccer');
    case 'premierLeagueScores':
      return matches.filter(
        (match) => match.sport === 'soccer' && match.league.toLowerCase().includes('premier league'),
      );
    case 'nbaScores':
      return matches.filter((match) => match.league === 'NBA' || match.sport === 'basketball');
    case 'mlbScores':
      return matches.filter((match) => match.league === 'MLB' || match.sport === 'baseball');
    case 'tennisScores':
      return matches.filter((match) => match.sport === 'tennis');
    case 'nhlScores':
      return matches.filter((match) => match.league === 'NHL' || match.sport === 'hockey');
    case 'nflScores':
      return matches.filter((match) => match.league === 'NFL');
    default:
      return [];
  }
}

// Live feed mixes in-progress, scheduled, and finished matches — in-progress
// first so the snapshot earns its "Live feed" heading.
function liveFirst(matches: LiveMatch[]): LiveMatch[] {
  const rank = (status: string) =>
    status === 'live' ? 0 : status === 'halftime' ? 1 : status === 'scheduled' ? 2 : 3;
  return [...matches].sort((a, b) => rank(a.status) - rank(b.status));
}

function formatStatus(status: string) {
  if (status === 'halftime') return 'Half-time';
  if (status === 'final') return 'Final';
  if (status === 'scheduled') return 'Upcoming';
  return 'Live';
}

function DataSnapshot({
  page,
  onMatchClick,
}: {
  page: SeoPageDefinition;
  onMatchClick: (match: (typeof liveMatches)[number]) => void;
}) {
  // Seed renders instantly; the live feed replaces it when it resolves. When
  // the live feed has nothing for this sport (or fails), the seed stays.
  const [liveFeed, setLiveFeed] = useState<LiveMatch[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchEspnMatches()
      .then(({ matches }) => {
        if (!cancelled) setLiveFeed(matches);
      })
      .catch(() => {
        if (!cancelled) setLiveFeed([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const matches = useMemo(() => {
    if (liveFeed === null) return liveFirst(matchFilterForPage(page, liveMatches));
    const filtered = matchFilterForPage(page, liveFeed);
    return liveFirst(filtered.length > 0 ? filtered : matchFilterForPage(page, liveMatches));
  }, [page, liveFeed]);

  if (page.key === 'premierLeagueTable') {
    return (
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
    );
  }

  if (matches.length === 0) return null;

  return (
    <section aria-labelledby="landing-snapshot-heading" className="space-y-4">
      <div>
        <p className="section-title text-xs text-accent">Live feed snapshot</p>
        <h2 id="landing-snapshot-heading" className="mt-1 text-2xl font-semibold text-foreground">
          Matches currently listed
        </h2>
        <p className="mt-2 text-sm text-text-secondary">
          Match availability changes with competition schedules and the connected sports data providers.
        </p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {matches.slice(0, 6).map((match) => (
          <button
            key={match.id}
            type="button"
            onClick={() => onMatchClick(match)}
            aria-haspopup="dialog"
            aria-label={`View details for ${match.homeTeam} versus ${match.awayTeam}`}
            className="group w-full rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-accent/50 hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <div className="mb-3 flex items-center justify-between gap-3 text-xs text-muted-foreground">
              <span className="truncate">{match.league}</span>
              <span className="inline-flex items-center gap-1.5 text-accent-success">
                <Radio className="h-3.5 w-3.5" /> {formatStatus(match.status)}
              </span>
            </div>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
              <span className="truncate text-sm font-semibold text-foreground">{match.homeTeam}</span>
              <span className="font-display text-lg font-bold tabular-nums text-foreground">
                {match.homeScore} – {match.awayScore}
              </span>
              <span className="truncate text-right text-sm font-semibold text-foreground">{match.awayTeam}</span>
            </div>
            <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
              <span>{match.time}</span>
              <span className="inline-flex items-center gap-1 text-accent opacity-0 transition-opacity group-hover:opacity-100">
                Match details <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}

export function SportsLandingPage() {
  const location = useLocation();
  const page = getSeoPageDefinition(location.pathname) || getSeoPageDefinition('/');
  const matchModal = useMatchModal();
  const onMatchClick = matchModal?.onMatchClick ?? (() => undefined);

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

        <DataSnapshot page={page} onMatchClick={onMatchClick} />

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
