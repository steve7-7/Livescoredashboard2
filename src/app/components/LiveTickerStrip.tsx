import { useEffect, useRef, useState } from 'react';
import { getPredictions, type ApiPrediction } from '../services/footballApi';
import { getBetigoloHistory, type BetigoloHistory } from '../services/betigoloApi';

interface TickerMatch {
  id: string;
  leagueId: string;
  homeCode: string;
  awayCode: string;
  /**
   * `null` when the feed carries no score for this fixture (upcoming
   * predictions, or a history row that omits it). Never a simulated value —
   * the card renders `vs` instead of inventing a scoreline.
   */
  homeScore: number | null;
  awayScore: number | null;
  time: string;
  homeColor: string;
  awayColor: string;
  source?: 'predictions' | 'betigolo';
}

/**
 * Score coercion for the inconsistent history feed: some endpoints send
 * numbers, some send numeric strings. Returns null when the row has no
 * usable score, so the card renders `vs` instead of a fabricated scoreline.
 */
function toScore(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Kickoff clock for an upcoming fixture, e.g. `14:30`.
 * Returns null when the row has no parseable date, so the caller can fall
 * back to a dash rather than a fabricated match minute.
 */
function formatKickoffTime(raw?: string): string | null {
  if (!raw) return null;
  const kickoff = new Date(raw);
  if (Number.isNaN(kickoff.getTime())) return null;
  return kickoff.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
}

/**
 * Short date for a finished fixture with no score, e.g. `Mar 18`.
 * Mirrors the history-row convention in `PredictionHistory.tsx`.
 */
function formatHistoryDate(raw?: string): string | null {
  if (!raw) return null;
  const matchDate = new Date(raw);
  if (Number.isNaN(matchDate.getTime())) return null;
  return matchDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export type LiveTickerMode = 'all' | 'upcoming' | 'results';

interface LiveTickerStripProps {
  /** `all` preserves the original mixed feed for existing consumers. */
  mode?: LiveTickerMode;
  /** Render as a content row inside the shared Score updates panel. */
  embedded?: boolean;
}

export function LiveTickerStrip({ mode = 'all', embedded = false }: LiveTickerStripProps = {}) {
  const [matches, setMatches] = useState<TickerMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const tickerSliderRef = useRef<HTMLDivElement>(null);

  const generateDeterministicColor = (str: string): string => {
    const hashCode = (text: string) => {
      let hash = 0;
      for (let i = 0; i < text.length; i++) {
        const char = text.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash;
      }
      return Math.abs(hash);
    };
    const hues = [0, 30, 60, 120, 240, 270, 300];
    return `hsl(${hues[hashCode(str) % hues.length]}, 70%, 50%)`;
  };

  const formatBetigoloMatch = (history: BetigoloHistory, index: number): TickerMatch => {
    // The feed is inconsistent: snake_case is the documented shape, camelCase
    // shows up from some endpoints. Fall back through both before defaulting,
    // otherwise every row renders as "HOM / AWA".
    const homeTeam = history.home_team || history.home_team_name || history.homeTeam || history.home || 'HOME';
    const awayTeam = history.away_team || history.away_team_name || history.awayTeam || history.away || 'AWAY';

    // History rows are finished matches — prefer the real score, and show the
    // result date rather than a fake clock. When the row carries no score at
    // all, render `vs` plus the date; never simulate a scoreline.
    const homeScore = toScore(history.home_score ?? history.score_home);
    const awayScore = toScore(history.away_score ?? history.score_away);
    const hasScore = homeScore !== null && awayScore !== null;

    return {
      id: `betigolo-${history.id || index}`,
      leagueId: (history.league || history.competition || 'TIPS').substring(0, 3).toUpperCase(),
      homeCode: homeTeam.substring(0, 3).toUpperCase(),
      awayCode: awayTeam.substring(0, 3).toUpperCase(),
      homeScore,
      awayScore,
      time: hasScore
        ? 'FT'
        : formatHistoryDate(history.date || history.match_date || history.match_dat) || '—',
      homeColor: generateDeterministicColor(homeTeam),
      awayColor: generateDeterministicColor(awayTeam),
      source: 'betigolo',
    };
  };

  const formatPredictionMatch = (match: ApiPrediction, index: number): TickerMatch => {
    const homeTeam = match.home_name || match.home_team || 'HOME';
    const awayTeam = match.away_name || match.away_team || 'AWAY';

    // This feed is a *tips* feed: it carries predictions and odds, not live
    // scores. A settled row sometimes includes a `result` like "2-1", which is
    // real data worth showing. Anything else has no scoreline at all, so the
    // card renders `vs` with the kickoff time rather than a random score and
    // a random match minute (which reshuffled on every 30s refresh).
    const resultScores = typeof match.result === 'string'
      ? match.result.match(/^(\d+)\s*-\s*(\d+)/)
      : null;
    const homeScore = resultScores ? Number(resultScores[1]) : null;
    const awayScore = resultScores ? Number(resultScores[2]) : null;

    return {
      id: `ticker-${match.id || index}`,
      leagueId: (match.league || match.competition_name || 'LIVE').substring(0, 3).toUpperCase(),
      homeCode: homeTeam.substring(0, 3).toUpperCase(),
      awayCode: awayTeam.substring(0, 3).toUpperCase(),
      homeScore,
      awayScore,
      time: homeScore !== null && awayScore !== null
        ? 'FT'
        : formatKickoffTime(match.start_date || match.date) || '—',
      homeColor: generateDeterministicColor(homeTeam),
      awayColor: generateDeterministicColor(awayTeam),
      source: 'predictions',
    };
  };

  useEffect(() => {
    let cancelled = false;

    const fetchTickerData = async () => {
      try {
        // The shared panel mounts only the active tab, so do not request the
        // other feed until the user asks for it. This also keeps the upcoming
        // tab from mixing finished history rows into its ticker.
        const [predictionsRes, historyRes] = await Promise.all([
          mode === 'results' ? Promise.resolve(null) : getPredictions({ market: 'classic' }),
          mode === 'upcoming' ? Promise.resolve(null) : getBetigoloHistory(),
        ]);

        const tickerMatches: TickerMatch[] = [];

        if (historyRes?.data && historyRes.data.length > 0) {
          const betigoloMatches = historyRes.data.slice(0, 5).map(formatBetigoloMatch);
          tickerMatches.push(...betigoloMatches);
        }

        if (predictionsRes?.data && predictionsRes.data.length > 0) {
          const predictionMatches = predictionsRes.data.slice(0, 10).map(formatPredictionMatch);
          tickerMatches.push(...predictionMatches);
        }

        if (!cancelled) {
          setMatches(tickerMatches);
        }
      } catch (e) {
        if (!cancelled) {
          console.error('Failed to load ticker data:', e);
          setMatches([]);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    setLoading(true);
    setMatches([]);
    fetchTickerData();
    const interval = setInterval(fetchTickerData, 30000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [mode]);

  const displayedMatches = mode === 'upcoming'
    ? matches.filter((match) => match.source === 'predictions')
    : mode === 'results'
      ? matches.filter((match) => match.source === 'betigolo')
      : matches;

  useEffect(() => {
    const slider = tickerSliderRef.current;
    if (!slider || displayedMatches.length === 0) return;

    let scrollPos = 0;
    const speed = 1;
    let animationId: number;

    const animate = () => {
      scrollPos += speed;
      slider.style.transform = `translateX(-${scrollPos}px)`;

      if (scrollPos >= slider.offsetWidth / 2) {
        scrollPos = 0;
      }

      animationId = requestAnimationFrame(animate);
    };

    animationId = requestAnimationFrame(animate);

    return () => cancelAnimationFrame(animationId);
  }, [matches, mode]);

  // Render the second pass in React rather than cloning DOM nodes inside an
  // effect. This keeps refreshes deterministic and avoids duplicate cards when
  // a feed resolves during a tab switch or a test render.
  const marqueeMatches = [...displayedMatches, ...displayedMatches];

  const emptyMessage = mode === 'upcoming'
    ? 'No upcoming fixtures are available right now.'
    : mode === 'results'
      ? 'No settled fixtures are available right now.'
      : '';

  if (loading) {
    if (!embedded) return null;
    return (
      <div className="rounded-lg border border-dashed border-border bg-surface/50 px-4 py-8 text-center text-sm text-muted-foreground">
        Loading fixtures…
      </div>
    );
  }

  if (displayedMatches.length === 0) {
    if (!embedded) return null;
    return (
      <div className="rounded-lg border border-dashed border-border bg-surface/50 px-4 py-8 text-center text-sm text-muted-foreground">
        {emptyMessage}
      </div>
    );
  }

  const Container = embedded ? 'div' : 'section';

  return (
    <Container className={`ticker-strip-container${embedded ? ' ticker-strip-container--embedded' : ''}`}>
      <div className="ticker-strip-wrapper">
        <div className="ticker-content" ref={tickerSliderRef}>
          {marqueeMatches.map((match, index) => {
            const hasScore = match.homeScore !== null && match.awayScore !== null;
            return (
              <div
                key={`${match.id}-${index}`}
                className="ticker-card"
                data-match-id={match.id}
              >
                <span className="ticker-league">{match.leagueId}</span>
                <div className="ticker-match">
                  <span className="ticker-team">{match.homeCode}</span>
                  <span className={hasScore ? 'ticker-score' : 'ticker-score ticker-vs'}>
                    {hasScore ? `${match.homeScore} - ${match.awayScore}` : 'vs'}
                  </span>
                  <span className="ticker-team">{match.awayCode}</span>
                </div>
                <span className="ticker-time">{match.time}</span>
              </div>
            );
          })}
        </div>
      </div>

      <style>{`
        .ticker-strip-container {
          width: 100%;
          padding: 8px 0;
          background: linear-gradient(90deg, #0d1117 0%, #1a1f26 50%, #0d1117 100%);
          border-bottom: 1px solid rgba(74, 74, 74, 0.3);
          text-shadow: 1px 1px 3px rgba(0, 0, 0, 1);
          overflow: hidden;
          /*
           * The hero below this strip is position:relative with an
           * absolutely-positioned background image, so as an unpositioned
           * sibling the strip was painted *under* it. Positioning the strip
           * keeps it on top even if a negative margin is reintroduced.
           */
          position: relative;
          z-index: 10;
        }

        .ticker-strip-container--embedded {
          padding: 0;
          background: transparent;
          border: 0;
          text-shadow: none;
          overflow: visible;
          position: static;
          z-index: auto;
        }

        .ticker-strip-wrapper {
          width: 100%;
          overflow: hidden;
        }

        .ticker-content {
          display: flex;
          gap: 16px;
          padding: 0 16px;
          will-change: transform;
        }

        .ticker-strip-container--embedded .ticker-content {
          padding: 0;
        }

        .ticker-card {
          flex-shrink: 0;
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 8px 16px;
          background: rgba(30, 30, 30, 0.8);
          border: 1px solid rgba(100, 100, 100, 0.2);
          border-radius: 6px;
          cursor: pointer;
          transition: all 0.3s ease;
          white-space: nowrap;
        }

        .ticker-card:hover {
          background: rgba(40, 40, 40, 0.95);
          border-color: rgba(100, 100, 100, 0.4);
        }

        .ticker-league {
          font-size: 11px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          color: #00d4ff;
          padding: 2px 6px;
          background: rgba(0, 212, 255, 0.15);
          border-radius: 3px;
        }

        .ticker-match {
          display: flex;
          align-items: center;
          gap: 8px;
          min-width: fit-content;
        }

        .ticker-team {
          font-size: 12px;
          font-weight: 600;
          color: #e1e8ed;
          min-width: 30px;
          text-align: center;
        }

        .ticker-score {
          font-size: 13px;
          font-weight: 700;
          color: #fff;
          padding: 0 6px;
          min-width: 35px;
          text-align: center;
          /* Scoreboards jitter without tabular figures (see guidelines/Guidelines.md). */
          font-variant-numeric: tabular-nums;
        }

        /*
         * A fixture with no score yet. Deliberately quieter than a scoreline so
         * "vs" is never mistaken for a result.
         */
        .ticker-vs {
          font-weight: 500;
          font-size: 11px;
          color: #b9c2cc;
          text-transform: lowercase;
        }

        .ticker-time {
          font-size: 11px;
          color: #888;
          font-weight: 500;
          min-width: 30px;
          text-align: right;
        }

        @media (max-width: 640px) {
          .ticker-card {
            padding: 6px 12px;
            gap: 8px;
          }

          .ticker-league {
            font-size: 10px;
            padding: 2px 4px;
          }

          .ticker-team {
            font-size: 11px;
            min-width: 25px;
          }

          .ticker-score {
            font-size: 12px;
            min-width: 30px;
          }

          .ticker-time {
            font-size: 10px;
            min-width: 25px;
          }
        }
      `}</style>
      </Container>
    );
  }
