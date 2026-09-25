import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowRight, CalendarDays, Mail, Target } from 'lucide-react';
import type { LiveMatch } from '@/app/data/sportsData';
import { Crest } from '@/app/components/ui/Crest';
import { toIsoDate } from '@/app/utils/predictionShare';
import { PredictionCard } from '@/app/components/predictions/PredictionCard';
import { getPredictions, normalizeApiPrediction } from '@/app/services/footballApi';
import { attachPredictionAssets, type PredictionAssets } from '@/app/services/espnPredictionAssets';
import type { Prediction } from '@/app/data/mockData';

interface HomeDiscoveryProps {
  matches: LiveMatch[];
  source: string;
}

/** Up to three real upcoming fixtures, one real prediction card and an email-signup invitation. */
export function HomeDiscovery({ matches, source }: HomeDiscoveryProps) {
  const navigate = useNavigate();
  /**
   * One of today's predictions, rendered with the exact same card the
   * /predictions page uses. Hidden (never faked) when the feed is empty or
   * unavailable.
   */
  const [featured, setFeatured] = useState<(Prediction & PredictionAssets) | null>(null);

  useEffect(() => {
    let alive = true;
    const today = new Date().toISOString().slice(0, 10);
    getPredictions({ market: 'classic', iso_date: today })
      .then((res) => {
        if (!alive || !res.data || res.data.length === 0) return;
        const normalized = res.data.map((p: any, i: number) => normalizeApiPrediction(p, i));
        attachPredictionAssets(normalized).then((enriched) => {
          if (alive && enriched.length > 0) setFeatured(enriched[0]);
        });
      })
      .catch(() => {
        /* feed unavailable — the section keeps its two cards without the pick */
      });
    return () => { alive = false; };
  }, []);
  const now = Date.now();
  const upcoming = source === 'loading' || source === 'fallback-demo' || source === 'cache'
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
        })
        .slice(0, 3);

  return (
    <section aria-label="More from ScoreHub" className={`mx-auto grid max-w-7xl gap-4 px-4 pb-12 sm:px-6 ${featured ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
      <div className="flex min-h-64 flex-col rounded-xl border border-border bg-card p-6 sm:p-8">
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-accent">
          <CalendarDays className="h-4 w-4" aria-hidden="true" /> Matchday ahead
        </div>
        <h2 className="font-display mt-3 text-2xl font-semibold uppercase tracking-wide text-white">Next on the slate.</h2>
        {upcoming && upcoming.length > 0 ? (
          <div className="mt-4 space-y-2">
            {upcoming.map((match) => (
              <div key={match.id} className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-surface px-3 py-2">
                <Crest src={match.homeLogo} alt={match.homeTeam} fallback={match.homeAbbr} bgColor={match.homeColor} size={26} shape="circle" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-text-tertiary">{match.league} · {match.sport}</p>
                  <p className="truncate text-sm font-bold text-foreground">{match.homeTeam} <span className="font-normal text-text-tertiary">vs</span> {match.awayTeam}</p>
                </div>
                <Crest src={match.awayLogo} alt={match.awayTeam} fallback={match.awayAbbr} bgColor={match.awayColor} size={26} shape="circle" />
                <span className="shrink-0 text-xs font-semibold text-accent">{match.time || 'Kickoff time pending'}</span>
              </div>
            ))}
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
        <img src="/home-stadium.jpg" alt="" loading="lazy" className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[75%_75%] opacity-45" onError={(event) => { event.currentTarget.style.display = 'none'; }} />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-background-deep via-background-deep/90 to-background-deep/50" />
        <div className="relative flex flex-col">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-accent">
            <Mail className="h-4 w-4" aria-hidden="true" /> The ScoreHub email
          </div>
          <h2 className="font-display mt-3 max-w-sm text-2xl font-semibold uppercase tracking-wide text-white">Stay close to the game.</h2>
          <p className="mt-3 max-w-sm text-sm leading-6 text-white/75">Find match alerts, news and updates in one place. Sign up below for ScoreHub email updates.</p>
          <a href="#newsletter" className="mt-4 inline-flex min-h-11 w-fit items-center gap-2 rounded-lg bg-accent-deep px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-accent-deep/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
            Get email updates <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </a>

          <div className="mt-6">
            <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-accent">
              <Target className="h-4 w-4" aria-hidden="true" /> Up for prediction
            </p>
            {upcoming && upcoming.length > 0 ? (
              <ul className="mt-2.5 space-y-2">
                {upcoming.map((match) => (
                  <li key={match.id}>
                    <Link
                      to={`/predictions?date=${toIsoDate(match.kickoffAt) ?? new Date().toISOString().slice(0, 10)}&match=${match.id}`}
                      className="group flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-background-deep/60 px-3 py-2 transition-colors hover:border-accent/40 hover:bg-background-deep/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <span className="flex min-w-0 items-center gap-1.5 text-xs font-bold text-white" title={`${match.homeTeam} vs ${match.awayTeam}`}>
                        <Crest src={match.homeLogo} alt={match.homeTeam} fallback={match.homeAbbr} bgColor={match.homeColor} size={18} shape="circle" />
                        <span className="min-w-0 truncate">{match.homeAbbr}</span>
                        <span className="font-normal text-white/50">vs</span>
                        <span className="min-w-0 truncate">{match.awayAbbr}</span>
                        <Crest src={match.awayLogo} alt={match.awayTeam} fallback={match.awayAbbr} bgColor={match.awayColor} size={18} shape="circle" />
                      </span>
                      <span className="flex shrink-0 items-center gap-2 text-[11px] font-semibold">
                        <span className="tabular-nums text-white/60">{match.time || 'Time TBC'}</span>
                        <span className="inline-flex items-center gap-1 text-accent transition-colors group-hover:text-white">Predict <ArrowRight className="h-3 w-3" aria-hidden="true" /></span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2.5 text-xs leading-5 text-white/60">
                No upcoming fixtures to predict right now.{' '}
                <Link to="/predictions" className="font-semibold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">Open predictions</Link>
              </p>
            )}
          </div>
        </div>
      </div>

      {/* The pick is the one PredictionCard from today's feed — same
          component, same data, same enrichment as /predictions. */}
      {featured ? (
        <PredictionCard prediction={featured} onUpgrade={() => navigate('/predictions')} />
      ) : null}
    </section>
  );
}

export default HomeDiscovery;
