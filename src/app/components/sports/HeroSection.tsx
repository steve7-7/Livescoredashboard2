import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Bell, ChevronLeft, ChevronRight, Radio } from 'lucide-react';
import { LiveMatch } from '@/app/data/sportsData';
import { Crest } from '@/app/components/ui/Crest';

interface HeroProps {
  featuredMatches: LiveMatch[];
  onMatchClick: (match: LiveMatch) => void;
  source?: string;
}

/** Home's stadium hero: editorial imagery, but every score comes from the feed. */
const HeroSection: React.FC<HeroProps> = ({ featuredMatches, onMatchClick, source }) => {
  const [currentSlide, setCurrentSlide] = useState(0);
  const liveMatches = featuredMatches.filter((m) => m.status === 'live' || m.status === 'halftime');
  const loading = source === 'loading';
  const demo = source === 'fallback-demo';
  const cached = source === 'cache';

  useEffect(() => {
    if (liveMatches.length < 2) return;
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % liveMatches.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [liveMatches.length]);

  const currentMatch = liveMatches.length > 0
    ? liveMatches[currentSlide % liveMatches.length]
    : featuredMatches.find((match) => match.status === 'scheduled') ?? featuredMatches[0];
  const activeIndex = liveMatches.length > 0 ? currentSlide % liveMatches.length : 0;
  const matchIsLive = currentMatch?.status === 'live' || currentMatch?.status === 'halftime';
  const matchBadge = demo ? 'DEMO' : cached ? 'CACHED' : matchIsLive ? 'LIVE'
    : currentMatch?.status === 'final' ? 'FINAL' : 'UPCOMING';

  return (
    <section aria-label="Featured sports" className="relative isolate overflow-hidden border-b border-white/10 bg-background-deep">
      <img
        src="/home-stadium.jpg"
        alt=""
        width="1600"
        height="900"
        decoding="async"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[70%_center]"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-background-deep via-background-deep/85 to-background-deep/35" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-background-deep via-transparent to-background-deep/20" />

      <div className="relative mx-auto max-w-7xl px-4 pb-8 pt-12 sm:px-6 sm:pb-10 sm:pt-16 lg:pt-20">
        <div className="grid gap-9 lg:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)] lg:items-end lg:gap-12">
          <div className="max-w-2xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-accent">Your front-row seat to every game</p>
            <h1 className="mt-4 font-display text-[clamp(2.9rem,6vw,5.75rem)] font-semibold uppercase leading-[0.99] tracking-tight text-white">
              Live sports.<br />Real-time <span className="text-accent">action.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-white/80 sm:text-lg">
              Scores, stories &amp; streams — all in one place. Follow the action across the sports you love.
            </p>

            <div
              role="status"
              className={`mt-6 inline-flex flex-wrap items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                demo || loading || cached
                  ? 'border-yellow-500/30 bg-background-deep/75 text-yellow-300'
                  : 'border-accent-success/30 bg-background-deep/75 text-accent-success'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${loading ? 'animate-pulse bg-yellow-400' : demo || cached ? 'bg-yellow-400' : 'bg-accent-success'}`} aria-hidden="true" />
              {loading ? 'Checking live scores' : demo ? 'Demo scores' : cached ? 'Cached scores' : liveMatches.length > 0 ? 'Live now' : 'No matches in play'}
              {!loading && <span className="font-normal text-white/70">{demo ? 'Examples only' : `${liveMatches.length} ${liveMatches.length === 1 ? 'match' : 'matches'}`}</span>}
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <a
                href="#match-snapshot"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent-deep px-5 py-3 text-sm font-bold text-white shadow-lg shadow-accent-deep/20 transition-colors hover:bg-accent-deep/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Explore live matches <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <a
                href="#newsletter"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/20 bg-background-deep/70 px-5 py-3 text-sm font-semibold text-white backdrop-blur transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <Bell className="h-4 w-4" aria-hidden="true" /> Join for alerts
              </a>
            </div>
            <Link to="/matches#upcoming-fixtures" className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-white/75 hover:text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
              Upcoming fixtures <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {currentMatch ? (
            <div className="overflow-hidden rounded-2xl border border-white/20 bg-background-deep/85 shadow-2xl shadow-black/30 backdrop-blur-md">
              <button
                type="button"
                onClick={() => onMatchClick(currentMatch)}
                aria-label={`Open match details: ${currentMatch.homeTeam} vs ${currentMatch.awayTeam}`}
                className="group block w-full p-5 text-left transition-colors hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:p-6"
              >
                <span className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
                  <span className="min-w-0 truncate text-[11px] font-bold uppercase tracking-[0.14em] text-white/70">{currentMatch.league}</span>
                  <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider ${
                    demo || cached ? 'bg-yellow-500/15 text-yellow-300' : matchIsLive ? 'bg-accent-success/15 text-accent-success' : 'bg-white/10 text-white/80'
                  }`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${demo || cached ? 'bg-yellow-400' : matchIsLive ? 'bg-accent-success' : 'bg-white/60'}`} aria-hidden="true" />
                    {matchBadge}
                  </span>
                </span>
                <span className="mt-5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <span className="min-w-0 text-center">
                    <Crest src={currentMatch.homeLogo} alt={currentMatch.homeTeam} fallback={currentMatch.homeAbbr} bgColor={currentMatch.homeColor} size={48} shape="rounded" className="mx-auto mb-2" />
                    <span className="block truncate text-xs font-semibold text-white sm:text-sm" title={currentMatch.homeTeam}>{currentMatch.homeTeam}</span>
                  </span>
                  <span className="text-center">
                    <span className="font-display text-3xl font-bold tabular-nums text-white sm:text-4xl">
                      {currentMatch.status === 'scheduled' ? '–' : currentMatch.homeScore}
                      <span className="mx-1.5 text-white/40">:</span>
                      {currentMatch.status === 'scheduled' ? '–' : currentMatch.awayScore}
                    </span>
                    <span className="mt-1 block text-xs font-semibold uppercase tracking-wide text-accent">{currentMatch.time || currentMatch.sport}</span>
                  </span>
                  <span className="min-w-0 text-center">
                    <Crest src={currentMatch.awayLogo} alt={currentMatch.awayTeam} fallback={currentMatch.awayAbbr} bgColor={currentMatch.awayColor} size={48} shape="rounded" className="mx-auto mb-2" />
                    <span className="block truncate text-xs font-semibold text-white sm:text-sm" title={currentMatch.awayTeam}>{currentMatch.awayTeam}</span>
                  </span>
                </span>
                <span className="mt-5 flex items-center justify-between border-t border-white/10 pt-4 text-xs font-semibold text-white/75">
                  Featured {currentMatch.sport} match
                  <span className="inline-flex items-center gap-1 text-accent transition-colors group-hover:text-white">Match details <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></span>
                </span>
              </button>
              {liveMatches.length > 1 && (
                <div className="flex items-center justify-end gap-2 border-t border-white/10 px-4 py-2">
                  <button type="button" aria-label="Previous featured match" onClick={() => setCurrentSlide((prev) => (prev - 1 + liveMatches.length) % liveMatches.length)} className="rounded-md p-1.5 text-white/70 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="min-w-10 text-center text-[11px] tabular-nums text-white/60">{activeIndex + 1} / {liveMatches.length}</span>
                  <button type="button" aria-label="Next featured match" onClick={() => setCurrentSlide((prev) => (prev + 1) % liveMatches.length)} className="rounded-md p-1.5 text-white/70 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex min-h-48 flex-col justify-center rounded-2xl border border-white/15 bg-background-deep/75 p-6 backdrop-blur-md">
              <Radio className="h-6 w-6 text-accent" aria-hidden="true" />
              <p className="mt-3 text-lg font-semibold text-white">The next game starts here.</p>
              <p className="mt-1 text-sm leading-6 text-white/70">We&apos;ll show a featured match as soon as the scoreboard has a fixture.</p>
              <Link to="/matches" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline">Open Match Center <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
            </div>
          )}
        </div>

        {!loading && !demo && !cached && liveMatches.length > 0 && (
          <div className="mt-10 border-t border-white/15 pt-5 sm:mt-12" aria-label="Live match ticker">
            <div className="flex items-center gap-3">
              <span className="shrink-0 text-[10px] font-black uppercase tracking-[0.18em] text-accent-success">In play</span>
              <LiveMatchTicker matches={liveMatches} onMatchClick={onMatchClick} liveOnly className="min-w-0 overflow-hidden" />
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

interface LiveMatchTickerProps {
  matches: LiveMatch[];
  onMatchClick: (match: LiveMatch) => void;
  /** Keep the live tab honest instead of falling back to finished fixtures. */
  liveOnly?: boolean;
  /** Allows the ticker to sit inside the shared Score updates panel. */
  className?: string;
}

export const LiveMatchTicker: React.FC<LiveMatchTickerProps> = ({
  matches,
  onMatchClick,
  liveOnly = false,
  className = 'mt-10 overflow-hidden',
}) => {
  const [tickerIndex, setTickerIndex] = useState(0);
  const tickerRef = React.useRef<HTMLDivElement>(null);
  const liveMatches = matches.filter((match) => match.status === 'live' || match.status === 'halftime');
  const tickerMatches = liveOnly ? liveMatches : liveMatches.length > 0 ? liveMatches : matches;

  useEffect(() => {
    if (tickerMatches.length === 0) return;

    const interval = setInterval(() => {
      setTickerIndex((previousIndex) =>
        previousIndex === tickerMatches.length - 1 ? 0 : previousIndex + 1
      );
    }, 3000);

    return () => clearInterval(interval);
  }, [tickerMatches.length]);

  useEffect(() => {
    if (!tickerRef.current || tickerMatches.length === 0) return;

    if (typeof tickerRef.current.scrollTo === 'function') {
      tickerRef.current.scrollTo({
        left: tickerIndex * 200,
        behavior: 'smooth',
      });
    }
  }, [tickerIndex, tickerMatches.length]);

  if (tickerMatches.length === 0) return null;

  return (
    <div className={className}>
      <div ref={tickerRef} className="scrollbar-hide flex gap-3 overflow-x-auto pb-2">
        {tickerMatches.map((match) => (
          <button
            key={match.id}
            type="button"
            onClick={() => onMatchClick(match)}
            className={`flex flex-shrink-0 items-center gap-3 rounded-lg border px-4 py-2.5 transition-all ${
              match.id === tickerMatches[tickerIndex]?.id
                ? 'border-accent/50 bg-accent/15'
                : 'border-border bg-card hover:border-accent/30'
            }`}
          >
            <span className="h-1.5 w-1.5 flex-shrink-0 animate-pulse rounded-full bg-accent-success" />
            <span className="text-xs font-semibold text-foreground">{match.homeAbbr}</span>
            <span className="text-sm font-bold tabular-nums text-foreground">
              {match.homeScore} – {match.awayScore}
            </span>
            <span className="text-xs font-semibold text-foreground">{match.awayAbbr}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

export default HeroSection;
