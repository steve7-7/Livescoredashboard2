import React from 'react';
import { Link } from 'react-router';
import { ArrowRight, CalendarDays, Mail } from 'lucide-react';
import type { LiveMatch } from '@/app/data/sportsData';

interface HomeDiscoveryProps {
  matches: LiveMatch[];
  source: string;
}

/** Real next fixture and an email-signup invitation — no fabricated fan poll. */
export function HomeDiscovery({ matches, source }: HomeDiscoveryProps) {
  const now = Date.now();
  const next = source === 'loading' || source === 'fallback-demo' || source === 'cache'
    ? null
    : matches
        .filter((match) => match.status === 'scheduled' && (
          !match.kickoffAt || !Number.isFinite(Date.parse(match.kickoffAt)) || Date.parse(match.kickoffAt) >= now
        ))
        .sort((a, b) => {
          const aTime = Date.parse(a.kickoffAt || '');
          const bTime = Date.parse(b.kickoffAt || '');
          return (Number.isFinite(aTime) ? aTime : Number.MAX_SAFE_INTEGER)
            - (Number.isFinite(bTime) ? bTime : Number.MAX_SAFE_INTEGER);
        })[0];

  return (
    <section aria-label="More from ScoreHub" className="mx-auto grid max-w-7xl gap-4 px-4 pb-12 sm:px-6 lg:grid-cols-2">
      <div className="flex min-h-64 flex-col rounded-xl border border-border bg-card p-6 sm:p-8">
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-accent">
          <CalendarDays className="h-4 w-4" aria-hidden="true" /> Matchday ahead
        </div>
        <h2 className="font-display mt-3 text-2xl font-semibold uppercase tracking-wide text-white">Next on the slate.</h2>
        {next ? (
          <div className="mt-4 rounded-lg border border-white/10 bg-surface px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-tertiary">{next.league} · {next.sport}</p>
            <p className="mt-2 text-base font-bold text-foreground">{next.homeTeam} <span className="font-normal text-text-tertiary">vs</span> {next.awayTeam}</p>
            <p className="mt-1 text-xs font-semibold text-accent">{next.time || 'Kickoff time pending'}</p>
          </div>
        ) : (
          <p className="mt-4 text-sm leading-6 text-text-secondary">
            {source === 'loading' ? 'Checking upcoming fixtures…' : 'No verified upcoming fixture to show right now. Match Center has the full slate.'}
          </p>
        )}
        <Link to="/matches#upcoming-fixtures" className="mt-auto inline-flex items-center gap-1 pt-5 text-sm font-bold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
          Explore upcoming fixtures <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      <div className="relative flex min-h-64 flex-col overflow-hidden rounded-xl border border-accent-deep/30 bg-background-deep p-6 sm:p-8">
        <img src="/home-stadium.jpg" alt="" loading="lazy" className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[75%_75%] opacity-45" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-background-deep via-background-deep/90 to-background-deep/50" />
        <div className="relative flex h-full flex-col">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-accent">
            <Mail className="h-4 w-4" aria-hidden="true" /> The ScoreHub email
          </div>
          <h2 className="font-display mt-3 max-w-sm text-2xl font-semibold uppercase tracking-wide text-white">Stay close to the game.</h2>
          <p className="mt-3 max-w-sm text-sm leading-6 text-white/75">Find match alerts, news and updates in one place. Sign up below for ScoreHub email updates.</p>
          <a href="#newsletter" className="mt-auto inline-flex min-h-11 w-fit items-center gap-2 rounded-lg bg-accent-deep px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-accent-deep/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
            Get email updates <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}

export default HomeDiscovery;
