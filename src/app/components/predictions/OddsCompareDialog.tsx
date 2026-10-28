// Odds comparison for one fixture.
//
// The card shows the price ESPN's board picked. This shows every book ESPN
// publishes for the same market, which is the only way to answer "is that a
// good price?" — and the answer is arithmetic, not opinion: the best available
// price per side, how far it sits above the worst, and the margin the book is
// charging.
//
// Two honest constraints are visible in the UI rather than buried:
//
//   • ESPN's public board is usually a **single book**. When it is, this says
//     so instead of rendering a one-row table and calling it a comparison.
//   • An exclusive `/api/espn` read may return only prices this app is allowed
//     to publish. Brands ESPN sources that this app does not name arrive as the
//     neutral "ESPN" label — the price is real, the brand is withheld.

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowDownRight, ArrowUpRight, Check, Loader2, X } from 'lucide-react';
import { boardRefFor, fetchBoardQuotes } from '../../services/espnBoardQuotes';
import { formatOdds } from '../../utils/formatOdds';
import { formatKickoffTime, formatMatchDay } from '../../services/matchTime';
import {
  bestPrice,
  comparableBooks,
  fairPrices,
  impliedPct,
  priceMove,
  priceSpread,
  type Prices,
  type Side,
} from '../../utils/oddsValue';
import { abbrOf, boardSport, isTwoWaySport, type EspnMatchOdds } from './oddsBoard';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready' }
  | { status: 'failed' };

const SIDE_LABEL: Record<Side, string> = { home: 'Home', draw: 'Draw', away: 'Away' };

