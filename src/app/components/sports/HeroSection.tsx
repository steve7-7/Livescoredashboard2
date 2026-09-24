import React, { useState, useEffect } from 'react';
import { Link } from 'react-router';
import { ChevronLeft, ChevronRight, Play, Zap } from 'lucide-react';
import { LiveMatch } from '@/app/data/sportsData';
import { Crest } from '@/app/components/ui/Crest';

interface HeroProps {
  featuredMatches: LiveMatch[];
  onMatchClick: (match: LiveMatch) => void;
  source?: string;
}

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
    : featuredMatches[0];

  return (
    <section className="relative overflow-hidden">
      <div className="absolute inset-0 top-0">
        <img
          src="https://d64gsuwffb70l.cloudfront.net/69a9d92741a5bbac0cda4aca_1772738952946_74c79b62.png"
          alt=""
          width="1600"
          height="720"
          decoding="async"
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-background/85" />
        <div className="absolute inset-0 bg-gradient-to-r from-background via-background/80 to-background/50" />
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/40 to-transparent" />
      </div>

      <div className="relative mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10 lg:py-14">
        <div className="grid items-center gap-6 sm:gap-10 lg:grid-cols-2 lg:gap-14">
          <div>
            <div
              role="status"
              className={`mb-6 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 ${
                demo || loading || cached
                  ? 'border-yellow-500/40 bg-yellow-500/10'
                  : 'border-accent-success/40 bg-accent-success/15'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${loading ? 'animate-pulse bg-yellow-400' : demo || cached ? 'bg-yellow-400' : liveMatches.length > 0 ? 'animate-pulse bg-accent-success' : 'bg-accent-success'}`} />
              <span className={`text-xs font-bold uppercase tracking-wider ${demo || loading || cached ? 'text-yellow-400' : 'text-accent-success'}`}>
                {loading ? 'Checking live scores' : demo ? 'Demo scores' : cached ? 'Cached scores' : liveMatches.length > 0 ? 'Live now' : 'No matches in play'}
              </span>
              {!loading && (
                <span className="text-xs font-medium text-foreground">
                  {demo ? 'Examples only' : `${liveMatches.length} ${liveMatches.length === 1 ? 'match' : 'matches'}`}
                </span>
              )}
            </div>

            <h1 className="font-display mb-5 text-2xl font-semibold uppercase leading-[1.1] text-foreground sm:mb-4 sm:text-4xl md:text-5xl lg:text-6xl">
              Live Sports Scores.{' '}
              <span className="text-accent">Every moment.</span>
            </h1>
            <p className="mb-8 hidden max-w-lg text-base leading-relaxed text-foreground/90 sm:block sm:text-lg">
              Follow scores, fixtures, and match updates from connected leagues. We show when a feed is unavailable.
            </p>

            <div className="flex flex-wrap gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => {
                  document.getElementById('live-scores')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:px-6 sm:py-3 sm:text-base"
              >
                <Zap className="h-4 w-4" />
                Live scores
              </button>
              <Link
                to="/matches#upcoming-fixtures"
                className="hidden items-center gap-2 rounded-lg border border-border bg-card px-6 py-3 font-semibold text-foreground transition-colors hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:inline-flex"
              >
                <Play className="h-4 w-4" />
                Upcoming fixtures
              </Link>
            </div>
          </div>

          {currentMatch && (
            <div
              className="hidden cursor-pointer rounded-xl border border-border bg-card p-6 transition-colors hover:border-accent/40 sm:block"
              onClick={() => onMatchClick(currentMatch)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                // The carousel controls inside this card handle their own keys.
                if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onMatchClick(currentMatch);
                }
              }}
            >
              <div className="mb-6 flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  {currentMatch.leagueLogo && (
                    <img
                      src={currentMatch.leagueLogo}
                      alt=""
                      className="h-5 w-5 object-contain"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  )}
                  {currentMatch.countryLogo && (
                    <img
                      src={currentMatch.countryLogo}
                      alt=""
                      className="h-5 w-5 object-contain"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  )}
                  <span className="truncate text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {currentMatch.league}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {(currentMatch.status === 'live' || currentMatch.status === 'halftime' || demo || cached) && (
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${demo || cached ? 'border-yellow-500/40 bg-yellow-500/10' : 'border-accent-success/40 bg-accent-success/15'}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${demo || cached ? 'bg-yellow-400' : 'animate-pulse bg-accent-success'}`} />
                      <span className={`text-xs font-bold ${demo || cached ? 'text-yellow-400' : 'text-accent-success'}`}>
                        {demo ? 'DEMO' : cached ? 'CACHED' : 'LIVE'}
                      </span>
                    </span>
                  )}
                  <span className="font-mono text-sm font-bold tabular-nums text-accent">
                    {currentMatch.time}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4">
                <div className="flex-1 text-center">
                  <Crest
                    src={currentMatch.homeLogo}
                    alt={currentMatch.homeTeam}
                    fallback={currentMatch.homeAbbr}
                    bgColor={currentMatch.homeColor}
                    size={64}
                    shape="rounded"
                    className="mx-auto mb-3"
                  />
                  <p className="text-sm font-semibold leading-tight text-foreground">
                    {currentMatch.homeTeam}
                  </p>
                </div>

                <div className="px-2 text-center sm:px-4">
                  <div className="flex items-center gap-3">
                    <span className="font-display text-4xl font-bold tabular-nums text-foreground sm:text-5xl">
                      {currentMatch.status === 'scheduled' ? '–' : currentMatch.homeScore}
                    </span>
                    <span className="text-2xl font-light text-muted-foreground">–</span>
                    <span className="font-display text-4xl font-bold tabular-nums text-foreground sm:text-5xl">
                      {currentMatch.status === 'scheduled' ? '–' : currentMatch.awayScore}
                    </span>
                  </div>
                  <p className="mt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {currentMatch.sport}
                  </p>
                </div>

                <div className="flex-1 text-center">
                  <Crest
                    src={currentMatch.awayLogo}
                    alt={currentMatch.awayTeam}
                    fallback={currentMatch.awayAbbr}
                    bgColor={currentMatch.awayColor}
                    size={64}
                    shape="rounded"
                    className="mx-auto mb-3"
                  />
                  <p className="text-sm font-semibold leading-tight text-foreground">
                    {currentMatch.awayTeam}
                  </p>
                </div>
              </div>

              {liveMatches.length > 1 && (
                <div className="mt-6 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    aria-label="Previous featured match"
                    onClick={(e) => {
                      e.stopPropagation();
                      setCurrentSlide((prev) => (prev - 1 + liveMatches.length) % liveMatches.length);
                    }}
                    className="p-1 text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  {liveMatches.slice(0, 5).map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      aria-label={`Show featured match ${i + 1}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setCurrentSlide(i);
                      }}
                      className={`h-1.5 rounded-full transition-all ${
                        i === currentSlide % liveMatches.length ? 'w-6 bg-accent' : 'w-1.5 bg-muted-foreground/50 hover:bg-muted-foreground'
                      }`}
                    />
                  ))}
                  <button
                    type="button"
                    aria-label="Next featured match"
                    onClick={(e) => {
                      e.stopPropagation();
                      setCurrentSlide((prev) => (prev + 1) % liveMatches.length);
                    }}
                    className="p-1 text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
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
