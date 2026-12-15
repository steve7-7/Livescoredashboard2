// One pre-match fixture on the odds board, as a card.
//
// The board used to render a row: date, teams, three price boxes. A row is the
// right shape for scanning forty results, but the odds section is the part of
// the predictions page a reader actually studies — so it gets the same card
// language as the picks above it: crests, a countdown, the three prices, the
// point markets, and ESPN's own model read for the fixture.
//
// What is deliberately *not* here: a tipster, a "confidence" percentage this
// app did not compute, a live-odds animation, or a stake calculator. Those are
// the parts of a tip card that need a data model this board does not have, and
// inventing them would put fabricated numbers next to real prices.
//
// Every number on the card is one of three things: a price the feed published,
// a percentage derived from those prices, or ESPN's published model output —
// and each is labelled as such.

import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { BarChart3, ChevronRight, Radio } from 'lucide-react';
import { boardRefFor, fetchBoardOpinion } from '../../services/espnBoardQuotes';
import { formatKickoffTime, formatMatchDay } from '../../services/matchTime';
import { formatOdds } from '../../utils/formatOdds';
import { impliedPct, marketVig } from '../../utils/oddsValue';
import { KickoffCountdown } from './KickoffCountdown';
import { OddsCompareDialog } from './OddsCompareDialog';
import { crestImageUrl } from '@/app/services/teamCrest';
import {
  abbrOf,
  boardSport,
  formLetterLabel,
  formTally,
  isTwoWaySport,
  matchPath,
  pointMarketLabel,
  priceBoxes,
  shortestPrice,
  toMatchCentreSeed,
  type EspnMatchOdds,
} from './oddsBoard';

type OpinionState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; home: number | null; draw: number | null; away: number | null; favorite: string | null; source: string }
  | { status: 'unavailable' };

function TeamBlock({ name, logo }: { name: string; logo: string | null }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-1.5">
      {logo ? (
        <img
          decoding="async"
          src={crestImageUrl(logo ?? undefined, 36)}
          alt=""
          aria-hidden="true"
          loading="lazy"
          className="h-9 w-9 shrink-0 object-contain"
          onError={(event) => {
            event.currentTarget.style.display = 'none';
          }}
        />
      ) : (
        <span
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-surface-raised text-[10px] font-bold text-text-tertiary"
        >
          {abbrOf(name).slice(0, 3)}
        </span>
      )}
      <span className="line-clamp-2 w-full break-words px-0.5 text-center text-xs font-semibold leading-tight text-foreground">
        {name}
      </span>
    </div>
  );
}

/**
 * Recent results, straight from the scoreboard the prices came from.
 *
 * ESPN's `form` string runs **oldest → newest**, verified against the schedule
 * feed (Chelsea's `DLWWL` ends on the 0-2 defeat that is their latest result),
 * so the chips are drawn in that order and captioned as such. The tally beside
 * them is order-independent, which is what makes it worth printing: "2W 1D 2L"
 * survives a mislabelled end, a bare sequence does not.
 *
 * Nothing here is computed beyond counting letters. A club with no published
 * form renders no strip at all rather than five empty boxes.
 */
