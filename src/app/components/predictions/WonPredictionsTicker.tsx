import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { CheckCircle2, Target, Trophy } from 'lucide-react';
import { getBetigoloHistory, normalizeBetigoloResult } from '@/app/services/betigoloApi';
import { getPredictions, normalizeApiPrediction } from '@/app/services/footballApi';
import { isPendingPrediction } from '@/app/utils/predictionStatus';
import { toIsoDate } from '@/app/utils/predictionShare';
import type { Prediction } from '@/app/data/mockData';

type SettledPrediction = ReturnType<typeof normalizeBetigoloResult>;
type TodayPick = Prediction & { pickCode?: string; source?: 'mock' | 'live-api' };

const MAX_WINS = 20;
const MAX_TODAYS = 8;

const formatMatchDate = (date: string) => {
  const matchDate = new Date(date);
  return Number.isNaN(matchDate.getTime())
    ? 'Recently completed'
    : matchDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

const formatKickoff = (date: string) => {
  const matchDate = new Date(date);
  if (Number.isNaN(matchDate.getTime())) return 'Time TBC';
  const time = matchDate.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const today = new Date().toDateString();
  return matchDate.toDateString() === today
    ? time
    : `${matchDate.toLocaleDateString(undefined, { weekday: 'short' })} ${time}`;
};

interface CardInteraction {
  onHoverChange: (hovering: boolean) => void;
}

function WonCard({ win, duplicate, onHoverChange }: { win: SettledPrediction; duplicate: boolean } & CardInteraction) {
  return (
    <Link
      to="/predictions#prediction-history"
      tabIndex={duplicate ? -1 : 0}
      onPointerEnter={() => onHoverChange(true)}
      onPointerLeave={() => onHoverChange(false)}
      onFocus={() => onHoverChange(true)}
      onBlur={() => onHoverChange(false)}
      aria-label={`Won prediction: ${win.homeTeam} ${win.homeScore} to ${win.awayScore} ${win.awayTeam}. Pick ${win.prediction}, won ${win.profit} at odds ${win.odds}. View the full record.`}
      className="flex w-[calc(100vw-2rem)] max-w-80 shrink-0 items-center gap-2 rounded-lg border border-accent-success/25 bg-surface/80 px-2.5 py-2 transition-colors hover:border-accent-success/50 hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent sm:gap-2.5 sm:px-3 sm:w-80"
    >
      <span className="trending-ticker-text flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-accent-success/10 text-accent-success">
        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="trending-ticker-text min-w-0 flex-1">
        <span className="block truncate text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          {win.league} · {formatMatchDate(win.date)}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-xs font-bold text-foreground">
          <span className="min-w-0 truncate" title={win.homeTeam}>{win.homeTeam}</span>
          <span className="shrink-0 tabular-nums text-accent">{win.homeScore}–{win.awayScore}</span>
          <span className="min-w-0 truncate" title={win.awayTeam}>{win.awayTeam}</span>
        </span>
      </span>
      <span className="trending-ticker-text flex max-w-24 shrink-0 flex-col sm:max-w-32 items-end gap-0.5 text-[10px] font-bold">
        <span className="truncate text-foreground">{win.prediction}</span>
        <span className="tabular-nums text-accent-success">Won {win.profit} @ {win.odds}</span>
      </span>
    </Link>
  );
}

function TodayCard({ pick, duplicate, onHoverChange }: { pick: TodayPick; duplicate: boolean } & CardInteraction) {
  // The predictions page opens pinned to this day and scrolls this exact card
  // into view (same deep-link format as shared predictions).
  const params = new URLSearchParams();
  const iso = toIsoDate(pick.date);
  if (iso) params.set('date', iso);
  params.set('match', pick.id);
  return (
    <Link
      to={`/predictions?${params.toString()}`}
      tabIndex={duplicate ? -1 : 0}
      onPointerEnter={() => onHoverChange(true)}
      onPointerLeave={() => onHoverChange(false)}
      onFocus={() => onHoverChange(true)}
      onBlur={() => onHoverChange(false)}
      aria-label={`Upcoming prediction: ${pick.homeTeam} versus ${pick.awayTeam}. Pick ${pick.prediction}, kickoff ${formatKickoff(pick.date)}. Open on the predictions page.`}
      className="flex w-[calc(100vw-2rem)] max-w-80 shrink-0 items-center gap-2 rounded-lg border border-border bg-surface/80 px-2.5 py-2 transition-colors hover:border-accent/40 hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent sm:gap-2.5 sm:px-3 sm:w-80"
    >
      <span className="trending-ticker-text flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-accent/10 text-accent">
        <Target className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="trending-ticker-text min-w-0 flex-1">
        <span className="block truncate text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          {pick.league} · {formatKickoff(pick.date)}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-xs font-bold text-foreground">
          <span className="min-w-0 truncate" title={pick.homeTeam}>{pick.homeTeam}</span>
          <span className="shrink-0 text-muted-foreground">vs</span>
          <span className="min-w-0 truncate" title={pick.awayTeam}>{pick.awayTeam}</span>
        </span>
      </span>
      <span className="trending-ticker-text flex max-w-24 shrink-0 flex-col sm:max-w-32 items-end gap-0.5 text-[10px] font-bold">
        <span className="truncate text-foreground">{pick.prediction}</span>
        <span className="tabular-nums text-muted-foreground">{pick.odds && pick.odds !== '—' ? `@ ${pick.odds}` : 'Odds TBC'}</span>
      </span>
    </Link>
  );
}

/**
 * A scrolling strip with one pass of the day's prediction record: settled
 * wins first, then today's open picks (the order the cards appear in).
 * Every card is clickable: wins open the full graded record, today's picks
 * deep-link to that card on the predictions page.
 *
 * Wins come from the settled BetiGolo history feed; when that provider is
 * unavailable the service answers with demo rows, which are never presented
 * as a record, so that half stays empty instead. Today's picks come from the
 * same football-prediction-api feed the predictions page lists, pending rows
 * only. The ticker renders only when at least one card exists.
 */
export function WonPredictionsTicker() {
  const [wins, setWins] = useState<SettledPrediction[]>([]);
  const [todays, setTodays] = useState<TodayPick[]>([]);
  const [ready, setReady] = useState(false);
  // Each pass must be at least one viewport wide so translating by exactly
  // half the track never exposes a blank gap (same trick as the trending ticker).
  const [repeatCount, setRepeatCount] = useState(0);
  // The strip auto-scrolls continuously; it pauses only while a specific card
  // is hovered or focused, so that card is stationary long enough to click.
  const [paused, setPaused] = useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);
  const groupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [history, picks] = await Promise.allSettled([
        getBetigoloHistory(),
        getPredictions(),
      ]);
      if (!alive) return;
      if (history.status === 'fulfilled') {
        const { data, error } = history.value;
        // Demo/placeholder rows are not a record — keep the wins side quiet.
        if (!error && data) {
          setWins(
            data.map((row, index) => normalizeBetigoloResult(row, index))
              .filter((row) => row.outcome === 'win')
              .slice(0, MAX_WINS),
          );
        }
      }
      if (picks.status === 'fulfilled') {
        const { data } = picks.value;
        if (data && data.length > 0) {
          setTodays(
            data.map((row, index) => normalizeApiPrediction(row, index) as TodayPick)
              .filter((row) => isPendingPrediction(row))
              .slice(0, MAX_TODAYS),
          );
        }
      }
      setReady(true);
    })();
    return () => { alive = false; };
  }, []);

  const cardsReady = wins.length > 0 || todays.length > 0;

  useEffect(() => {
    const viewport = viewportRef.current;
    const group = groupRef.current;
    if (!viewport || !group) { setRepeatCount(0); return; }
    const measure = () => {
      const width = group.scrollWidth;
      const viewportWidth = viewport.clientWidth;
      setRepeatCount(width > 0 && viewportWidth > 0
        ? Math.max(1, Math.ceil(viewportWidth / width)) : 0);
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure);
      observer.observe(viewport);
      observer.observe(group);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [wins, todays, cardsReady]);

  if (!ready || !cardsReady) return null;

  const totalCards = wins.length + todays.length;
  const repeats = Array.from({ length: Math.max(1, repeatCount) }, (_, index) => index);
  const counts = [
    wins.length > 0 ? `${wins.length} won` : '',
    todays.length > 0 ? `${todays.length} today` : '',
  ].filter(Boolean).join(' · ');

  return (
    <section aria-label="Prediction pulse" className="rounded-lg border border-border bg-card/60">
      <div className="mx-auto max-w-7xl px-4 py-2.5 sm:px-6">
        <div className="mb-1.5 flex min-w-0 flex-col items-start gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4 sm:gap-y-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Trophy className="h-4 w-4 text-accent-success" aria-hidden="true" />
            <h2 className="trending-ticker-text font-display text-sm font-semibold uppercase tracking-wide text-foreground">
              Prediction pulse
            </h2>
            <span className="trending-ticker-text text-[10px] font-medium text-muted-foreground">
              {counts}
            </span>
          </div>
          <span className="trending-ticker-text max-w-full break-words text-[11px] text-muted-foreground sm:text-right">
            Settled wins first, then today&apos;s picks
          </span>
        </div>

        <div role="region" aria-label="Prediction pulse ticker" ref={viewportRef} className="prediction-ticker-viewport min-w-0 max-w-full touch-pan-x overscroll-x-contain overflow-x-auto" tabIndex={0}>
          <div
            data-testid="won-ticker-track"
            className={`trending-ticker-track trending-ticker-scrolling flex w-max ${paused ? 'trending-ticker-paused' : ''}`}
            style={{ '--ticker-duration': `${Math.max(24, repeats.length * totalCards * 6)}s` } as React.CSSProperties}
          >
            <div className="flex shrink-0" data-testid="won-ticker-loop">
              {repeats.map((index) => (
                <div
                  key={index}
                  ref={index === 0 ? groupRef : undefined}
                  data-testid={index === 0 ? 'won-ticker-group' : 'won-ticker-extra'}
                  className={`flex shrink-0 gap-2.5 pr-2.5 ${index > 0 ? 'trending-ticker-duplicate' : ''}`}
                  aria-hidden={index > 0 ? true : undefined}
                >
                  {wins.map((win) => <WonCard key={win.id} win={win} duplicate={index > 0} onHoverChange={setPaused} />)}
                  {todays.map((pick) => <TodayCard key={pick.id} pick={pick} duplicate={index > 0} onHoverChange={setPaused} />)}
                </div>
              ))}
            </div>
            {/* The duplicate pass is always rendered so the -50% translate is
                seamless from the first paint — no static first frame. */}
            <div className="trending-ticker-duplicate flex shrink-0" aria-hidden="true" data-testid="won-ticker-copy">
              {repeats.map((index) => (
                <div key={index} className="flex shrink-0 gap-2.5 pr-2.5">
                  {wins.map((win) => <WonCard key={win.id} win={win} duplicate onHoverChange={setPaused} />)}
                  {todays.map((pick) => <TodayCard key={pick.id} pick={pick} duplicate onHoverChange={setPaused} />)}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default WonPredictionsTicker;
