import { Link, useParams } from 'react-router';
import { ArrowRight } from 'lucide-react';
import type { Sport } from '@/app/data/sportsData';
import { useSportFilter } from '@/app/hooks/useSportFilter';
import { useSportPageMatches } from '@/app/hooks/useSportPageMatches';
import SportMatchBrowser from '@/app/components/sports/SportMatchBrowser';
import SportNewsSection from '@/app/components/sports/SportNewsSection';
import { PageContainer } from '@/app/components/ui/PageContainer';
import NotFound from './NotFound';

type SportKey = Exclude<Sport, 'all'>;

const SPORT_KEYS: SportKey[] = ['football', 'basketball', 'soccer', 'baseball', 'tennis', 'hockey', 'golf', 'mma', 'motorsport'];

const SPORT_META: Record<SportKey, { eyebrow: string; title: string; blurb: string }> = {
  football: {
    eyebrow: 'American football coverage',
    title: 'Football scores & schedule',
    blurb:
      'Every football match in one place — live scores with the game clock, half-time breaks, finished results and the upcoming schedule with kickoff times and odds.',
  },
  basketball: {
    eyebrow: 'Basketball coverage',
    title: 'Basketball scores & schedule',
    blurb:
      'Follow basketball live with the period clock, track finished games, and browse upcoming fixtures with dates, times and odds.',
  },
  soccer: {
    eyebrow: 'Soccer coverage',
    title: 'Soccer scores & schedule',
    blurb:
      'Live soccer scores with the match minute, half-time and full-time results, plus upcoming fixtures grouped by competition and date — with odds.',
  },
  baseball: {
    eyebrow: 'Baseball coverage',
    title: 'Baseball scores & schedule',
    blurb:
      'Inning-by-inning live scores, final results and the upcoming baseball schedule with first-pitch times and odds.',
  },
  tennis: {
    eyebrow: 'Tennis coverage',
    title: 'Tennis scores & schedule',
    blurb:
      'Live tennis scores by set, completed matches and upcoming ties with start times and odds.',
  },
  hockey: {
    eyebrow: 'Hockey coverage',
    title: 'Hockey scores & schedule',
    blurb:
      'Live hockey scores with the period clock, final results and upcoming games with puck-drop times and odds.',
  },
  golf: {
    eyebrow: 'Golf coverage',
    title: 'Golf scores & schedule',
    blurb:
      'Team-event sessions with live points, completed rounds and upcoming tournaments with start times from the PGA Tour and LPGA boards.',
  },
  mma: {
    eyebrow: 'MMA coverage',
    title: 'UFC fight scores & schedule',
    blurb:
      'Every fight on the card — live round clocks, decision and finish results, and upcoming main events with start times.',
  },
  motorsport: {
    eyebrow: 'Formula 1 coverage',
    title: 'F1 session times & results',
    blurb:
      'Race weekends at a glance: practice, qualifying and grand prix sessions with local start times, broadcast notes and completed results.',
  },
};

const SPORT_NEWS_TITLES: Record<SportKey, string> = {
  football: 'Football News',
  basketball: 'Basketball News',
  soccer: 'Soccer News',
  baseball: 'Baseball News',
  tennis: 'Tennis News',
  hockey: 'Hockey News',
  golf: 'Golf News',
  mma: 'MMA News',
  motorsport: 'Racing News',
};

const RELATED_LINKS = [
  {
    href: '/matches',
    label: 'Match Center',
    description: 'Every sport side by side with standings.',
  },
  {
    href: '/streams',
    label: 'Live streams',
    description: 'Watch the matches that are on now.',
  },
  {
    href: '/predictions',
    label: 'Predictions',
    description: 'Picks with confidence and methodology notes.',
  },
];

function isSportKey(value: string | undefined): value is SportKey {
  return value != null && (SPORT_KEYS as string[]).includes(value.toLowerCase());
}

function SportPageView({ sport }: { sport: SportKey }) {
  const meta = SPORT_META[sport];
  const { searchQuery } = useSportFilter();
  const { matches, source } = useSportPageMatches(sport);

  return (
    <PageContainer>
      <article className="space-y-10">
        <header className="max-w-4xl">
          <p className="section-title text-xs text-accent">{meta.eyebrow}</p>
          <h1 className="font-display mt-2 text-4xl font-semibold uppercase tracking-wide text-foreground sm:text-5xl">
            {meta.title}
          </h1>
          <p className="mt-4 max-w-3xl text-base leading-7 text-text-secondary sm:text-lg">
            {meta.blurb}
          </p>
        </header>

        <SportMatchBrowser
          sport={sport}
          matches={matches}
          source={source}
          searchQuery={searchQuery}
        />

        <SportNewsSection sport={sport} title={SPORT_NEWS_TITLES[sport]} />

        <section aria-labelledby="sport-related-heading" className="space-y-4">
          <h2 id="sport-related-heading" className="text-2xl font-semibold text-foreground">
            Keep exploring
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            {RELATED_LINKS.map((link) => (
              <Link
                key={link.href}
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
      </article>
    </PageContainer>
  );
}

/**
 * Canonical per-sport page (`/sport/basketball`, …): the sport's live,
 * half-time, finished and upcoming matches plus a date-grouped schedule, all
 * with competition flags and crests, dates, times and odds.
 */
export function SportPage() {
  const { sport: param } = useParams();
  if (!isSportKey(param)) return <NotFound />;
  return <SportPageView sport={param.toLowerCase() as SportKey} />;
}

export default SportPage;
