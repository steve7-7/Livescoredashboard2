/**
 * The jackpot slate on the prediction pages.
 *
 * Jackpot is one of the biggest football search terms in Kenya, Nigeria,
 * Tanzania and Ghana, and neither `/predictions` nor `/sure-bets` said anything
 * about it. There is no official jackpot feed wired into ScoreHub, so this
 * section builds the *shape* of one — thirteen numbered legs, each with the
 * 1X2 prices a punter would have to call — from fixtures the site already
 * prices, and says so in the section note.
 *
 * Rules it keeps:
 *
 *   • every leg is a real fixture with a real published price (see
 *     `utils/jackpotSlate.ts` — nothing is invented);
 *   • the highlighted side is the shortest price on the fixture, i.e. the
 *     market's favourite, not a ScoreHub tip and not presented as one;
 *   • a board too thin to fill six legs renders nothing at all rather than a
 *     "jackpot" heading over four matches;
 *   • the feed is a supplement, like every other odds read on these pages — a
 *     failure hides the section and leaves the page alone.
 */
import { useEffect, useMemo, useState } from 'react';
import { Copy, Check, Layers } from 'lucide-react';
import { fetchOdds } from '@/app/services/matchOdds';
import type { EspnMatchOdds } from '@/app/services/espnOdds';
import { formatKickoffLabel } from '@/app/services/matchTime';
import {
  buildJackpotSlate,
  isPublishableSlip,
  JACKPOT_LEGS,
  outcomeMark,
  type JackpotLeg,
} from '@/app/utils/jackpotSlate';

/** Rows requested from the odds board; a 13-leg slip needs slack to choose from. */
export const JACKPOT_BOARD_LIMIT = 48;
/** Days scanned so the slip still fills after a quiet evening. */
export const JACKPOT_BOARD_DAYS = 3;

const price = (value: number) => value.toFixed(2);
const timeLabel = (iso: string) => formatKickoffLabel(iso) ?? '';

/** "1. Arsenal v Chelsea — 1 @ 1.90", the shape punters copy into a slip. */
export function slipText(legs: readonly JackpotLeg[]): string {
  return legs
    .map(
      (leg, index) =>
        `${index + 1}. ${leg.homeTeam} v ${leg.awayTeam} — ${outcomeMark(leg.favourite)} @ ${price(
          leg.favouritePrice,
        )}`,
    )
    .join('\n');
}

function PriceCell({ mark, value, best }: { mark: string; value: number; best: boolean }) {
  return (
    <span
      className={`inline-flex min-w-[3.25rem] items-center justify-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold tabular-nums ${
        best
          ? 'border-accent/40 bg-accent/15 text-accent'
          : 'border-border bg-surface text-text-secondary'
      }`}
    >
      <span className="opacity-70">{mark}</span>
      {price(value)}
    </span>
  );
}

export function JackpotBoard() {
  const [rows, setRows] = useState<EspnMatchOdds[]>([]);
  const [bookmaker, setBookmaker] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    void fetchOdds({
      sport: 'soccer',
      limit: JACKPOT_BOARD_LIMIT,
      perLeague: 3,
      days: JACKPOT_BOARD_DAYS,
      oddsType: 'prematch',
    })
      .then((res) => {
        if (!alive) return;
        setRows(res.success ? (res.matches as EspnMatchOdds[]) : []);
        setBookmaker(res.bookmaker || null);
      })
      // `fetchOdds` resolves a failure rather than throwing, but a supplement
      // must not be able to take the page down even if that changes.
      .catch(() => {
        if (alive) setRows([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const legs = useMemo(() => buildJackpotSlate(rows), [rows]);
  const publishable = isPublishableSlip(legs);

  const copySlip = () => {
    void navigator.clipboard
      ?.writeText(slipText(legs))
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => undefined);
  };

  // Nothing to publish: no section, no heading, no empty frame.
  if (!publishable) return null;

  return (
    <section
      id="jackpot-slate"
      aria-labelledby="jackpot-slate-heading"
      data-testid="jackpot-slate"
      className="scroll-mt-24 space-y-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="section-title text-xs text-accent">Jackpot slate</p>
          <h2
            id="jackpot-slate-heading"
            className="mt-1 flex items-center gap-2 font-display text-2xl font-semibold uppercase tracking-wide text-foreground"
          >
            <Layers className="h-5 w-5 text-accent" aria-hidden="true" />
            {legs.length}-leg jackpot slip
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-text-secondary">
            The next {legs.length} priced football fixtures, numbered in kickoff order with a
            1X2 price on every leg. Built by ScoreHub from published prices
            {bookmaker ? ` (${bookmaker})` : ''} — it is not any bookmaker&rsquo;s official
            jackpot list, and the highlighted side is the market favourite at these prices, not a
            guaranteed pick.
          </p>
        </div>
        <button
          type="button"
          onClick={copySlip}
          className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          {copied ? (
            <Check className="h-4 w-4 text-accent-success" aria-hidden="true" />
          ) : (
            <Copy className="h-4 w-4" aria-hidden="true" />
          )}
          {copied ? 'Slip copied' : 'Copy slip'}
        </button>
      </div>

      <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
        {legs.map((leg, index) => (
          <li
            key={leg.id}
            data-jackpot-leg={index + 1}
            className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 items-start gap-3">
              <span
                aria-hidden="true"
                className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-xs font-bold tabular-nums text-muted-foreground"
              >
                {index + 1}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">
                  {leg.homeTeam} <span className="text-muted-foreground">v</span> {leg.awayTeam}
                </p>
                <p className="mt-0.5 truncate text-xs text-text-secondary">
                  {leg.league} · {timeLabel(leg.kickoffAt)}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pl-9 sm:justify-end sm:pl-0">
              <PriceCell mark="1" value={leg.prices.home} best={leg.favourite === 'home'} />
              <PriceCell mark="X" value={leg.prices.draw} best={leg.favourite === 'draw'} />
              <PriceCell mark="2" value={leg.prices.away} best={leg.favourite === 'away'} />
            </div>
          </li>
        ))}
      </ol>

      <p className="text-xs text-text-secondary">
        Prices move, and a fixture can be pulled from a pool before kickoff. Check the current
        price on {bookmaker || 'the odds feed'} before staking anything, and only ever stake what
        you can afford to lose.
      </p>
    </section>
  );
}

export default JackpotBoard;