function MoveBadge({ open, current }: { open: number | null; current: number | null }) {
  const move = priceMove(open, current);
  if (!move || move.direction === 'flat') return null;
  const up = move.direction === 'up';
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[10px] font-semibold tabular-nums ${
        up ? 'text-accent-success' : 'text-premium'
      }`}
      title={`Opened ${open?.toFixed(2)}`}
    >
      {up ? (
        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
      ) : (
        <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
      )}
      {move.delta > 0 ? '+' : ''}
      {move.delta.toFixed(2)}
    </span>
  );
}

export function OddsCompareDialog({ row, onClose }: { row: EspnMatchOdds; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const ref = useMemo(() => boardRefFor(row), [row]);
  const twoWay = isTwoWaySport(boardSport(row));

  // The read is started here rather than in the card so an untouched board
  // never spends a request per fixture on data nobody opened.
  const [quotes, setQuotes] = useState<Awaited<ReturnType<typeof fetchBoardQuotes>>>(null);
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    let alive = true;
    setState({ status: 'loading' });
    void fetchBoardQuotes(ref).then((value) => {
      if (!alive) return;
      setQuotes(value);
      setState({ status: value && value.length ? 'ready' : 'failed' });
    });
    return () => {
      alive = false;
    };
  }, [ref]);

  // Escape closes; the page behind stops scrolling while this is open. Same
  // contract as the app's other modal (`AuthModal`).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  const base: Prices = useMemo(
    () => ({ home: row.homeOdds, draw: twoWay ? null : row.drawOdds, away: row.awayOdds }),
    [row.homeOdds, row.drawOdds, row.awayOdds, twoWay],
  );

  const sides: Side[] = twoWay ? ['home', 'away'] : ['home', 'draw', 'away'];
  const bookList = quotes ?? [];
  const canCompare = comparableBooks(bookList);
  const bestPrices = sides
    .map((side) => ({ side, best: bestPrice(bookList, side), spread: priceSpread(bookList, side) }))
    .filter((entry) => entry.best != null);

  const fair = fairPrices(base);
  const baseLabel = (side: Side) => formatOdds(base[side]);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Odds comparison for ${row.homeTeam} versus ${row.awayTeam}`}
    >
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />

      <div className="relative flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-border bg-card shadow-2xl sm:rounded-2xl">
        <div className="flex items-start gap-3 border-b border-border bg-surface px-5 py-4">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {row.league} · {formatMatchDay(row.kickoffAt) ?? 'TBD'}
              {formatKickoffTime(row.kickoffAt) ? ` · ${formatKickoffTime(row.kickoffAt)}` : ''}
            </p>
            <h3 className="mt-0.5 truncate font-display text-lg font-semibold text-foreground">
              {row.homeTeam} <span className="text-text-tertiary">v</span> {row.awayTeam}
            </h3>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close odds comparison"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">
          {state.status === 'loading' && (
            <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden="true" />
              <p className="text-sm text-text-secondary">Reading prices across books…</p>
            </div>
          )}

          {state.status === 'failed' && (
            <div className="space-y-3">
              <div className="flex items-start gap-2 rounded-lg border border-border bg-surface p-3 text-sm text-text-secondary">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-text-tertiary" aria-hidden="true" />
                <p>
                  Only one set of prices is published for this fixture, so there is nothing to compare
                  against yet.
                </p>
              </div>
              <PriceRow label="This fixture" prices={base} sides={sides} />
            </div>
          )}

          {state.status === 'ready' && (
            <div className="space-y-5">
              {canCompare ? (
                <section aria-label="Best available prices" className="space-y-2">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Best available
                  </h4>
                  <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${sides.length}, minmax(0, 1fr))` }}>
                    {bestPrices.map(({ side, best, spread }) => (
                      <div
                        key={side}
                        className="rounded-lg border border-accent-success/40 bg-accent-success/10 px-2 py-2 text-center"
                      >
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-text-tertiary">
                          {SIDE_LABEL[side]}
                        </p>
                        <p className="text-base font-bold tabular-nums text-accent-success">
                          {formatOdds(best!.price)}
                        </p>
                        <p className="truncate text-[10px] text-text-secondary">{best!.provider}</p>
                        {spread != null && (
                          <p className="mt-0.5 text-[10px] tabular-nums text-text-tertiary">
                            +{spread.toFixed(2)} over worst
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              ) : (
                <p className="rounded-lg border border-border bg-surface p-3 text-sm text-text-secondary">
                  Only one book publishes prices for this fixture, so there is no comparison to make
                  — the prices below are the market.
                </p>
              )}

              <section aria-label="All books" className="space-y-2">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {bookList.length} {bookList.length === 1 ? 'book' : 'books'}
                </h4>
                <div className="overflow-hidden rounded-lg border border-border">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="bg-surface text-[10px] uppercase tracking-wider text-text-tertiary">
                        <th scope="col" className="px-3 py-2 text-left font-semibold">
                          Book
                        </th>
                        {sides.map((side) => (
                          <th key={side} scope="col" className="px-2 py-2 text-right font-semibold">
                            {side === 'home' ? abbrOf(row.homeTeam) : side === 'away' ? abbrOf(row.awayTeam) : 'Draw'}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {bookList.map((quote) => (
                        <tr key={`${quote.providerId ?? quote.provider}-${quote.provider}`} className="border-t border-border">
                          <th scope="row" className="px-3 py-2 text-left text-xs font-semibold text-foreground">
                            {quote.provider}
                            {quote.details && (
                              <span className="ml-1 font-normal text-text-tertiary">{quote.details}</span>
                            )}
                          </th>
                          {sides.map((side) => {
                            const price = quote[side];
                            const isBest = price != null && bestPrices.some((entry) => entry.side === side && entry.best?.price === price);
                            return (
                              <td key={side} className="px-2 py-2 text-right tabular-nums">
                                <span className="inline-flex flex-col items-end leading-tight">
                                  <span
                                    className={`inline-flex items-center gap-1 text-xs font-semibold ${
                                      isBest ? 'text-accent-success' : 'text-foreground'
                                    }`}
                                  >
                                    {isBest && <Check className="h-3 w-3" aria-hidden="true" />}
                                    {formatOdds(price)}
                                  </span>
                                  <MoveBadge
                                    open={side === 'home' ? quote.homeOpen : side === 'away' ? quote.awayOpen : null}
                                    current={price}
                                  />
                                </span>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section aria-label="Fair price" className="space-y-2">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Fair price, margin removed
                </h4>
                <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${sides.length}, minmax(0, 1fr))` }}>
                  {sides.map((side) => (
                    <div key={side} className="rounded-lg border border-border bg-surface px-2 py-2 text-center">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-text-tertiary">
                        {SIDE_LABEL[side]}
                      </p>
                      <p className="text-sm font-semibold tabular-nums text-foreground">
                        {formatOdds(fair[side])}
                      </p>
                      <p className="text-[10px] tabular-nums text-text-tertiary">
                        {impliedPct(fair[side]) != null ? `${impliedPct(fair[side])}%` : '—'}
                      </p>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] leading-relaxed text-text-tertiary">
                  Fair price is this fixture&apos;s own prices with the bookmaker&apos;s margin divided
                  out proportionally. It is arithmetic on the market, not a forecast.
                </p>
              </section>
            </div>
          )}
        </div>

        <div className="border-t border-border bg-surface px-5 py-3">
          <p className="text-[10px] leading-relaxed text-text-tertiary">
            Prices are informational and may shift before kick-off. Must be 18+. Please gamble
            responsibly.
          </p>
        </div>
      </div>
    </div>
  );
}

function PriceRow({ label, prices, sides }: { label: string; prices: Prices; sides: Side[] }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-surface text-[10px] uppercase tracking-wider text-text-tertiary">
            <th scope="col" className="px-3 py-2 text-left font-semibold">
              Market
            </th>
            {sides.map((side) => (
              <th key={side} scope="col" className="px-2 py-2 text-right font-semibold">
                {SIDE_LABEL[side]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-border">
            <th scope="row" className="px-3 py-2 text-left text-xs font-semibold text-foreground">
              {label}
            </th>
            {sides.map((side) => (
              <td key={side} className="px-2 py-2 text-right text-xs font-semibold tabular-nums text-foreground">
                {formatOdds(prices[side])}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export default OddsCompareDialog;
