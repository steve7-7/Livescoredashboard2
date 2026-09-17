import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ChevronLeft, ChevronRight, CheckCircle2, MinusCircle, XCircle } from 'lucide-react';
import { getBetigoloHistory, normalizeBetigoloResult, type BetigoloResult } from '../services/betigoloApi';

interface ResultCard {
  id: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  prediction: string;
  outcome: 'win' | 'loss' | 'push';
  league: string;
  odds: string;
  profit: string;
}

function abbr(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 3).toUpperCase();
}

function OutcomeIcon({ outcome }: { outcome: ResultCard['outcome'] }) {
  if (outcome === 'win') {
    return (
      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-accent-success/40 bg-accent-success/15 text-accent-success">
        <CheckCircle2 className="h-3.5 w-3.5" />
      </span>
    );
  }
  if (outcome === 'push') {
    return (
      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface-raised text-muted-foreground">
        <MinusCircle className="h-3.5 w-3.5" />
      </span>
    );
  }
  return (
    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-destructive/40 bg-destructive/15 text-destructive">
      <XCircle className="h-3.5 w-3.5" />
    </span>
  );
}

interface RecentResultsSliderProps {
  /** Render the cards without a second full-width section inside Score updates. */
  embedded?: boolean;
}

export function RecentResultsSlider({ embedded = false }: RecentResultsSliderProps = {}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [results, setResults] = useState<ResultCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);

  useEffect(() => {
    const fetchResults = async () => {
      try {
        const res = await getBetigoloHistory();
        if (res.data && res.data.length > 0) {
          const normalized = res.data.map((r: BetigoloResult, i: number) => {
            const n = normalizeBetigoloResult(r, i);
            return {
              id: n.id,
              homeTeam: n.homeTeam,
              awayTeam: n.awayTeam,
              homeScore: n.homeScore,
              awayScore: n.awayScore,
              prediction: n.prediction,
              outcome: n.outcome,
              league: n.league,
              odds: n.odds,
              profit: n.profit,
            };
          });
          setResults(normalized);
        }
      } catch (e) {
        console.error('Failed to load recent results:', e);
      } finally {
        setLoading(false);
      }
    };

    fetchResults();
  }, []);

  const scroll = useCallback((direction: 'left' | 'right') => {
    if (trackRef.current) {
      const scrollAmount = 240 * 2;
      trackRef.current.scrollBy({
        left: direction === 'right' ? scrollAmount : -scrollAmount,
        behavior: 'smooth',
      });
    }
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || results.length === 0 || !autoScroll || track.scrollWidth <= track.clientWidth) return;

    let animationFrame = 0;
    let previousTimestamp = 0;

    const animate = (timestamp: number) => {
      if (previousTimestamp === 0) previousTimestamp = timestamp;
      const elapsed = timestamp - previousTimestamp;
      previousTimestamp = timestamp;
      track.scrollLeft += elapsed * 0.035;

      if (track.scrollLeft + track.clientWidth >= track.scrollWidth - 2) {
        track.scrollLeft = 0;
      }

      animationFrame = requestAnimationFrame(animate);
    };

    animationFrame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animationFrame);
  }, [results.length, autoScroll]);

  const pause = () => setAutoScroll(false);
  const resume = () => setAutoScroll(true);

  const wins = results.filter((r) => r.outcome === 'win').length;
  const winRate = results.length ? Math.round((wins / results.length) * 100) : 0;

  const looped = useMemo(
    () => (results.length > 6 ? [...results, ...results] : results),
    [results]
  );

  const Container = embedded ? 'div' : 'section';
  const containerClassName = embedded
    ? 'group relative w-full overflow-hidden'
    : 'group relative z-10 w-full overflow-hidden border-y border-border bg-surface/60 py-5';

  const scrollControls = (
    <>
      <button
        type="button"
        onClick={() => scroll('left')}
        className="rounded-md border border-border bg-card p-1.5 text-foreground hover:bg-surface-raised"
        aria-label="Scroll left"
      >
        <ChevronLeft className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={() => scroll('right')}
        className="rounded-md border border-border bg-card p-1.5 text-foreground hover:bg-surface-raised"
        aria-label="Scroll right"
      >
        <ChevronRight className="h-3.5 w-3.5" />
      </button>
    </>
  );

  if (loading) {
    return (
      <div className={embedded ? 'w-full' : 'relative z-10 w-full px-4 py-5 sm:px-6'}>
        <div className={embedded ? 'w-full' : 'mx-auto max-w-7xl'}>
          {!embedded && <div className="mb-3 h-4 w-48 rounded bg-surface-raised" />}
          <div className="flex gap-3 overflow-hidden">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-[7.5rem] w-56 shrink-0 rounded-lg border border-border bg-card" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (results.length === 0) {
    if (!embedded) return null;
    return (
      <div className="rounded-lg border border-dashed border-border bg-surface/50 px-4 py-8 text-center text-sm text-muted-foreground">
        No settled results are available right now.
      </div>
    );
  }

  return (
    <Container
      className={containerClassName}
      onMouseEnter={pause}
      onMouseLeave={resume}
      onFocusCapture={pause}
      onBlurCapture={resume}
    >
      {embedded ? (
        <div className="mb-3 flex justify-end gap-2">
          {scrollControls}
        </div>
      ) : (
        <div className="mx-auto mb-4 flex max-w-7xl items-end justify-between gap-3 px-4 sm:px-6">
          <div>
            <h2 className="section-title text-xs text-foreground">Recent results & picks</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {results.length} settled · {wins}W · {winRate}% hit rate
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/results"
              className="text-xs font-semibold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              View all
            </Link>
            {scrollControls}
          </div>
        </div>
      )}

      <div
        ref={trackRef}
        className={`scrollbar-hide mx-auto flex max-w-7xl gap-3 overflow-x-auto scroll-smooth snap-x snap-mandatory ${embedded ? 'px-0' : 'px-4 sm:px-6'}`}
      >
        {looped.map((result, index) => (
          <Link
            key={`${result.id}-${index}`}
            to="/results"
            className="w-56 shrink-0 snap-start rounded-lg border border-border bg-card p-3.5 transition-colors hover:border-accent/40"
          >
            <div className="mb-2 flex items-start justify-between gap-2">
              <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {result.league}
              </p>
              <OutcomeIcon outcome={result.outcome} />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-raised text-[10px] font-bold text-foreground">
                    {abbr(result.homeTeam)}
                  </span>
                  <span className="truncate text-sm font-semibold text-foreground">{result.homeTeam}</span>
                </span>
                <span className="font-display text-base font-bold tabular-nums text-foreground">
                  {result.homeScore}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-raised text-[10px] font-bold text-foreground">
                    {abbr(result.awayTeam)}
                  </span>
                  <span className="truncate text-sm font-semibold text-foreground">{result.awayTeam}</span>
                </span>
                <span className="font-display text-base font-bold tabular-nums text-foreground">
                  {result.awayScore}
                </span>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-border pt-2 text-[11px]">
              <span className="truncate text-muted-foreground">
                Pick <span className="font-semibold text-accent">{result.prediction}</span>
              </span>
              <span
                className={`shrink-0 font-semibold tabular-nums ${
                  result.outcome === 'win' ? 'text-accent-success' : result.outcome === 'loss' ? 'text-destructive' : 'text-muted-foreground'
                }`}
              >
                {result.profit}u
              </span>
            </div>
          </Link>
        ))}
      </div>

      <style>{`
        .scrollbar-hide::-webkit-scrollbar { display: none; }
        .scrollbar-hide { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
    </Container>
  );
}
