// Per-book prices for one fixture, wherever a fixture is shown.
//
// The board's own payload carries **one** price per side — whichever book ESPN
// ranked first. That is enough for a card to state a price, and not enough to
// answer "is that a good price?", which is the question a comparison table
// exists to answer. Every book ESPN publishes for the market lives on the core
// API, one read per fixture, behind `fetchBoardQuotes`.
//
// This is the surface the predictions page already used (`OddsCompareDialog`);
// it is extracted so a tip opened from `/sure-bets` reads the *same* source
// instead of listing invented bookmakers. Three rules follow from that:
//
//   • **No brand without a quote.** A row exists because ESPN published that
//     book's price, never because a bookmaker is well known in Kenya.
//   • **One book is a price, not a comparison** — said out loud rather than
//     drawn as a one-row table.
//   • **A failure is stated.** No per-book payload, no table: the panel says
//     what it could not read and shows the one price it does know.
//
// The fixture is resolved from `espnRef` when the source carried it (an ESPN
// board tip), otherwise from league + sides + kickoff. Fuzzy team matching can
// pick the wrong fixture, so an exact ref always wins.

import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, Loader2 } from 'lucide-react';
import { fetchBoardQuotes, type ProviderQuote } from '../../services/espnBoardQuotes';
import { resolveEventRef } from '../../services/espnSecondOpinion';
import { formatOdds } from '../../utils/formatOdds';
import { bestPrice, comparableBooks, priceSpread, type Side } from '../../utils/oddsValue';
import type { EspnFixtureRef } from '../../../types/goaledge';
import { abbrOf } from './oddsBoard';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; quotes: ProviderQuote[] }
  | { status: 'unavailable' };

const SIDES: Side[] = ['home', 'draw', 'away'];

export function BookmakerCompare({
  homeTeam,
  awayTeam,
  league,
  kickoffAt,
  reference,
  publishedOdds,
}: {
  homeTeam: string;
  awayTeam: string;
  league: string;
  /** ISO kickoff; the fixture cannot be resolved without one. */
  kickoffAt?: string | null;
  /** Exact ESPN ids, when the source that built this tip already knew them. */
  reference?: EspnFixtureRef | null;
  /** The price the tip itself cites, shown when no comparison can be read. */
  publishedOdds?: string;
}) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  // Depend on the contents, not the object identity: a caller that rebuilds
  // the ref every render must not restart the read.
  const refKey = reference
    ? `${reference.sport}/${reference.league}:${reference.eventId}:${reference.competitionId}`
    : '';

  useEffect(() => {
    let alive = true;
    setState({ status: 'loading' });

    void (async () => {
      const resolved =
        reference ??
        (kickoffAt ? await resolveEventRef({ homeTeam, awayTeam, league, date: kickoffAt }) : null);
      const quotes = await fetchBoardQuotes(resolved);
      if (!alive) return;
      setState(quotes && quotes.length ? { status: 'ready', quotes } : { status: 'unavailable' });
    })();

    return () => {
      alive = false;
    };
    // `reference` is represented by `refKey`; the rest are the resolver inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refKey, kickoffAt, homeTeam, awayTeam, league]);

  const best = useMemo(() => {
    if (state.status !== 'ready') return new Map<Side, number>();
    const map = new Map<Side, number>();
    for (const side of SIDES) {
      const price = bestPrice(state.quotes, side);
      if (price) map.set(side, price.price);
    }
    return map;
  }, [state]);

  const cited = Number.parseFloat(publishedOdds ?? '');

  if (state.status === 'loading') {
    return (
      <div className="mt-3 flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-3 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        Reading prices across books…
      </div>
    );
  }

  if (state.status === 'unavailable') {
    return (
      <div
        className="mt-3 flex items-start gap-2 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-700"
        data-testid="bookmaker-compare-unavailable"
      >
        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
        <div className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          <p>ESPN publishes no per-book prices for this fixture, so there is nothing to compare.</p>
          {Number.isFinite(cited) && cited > 1 && (
            <p className="mt-1">
              The price this tip cites:{' '}
              <span className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatOdds(cited)}
              </span>
            </p>
          )}
        </div>
      </div>
    );
  }

  const { quotes } = state;
  const canCompare = comparableBooks(quotes);
  const homeSpread = priceSpread(quotes, 'home');
  const awaySpread = priceSpread(quotes, 'away');

  return (
    <div className="mt-3 space-y-2" data-testid="bookmaker-compare">
      {!canCompare && (
        <p className="rounded-xl border border-slate-200 px-4 py-3 text-xs leading-relaxed text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Only one book publishes prices for this fixture, so there is no comparison to make — the
          price below is the market.
        </p>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
        <table className="w-full text-xs">
          <caption className="sr-only">
            Bookmaker prices for {homeTeam} versus {awayTeam}
          </caption>
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/50">
              <th scope="col" className="px-4 py-2.5 text-left font-semibold text-slate-400">
                Bookmaker
              </th>
              <th scope="col" className="px-3 py-2.5 text-right font-semibold text-slate-400">
                {abbrOf(homeTeam)}
              </th>
              <th scope="col" className="px-3 py-2.5 text-right font-semibold text-slate-400">
                Draw
              </th>
              <th scope="col" className="px-3 py-2.5 text-right font-semibold text-slate-400">
                {abbrOf(awayTeam)}
              </th>
            </tr>
          </thead>
          <tbody>
            {quotes.map((quote) => (
              <tr
                key={`${quote.providerId ?? quote.provider}-${quote.provider}`}
                className="border-b border-slate-50 last:border-0 dark:border-slate-800"
              >
                <th scope="row" className="px-4 py-2.5 text-left font-medium text-slate-700 dark:text-slate-200">
                  {quote.provider}
                </th>
                {SIDES.map((side) => {
                  const price = quote[side];
                  const isBest = price != null && best.get(side) === price;
                  return (
                    <td
                      key={side}
                      className={`px-3 py-2.5 text-right tabular-nums ${
                        price == null
                          ? 'text-slate-300 dark:text-slate-600'
                          : isBest
                            ? 'font-bold text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1">
                        {isBest && <Check className="h-3 w-3" aria-hidden="true" />}
                        {price == null ? '—' : formatOdds(price)}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-[10px] leading-relaxed text-slate-400">
        {quotes.length} {quotes.length === 1 ? 'book' : 'books'} read from ESPN&apos;s board
        {canCompare && homeSpread != null ? `, ${homeSpread.toFixed(2)} between the best home price and the worst` : ''}
        {canCompare && homeSpread == null && awaySpread != null
          ? `, ${awaySpread.toFixed(2)} between the best away price and the worst`
          : ''}
        . Prices may move before kick-off.
      </p>
    </div>
  );
}

export default BookmakerCompare;