function FormStrip({
  home,
  away,
  homeRecord,
  awayRecord,
}: {
  home: string[];
  away: string[];
  homeRecord: string | null;
  awayRecord: string | null;
}) {
  if (!home.length && !away.length && !homeRecord && !awayRecord) return null;

  const chip = (letter: string, side: 'home' | 'away', index: number) => (
    <span
      key={`${side}-${index}-${letter}`}
      title={`${formLetterLabel(letter)}`}
      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded text-[9px] font-bold ${
        letter === 'W'
          ? 'bg-accent-success/20 text-accent-success'
          : letter === 'L'
            ? 'bg-premium/20 text-premium'
            : 'bg-surface-raised text-text-secondary'
      }`}
    >
      {letter}
    </span>
  );

  return (
    <div className="flex min-w-0 flex-col gap-1">
      {(
        [
          ['home', home, homeRecord],
          ['away', away, awayRecord],
        ] as const
      )
        .filter(([, form, record]) => form.length > 0 || !!record)
        .map(([side, form, record]) => (
          <div key={side} className="flex min-w-0 items-center gap-1.5">
            <span className="w-8 shrink-0 truncate text-[9px] font-semibold uppercase tracking-wide text-text-tertiary">
              {side === 'home' ? 'H' : 'A'}
            </span>
            <span
              className="flex items-center gap-0.5"
              aria-label={
                form.length
                  ? `${side === 'home' ? 'Home' : 'Away'} form, oldest to newest: ${form
                      .map(formLetterLabel)
                      .join(', ')}`
                  : undefined
              }
            >
              {form.map((letter, index) => chip(letter, side, index))}
            </span>
            <span className="shrink-0 text-[9px] tabular-nums text-text-tertiary">
              {formTally(form)}
              {/* Record prints verbatim: `4-1-3` is W-D-L in soccer, W-L-OTL in
                  hockey and W-L in basketball, so captioning the parts would
                  be wrong in at least two of those. */}
              {record ? (
                <span className="ml-1 text-text-tertiary" title="Season record">
                  {formTally(form) ? '· ' : ''}
                  {record}
                </span>
              ) : null}
            </span>
          </div>
        ))}
    </div>
  );
}

/**
 * ESPN's model read for the fixture, in the same 1 / X / 2 vocabulary as the
 * price boxes above it. The strip keeps its height while the read is in
 * flight so nothing on the card moves when it lands, and disappears entirely
 * when ESPN publishes nothing — a permanent empty slot is just noise.
 */
function ModelRead({ opinion }: { opinion: OpinionState }) {
  if (opinion.status === 'unavailable' || opinion.status === 'idle') return null;

  if (opinion.status === 'loading') {
    return (
      <div className="flex h-7 items-center gap-2" aria-hidden="true">
        <span className="h-2 w-2 animate-pulse rounded-full bg-surface-raised" />
        <span className="h-2 w-24 animate-pulse rounded-full bg-surface-raised" />
      </div>
    );
  }

  const segments = [
    { key: '1' as const, label: '1', value: opinion.home },
    { key: 'X' as const, label: 'X', value: opinion.draw },
    { key: '2' as const, label: '2', value: opinion.away },
  ].filter((segment): segment is { key: '1' | 'X' | '2'; label: string; value: number } => segment.value != null);

  if (!segments.length) return null;

  return (
    <div className="flex h-7 min-w-0 items-center gap-2">
      <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-text-tertiary">
        <Radio className="h-3 w-3" aria-hidden="true" />
        {opinion.source === 'predictor' ? 'ESPN model' : 'ESPN win prob.'}
      </span>
      <span className="flex min-w-0 items-center gap-1.5 tabular-nums">
        {segments.map((segment) => (
          <span
            key={segment.key}
            className={`rounded px-1 py-0.5 text-[10px] font-semibold ${
              opinion.favorite === segment.key
                ? 'bg-accent/15 text-accent'
                : 'text-text-secondary'
            }`}
          >
            {segment.label} {segment.value}%
          </span>
        ))}
      </span>
    </div>
  );
}

export function OddsCard({ row }: { row: EspnMatchOdds }) {
  const [opinion, setOpinion] = useState<OpinionState>({ status: 'idle' });
  const [comparing, setComparing] = useState(false);

  const ref = useMemo(() => boardRefFor(row), [row]);
  const sport = boardSport(row);
  const twoWay = isTwoWaySport(sport);
  const boxes = useMemo(() => priceBoxes(row), [row]);
  const best = useMemo(() => shortestPrice(boxes), [boxes]);
  const pointLabel = pointMarketLabel(row);
  const routeId = row.eventId || row.id;
  const seed = useMemo(() => toMatchCentreSeed(row), [row]);

  // Priced sides only: a draw price on a two-way sport is not part of the
  // market, so it must not tilt the margin read either.
  const vig = useMemo(
    () =>
      marketVig({
        home: row.homeOdds,
        draw: twoWay ? null : row.drawOdds,
        away: row.awayOdds,
      }),
    [row.homeOdds, row.awayOdds, row.drawOdds, twoWay],
  );

  useEffect(() => {
    setOpinion({ status: 'idle' });
    if (!ref) return;
    let alive = true;
    setOpinion({ status: 'loading' });
    void fetchBoardOpinion(ref).then((value) => {
      if (!alive) return;
      if (!value || (value.home == null && value.draw == null && value.away == null)) {
        setOpinion({ status: 'unavailable' });
        return;
      }
      setOpinion({
        status: 'ready',
        home: value.home,
        draw: value.draw,
        away: value.away,
        favorite:
          value.favorite === 'home' ? '1' : value.favorite === 'away' ? '2' : value.favorite === 'draw' ? 'X' : null,
        source: value.source,
      });
    });
    return () => {
      alive = false;
    };
  }, [ref]);

  return (
    <article
      data-odds-event={routeId}
      className="flex h-full min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card transition-colors hover:border-accent/40"
    >
      {/* The body is the Match Centre link, so a card is still one click to the
          fixture — the affordance the row used to provide. The footer's compare
          control sits outside it: a button inside a link is not a control. */}
      <Link
        to={matchPath(routeId)}
        state={{ selectedMatch: seed }}
        aria-label={`View match centre for ${row.homeTeam} versus ${row.awayTeam}`}
        className="flex min-w-0 flex-1 flex-col gap-3 p-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <div className="flex min-w-0 items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {row.league}
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums text-text-secondary">
              <span>
                {formatMatchDay(row.kickoffAt) ?? 'TBD'}
                {formatKickoffTime(row.kickoffAt) ? ` · ${formatKickoffTime(row.kickoffAt)}` : ''}
              </span>
              <KickoffCountdown iso={row.kickoffAt} />
            </p>
          </div>
          <ChevronRight
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 text-text-tertiary"
          />
        </div>

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2">
          <TeamBlock name={row.homeTeam} logo={row.homeLogo} />
          <span className="self-center pt-1 font-display text-[11px] font-semibold text-text-tertiary">
            VS
          </span>
          <TeamBlock name={row.awayTeam} logo={row.awayLogo} />
        </div>

        <FormStrip
          home={row.homeForm ?? []}
          away={row.awayForm ?? []}
          homeRecord={row.homeRecord}
          awayRecord={row.awayRecord}
        />

        <div
          className="grid gap-1.5"
          style={{ gridTemplateColumns: `repeat(${boxes.length}, minmax(0, 1fr))` }}
          aria-label={`Odds: ${boxes
            .map((box) => `${box.key} ${box.price != null ? formatOdds(box.price) : 'unavailable'}`)
            .join(', ')}`}
        >
          {boxes.map((box) => {
            const implied = impliedPct(box.price);
            const isBest = box.price != null && box.price === best;
            return (
              <span
                key={box.key}
                title={box.title}
                className={`flex flex-col items-center rounded-md border px-1.5 py-1 tabular-nums ${
                  isBest ? 'border-accent/50 bg-accent/10' : 'border-border bg-surface'
                }`}
              >
                <span className="text-[9px] font-semibold uppercase tracking-wide text-text-tertiary">
                  {box.key}
                </span>
                <span className="text-sm font-semibold text-foreground">{formatOdds(box.price)}</span>
                <span className="text-[9px] text-text-tertiary">
                  {implied != null ? `${implied}%` : '—'}
                </span>
              </span>
            );
          })}
        </div>

        {pointLabel && (
          <p className="text-[11px] tabular-nums text-text-tertiary">{pointLabel}</p>
        )}

        <div className="mt-auto">
          <ModelRead opinion={opinion} />
        </div>
      </Link>

      <div className="flex min-w-0 items-center justify-between gap-2 border-t border-border bg-surface/40 px-3 py-2">
        <span className="min-w-0 truncate text-[10px] uppercase tracking-wider text-text-tertiary">
          {row.providerName}
          {vig ? ` · ${vig.overround.toFixed(1)}% margin` : ''}
        </span>
        <button
          type="button"
          onClick={() => setComparing(true)}
          aria-label={`Compare prices for ${row.homeTeam} versus ${row.awayTeam}`}
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-accent transition-colors hover:bg-accent/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <BarChart3 className="h-3 w-3" aria-hidden="true" />
          Compare
        </button>
      </div>

      {comparing && <OddsCompareDialog row={row} onClose={() => setComparing(false)} />}
    </article>
  );
}

export default OddsCard;
