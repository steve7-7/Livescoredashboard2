// Match Centre lineups tab: formations, starting XIs and substitutes.
//
// Reads published ESPN starters from the shared summary; provider matches
// use the edge lineup endpoint. Only loads/refreshes while the tab is open.
//
// Soccer matches render one "team sheet" card per side: a portrait half-pitch
// with the XI placed by formation (keeper on their own goal line, defenders
// just outside the box, forwards near the halfway line), plus a bench table.
// The card is sized by its container (not the viewport), so it stays readable
// both in the full Match Centre width and in the narrow match-preview rail.
// Other sports (basketball, NFL, …) keep the compact two-column list.
//
// Layout rules that keep the pitch usable at every width:
//   - the pitch keeps a fixed 2:3 aspect ratio and a max width, so pitch
//     markings are never stretched (the old `max-height` + `aspect-ratio`
//     combination distorted it on wide screens);
//   - each player occupies a label slot sized from the number of players in
//     their row, so shirts and surnames never overlap;
//   - rows are spaced from the number of published formation lines, and
//     five-line formations switch to a denser shirt/name treatment;
//   - the card is a container-query context, because the panel also renders
//     in the ~340px match-preview rail where viewport breakpoints lie.

import { useEffect, useMemo, useState } from 'react';
import { ClipboardList, Loader2, Shirt, RefreshCw } from 'lucide-react';
import type { EspnSummary } from '@/app/services/espnSummary';
import type { EspnSummaryLoadState } from '@/app/hooks/useEspnSummary';
import type { LiveMatch } from '@/app/data/sportsData';
import {
  fetchMatchLineups,
  type MatchLineups,
  type TeamLineup,
  type LineupPlayer,
} from '@/app/services/matchLineups';

type LineupState = 'loading' | 'ready' | 'unavailable';

// ---------------------------------------------------------------------------
// Formation helpers
// ---------------------------------------------------------------------------

const FORMATION_RE = /^\d{1,2}(?:-\d{1,2}){1,5}$/;

/**
 * Parse a formation string like "4-2-3-1" into per-row player counts, with the
 * goalkeeper implicitly added. Returns an empty array when the string is
 * missing or malformed (the view falls back to a flat XI).
 *
 * The returned order walks FROM DEFENCE TO ATTACK, which matches how formation
 * strings are written: e.g. 4-3-3 -> [4, 3, 3]. We render GK separately at
 * the back of the pitch.
 */
export function parseFormation(formation: string | undefined): number[] {
  if (!formation) return [];
  const cleaned = formation.replace(/\s/g, '');
  if (!FORMATION_RE.test(cleaned)) return [];
  const rows = cleaned.split('-').map((d) => parseInt(d, 10));
  if (rows.some((n) => !Number.isFinite(n) || n <= 0 || n > 7)) return [];
  // Defensive sanity: outfield rows should sum to 10 players.
  if (rows.reduce((a, b) => a + b, 0) !== 10) return [];
  return rows;
}

/**
 * Normalise a provider position label for the compact bench table. Full words
 * ("Goalkeeper", "Centre Back") become two-letter codes; provider codes
 * ("GK", "RB", "CDM") are kept as published. Without this, long labels
 * overflowed the fixed-width POS column.
 */
export function shortPosition(position: string | undefined): string {
  const raw = (position ?? '').trim();
  if (!raw) return '—';
  const compact = raw.replace(/[.\s-]/g, '').toLowerCase();
  if (/^(gk|g|goalkeeper|keeper)$/.test(compact)) return 'GK';
  if (/midfield|^(m|cm|dm|am|lm|rm|cdm|cam|cmf|mid)$/.test(compact)) return 'MF';
  if (/back|defen|^(d|c|def|cb|lb|rb|wb|lwb|rwb|sw)$/.test(compact)) return 'DF';
  if (/forward|striker|attack|wing|^(f|st|cf|ss|lw|rw|fw)$/.test(compact)) return 'FW';
  return raw.length <= 3 ? raw.toUpperCase() : raw.slice(0, 3).toUpperCase();
}

export interface PitchPlayer extends LineupPlayer {
  /** Display row index, 0 = back (defenders, closest to own goal). */
  row: number;
  /** Display column index within the row (0 = left-most). */
  col: number;
}

/**
 * Assign the XI to pitch rows based on the formation. Goalkeeper is row -1
 * (found by position, shirt #1, or the first listed player). The remaining 10
 * are split across the outfield rows parsed from `formation`, spread evenly
 * across the width.
 *
 * Publishers do not always list players in formation order, so outfielders
 * are stably grouped by position (defence → midfield → attack) before being
 * dropped into the formation rows. Players without a position keep their
 * published relative order.
 */
export function layoutXI(starters: LineupPlayer[], formation: string | undefined): PitchPlayer[] {
  const list = starters.slice(0, 11);
  if (list.length === 0) return [];
  const rows = parseFormation(formation);
  // Malformed, missing or partial XI — use a flat 4-4-2 shell so the pitch
  // still looks sensible while never inventing more players than were sent.
  return assignToRows(list, rows.length > 0 ? rows : [4, 4, 2]);
}

function roleRank(player: LineupPlayer): number | null {
  const pos = shortPosition(player.position);
  if (pos === 'GK') return 0;
  if (pos === 'DF') return 1;
  if (pos === 'MF') return 2;
  if (pos === 'FW') return 3;
  return null;
}

function assignToRows(list: LineupPlayer[], rows: number[]): PitchPlayer[] {
  const gkPos = /^(gk|goalkeeper|keeper)$|^g$/i;
  let gkIdx = list.findIndex((p) => p.position && gkPos.test(p.position.trim()));
  if (gkIdx === -1) gkIdx = list.findIndex((p) => p.number === 1);
  if (gkIdx === -1) gkIdx = 0;

  const gk = list[gkIdx];
  const outfield = list.filter((_, i) => i !== gkIdx);
  const ordered = [...outfield].sort((a, b) => {
    const ra = roleRank(a);
    const rb = roleRank(b);
    // Unknown positions compare equal, so the native stable sort keeps the
    // feed's published order for them.
    return ra === null || rb === null ? 0 : ra - rb;
  });

  const placed: PitchPlayer[] = [{ ...gk, row: -1, col: 0 }];
  let cursor = 0;
  rows.forEach((count, row) => {
    for (let col = 0; col < count && cursor < ordered.length; col += 1) {
      placed.push({ ...ordered[cursor], row, col });
      cursor += 1;
    }
  });
  // Anything the formation could not fit (partial or unusual XI) joins the
  // front-most row rather than disappearing.
  while (cursor < ordered.length) {
    const row = rows.length - 1;
    const col = placed.filter((p) => p.row === row).length;
    placed.push({ ...ordered[cursor], row, col });
    cursor += 1;
  }
  return placed;
}

// ---------------------------------------------------------------------------
// Half-pitch geometry (percentages of the pitch box)
// ---------------------------------------------------------------------------

export interface PositionedPlayer {
  player: PitchPlayer;
  /** Horizontal centre in percent, 0 = left touchline, 100 = right. */
  xPct: number;
  /** Vertical centre in percent, 0 = halfway line, 100 = own goal line. */
  yPct: number;
  /** Width available for the shirt + name label, in percent of pitch width. */
  slotPct: number;
  isGk: boolean;
}

const GK_Y = 87;
const DEFENCE_Y = 71;
const ATTACK_Y = 21;

/**
 * Place one team's XI on their own half-pitch: keeper on the goal line, the
 * defensive line just outside the penalty area and the forwards near the
 * halfway line. Row spacing adapts to the number of published formation
 * lines so 3-, 4- and 5-line shapes never collide vertically.
 *
 * Horizontal slot widths are derived from the players in the row, which is
 * what keeps long surnames from overlapping on narrow phones.
 */
export function positionOnHalfPitch(side: TeamLineup): PositionedPlayer[] {
  if (!side.starters || side.starters.length === 0) return [];
  const placed = layoutXI(side.starters, side.formation);
  const rows = Array.from(new Set(placed.filter((p) => p.row >= 0).map((p) => p.row)))
    .sort((a, b) => a - b);
  const outfieldRows = rows.length;

  // Five-line shapes (e.g. 3-2-2-2-1) need a taller band between the box and
  // the halfway line: the phone theme floors player labels at 12px, so five
  // tightly packed rows would push a surname into the shirt below. The keeper
  // moves back a little too, leaving a full gap above their shirt.
  const dense = outfieldRows >= 5;
  const defenceY = dense ? 70 : DEFENCE_Y;
  const attackY = dense ? 15 : ATTACK_Y;

  const out: PositionedPlayer[] = [];
  const gk = placed.find((p) => p.row === -1);
  if (gk) out.push({ player: gk, xPct: 50, yPct: dense ? 90 : GK_Y, slotPct: 30, isGk: true });
  rows.forEach((row, rank) => {
    const rowPlayers = placed.filter((p) => p.row === row);
    const count = rowPlayers.length;
    if (count === 0) return;
    const yPct = outfieldRows <= 1
      ? (defenceY + attackY) / 2
      : defenceY - (rank / (outfieldRows - 1)) * (defenceY - attackY);
    // Keep each label box inside the touchlines. The width is derived purely
    // from the share of the row (no fixed cap): a fixed cap looked fine until
    // a four-man row on a 320px phone, where the last surname ran into the
    // touchline. Clamping centres by half a slot keeps every name inside.
    const slotPct = Math.min(34, 96 / count);
    const inset = slotPct / 2 + 1;
    const left = Math.max(2, inset);
    const right = Math.min(98, 100 - inset);
    rowPlayers.forEach((player, index) => {
      const xPct = count === 1 ? 50 : left + (index / (count - 1)) * (right - left);
      out.push({ player, xPct, yPct, slotPct, isGk: false });
    });
  });

  return out;
}

// ---------------------------------------------------------------------------
// Pitch rendering
// ---------------------------------------------------------------------------

function isDark(hex: string | undefined): boolean {
  if (!hex) return false;
  const m = hex.replace('#', '');
  const full = m.length === 3
    ? m.split('').map((c) => c + c).join('')
    : m.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return false;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.55;
}

/**
 * Pick white vs. black text for the number printed on a jersey so it stays
 * legible on both light and dark team colours. Returns "unknown" when the
 * colour is missing.
 */
function contrastText(hex: string | undefined): string {
  if (!hex) return '#ffffff';
  return isDark(hex) ? '#ffffff' : '#111827';
}

/**
 * Screen-reader label for a shirt on the pitch. The visual jersey only shows
 * the number and surname, so the full name and role are restored here.
 */
function playerLabel(player: LineupPlayer, isGk: boolean): string {
  const bits = [
    player.number != null ? `Number ${player.number}` : null,
    player.name || 'Unknown player',
    player.position || (isGk ? 'Goalkeeper' : null),
  ].filter(Boolean);
  return bits.join(', ');
}

function surname(name: string | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : 'Unknown';
}

/**
 * A single player rendered as a numbered jersey with their surname below.
 * `dense` is used for five-line formations, where vertical room is tight.
 * Keepers wear a contrasting kit (dark, or light grey on dark team colours).
 */
function Jersey({
  player,
  primary,
  accent,
  isGk = false,
  dense = false,
}: {
  player: LineupPlayer;
  primary: string;
  accent: string;
  isGk?: boolean;
  dense?: boolean;
}) {
  const outfieldFill = primary || '#facc15';
  const outfieldNumber = accent || '#111827';
  const gkFill = isDark(primary) ? '#9ca3af' : '#111827';
  const gkNumber = isDark(primary) ? '#111827' : '#f9fafb';
  const shirtFill = isGk ? gkFill : outfieldFill;
  const numberColor = isGk ? gkNumber : outfieldNumber;
  const collarColor = isGk ? primary : accent;
  // Shirt size follows the CARD's own width (container query), not the
  // viewport: the same panel renders in the full-width Match Centre and in the
  // ~340px match-preview rail, where `sm:` styles would be active but there is
  // no room for desktop-sized shirts.
  const shirtSize = dense
    ? 'h-7 w-6 @min-[380px]:h-8 @min-[380px]:w-7'
    : 'h-9 w-8 @min-[300px]:h-10 @min-[300px]:w-9 @min-[450px]:h-11 @min-[450px]:w-10';
  return (
    <div className="flex w-full flex-col items-center gap-0.5 text-center">
      <svg
        viewBox="0 0 48 54"
        className={`${shirtSize} shrink-0 drop-shadow-[0_2px_3px_rgba(0,0,0,0.6)]`}
        aria-hidden="true"
      >
        <path
          d="M12 6 L4 14 L9 20 L9 50 C9 52 11 53 39 53 C41 53 39 52 39 50 L39 20 L44 14 L36 6 L29 10 C27 12 21 12 19 10 Z"
          fill={shirtFill}
          stroke="rgba(0,0,0,0.55)"
          strokeWidth="1"
        />
        {/* Collar/sleeve trim in team colour */}
        <path
          d="M19 10 C21 12 27 12 29 10 L28 13 C26 14 22 14 20 13 Z"
          fill={collarColor}
        />
        <text
          x="24"
          y="35"
          textAnchor="middle"
          fontFamily="ui-sans-serif, system-ui, sans-serif"
          fontSize={dense ? '15' : '16'}
          fontWeight="800"
          fill={numberColor}
        >
          {player.number ?? ''}
        </text>
      </svg>
      {/* One line only: the theme floors phone text at 12px, so a two-line
          surname would grow into the row below on a 320px phone (five-line
          formations are the tightest). Narrow cards ellipsize inside the row
          slot; on wide cards the label may spill slightly past its slot, which
          still clears the neighbouring shirt. The full name stays in the
          tooltip and the player label's accessible name. */}
      <span
        title={player.name || 'Unknown'}
        className="w-full truncate text-[10px] font-semibold leading-tight text-white/95 @min-[450px]:overflow-visible @min-[450px]:text-[11px]"
      >
        {surname(player.name)}
      </span>
    </div>
  );
}

function MiniShirt({ color, accent, stripes = false }: { color: string; accent: string; stripes?: boolean }) {
  return (
    <svg viewBox="0 0 48 54" className="h-9 w-8 shrink-0" aria-hidden="true">
      <path
        d="M12 6 L4 14 L9 20 L9 50 C9 52 11 53 39 53 C41 53 39 52 39 50 L39 20 L44 14 L36 6 L29 10 C27 12 21 12 19 10 Z"
        fill={color}
        stroke="rgba(0,0,0,0.35)"
        strokeWidth="1"
      />
      {stripes && (
        <>
          <rect x="20" y="14" width="2" height="38" fill={accent} opacity="0.85" />
          <rect x="26" y="14" width="2" height="38" fill={accent} opacity="0.85" />
        </>
      )}
    </svg>
  );
}

/**
 * Half-pitch for one team. The container keeps a fixed 2:3 portrait ratio
 * (same ratio as the 100x150 viewBox) so the drawn markings are never
 * stretched, and it is capped so a wide match-centre column does not produce
 * a giant pitch with tiny shirts in the corners.
 */
function HalfPitch({ side, primary, accent }: { side: TeamLineup; primary: string; accent: string }) {
  const players = useMemo(() => positionOnHalfPitch(side), [side]);
  const dense = useMemo(
    () => new Set(players.filter((p) => !p.isGk).map((p) => p.yPct)).size >= 5,
    [players],
  );
  const formation = side.formation?.trim();
  return (
    <div
      role="group"
      aria-label={`${side.teamName}${formation ? ` ${formation}` : ''} starting lineup on the pitch`}
      className="relative mx-auto w-full max-w-[380px] overflow-hidden rounded-md border border-white/10"
      style={{
        aspectRatio: '2 / 3',
        background:
          'repeating-linear-gradient(90deg, rgba(255,255,255,0.028) 0 12.5%, rgba(255,255,255,0) 12.5% 25%), linear-gradient(180deg, #1b2531 0%, #131c26 100%)',
      }}
    >
      <svg
        viewBox="0 0 100 150"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        {/* Touchlines + goal line + halfway line */}
        <rect x="4" y="4" width="92" height="142" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="0.6" />
        {/* Centre circle (lower half only — the top edge is the halfway line) */}
        <path d="M 37.6 4 A 12.4 24.8 0 0 0 62.4 4" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="0.6" />
        <circle cx="50" cy="4" r="0.9" fill="rgba(255,255,255,0.45)" />
        {/* Penalty area, six-yard box, spot and arc */}
        <rect x="20.4" y="101.4" width="59.2" height="44.6" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="0.6" />
        <rect x="36.5" y="131.1" width="27" height="14.9" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="0.6" />
        <circle cx="50" cy="116.2" r="0.9" fill="rgba(255,255,255,0.45)" />
        <path d="M 40.1 101.4 A 12.4 24.8 0 0 1 59.9 101.4" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="0.6" />
        {/* Goal */}
        <rect x="44" y="146" width="12" height="3.5" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.32)" strokeWidth="0.6" />
        {/* Corner arcs */}
        <path d="M 4 143.3 Q 4 146 5.5 146" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="0.6" />
        <path d="M 96 143.3 Q 96 146 94.5 146" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="0.6" />
      </svg>

      {players.map((pp, index) => (
        <div
          key={`${pp.player.name || 'player'}-${index}`}
          role="img"
          aria-label={playerLabel(pp.player, pp.isGk)}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${pp.xPct}%`, top: `${pp.yPct}%`, width: `${pp.slotPct}%` }}
        >
          <Jersey
            player={pp.player}
            primary={primary}
            accent={accent}
            isGk={pp.isGk}
            dense={dense}
          />
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Team sheet card (soccer)
// ---------------------------------------------------------------------------

function BenchTable({ subs }: { subs: LineupPlayer[] }) {
  return (
    <div className="border-t border-border">
      <h4 className="px-3 pb-1 pt-2.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
        Bench
      </h4>
      <div className="overflow-x-auto pb-1">
        <table className="w-full text-left">
          <thead>
            <tr className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              <th scope="col" className="w-11 px-3 py-1 font-semibold">POS</th>
              <th scope="col" className="w-8 py-1 font-semibold">#</th>
              <th scope="col" className="py-1 pr-3 font-semibold">Player</th>
            </tr>
          </thead>
          <tbody>
            {subs.map((p, index) => (
              <tr key={`${p.name || 'sub'}-${index}`} className="border-t border-border/60 text-sm">
                <td className="whitespace-nowrap px-3 py-1.5 font-mono text-[11px] font-bold text-muted-foreground">
                  {shortPosition(p.position)}
                </td>
                <td className="whitespace-nowrap py-1.5 font-mono text-[11px] text-muted-foreground">
                  {p.number ?? '—'}
                </td>
                <td className="min-w-0 break-words py-1.5 pr-3 text-foreground">
                  {p.name || 'Unknown'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TeamLineupCard({
  side,
  role,
  primary,
  accent,
}: {
  side: TeamLineup;
  role: 'Home' | 'Away';
  primary: string;
  accent: string;
}) {
  const formation = side.formation?.trim();
  return (
    <article
      aria-label={`${side.teamName} lineup`}
      className="@container min-w-0 overflow-hidden rounded-lg border border-border bg-background/30"
    >
      <header className="flex items-start gap-2 border-b border-border px-3 py-2.5">
        <MiniShirt color={primary} accent={accent} />
        <div className="min-w-0 flex-1">
          <h4 className="break-words text-sm font-bold leading-tight text-foreground">
            {side.teamName}
          </h4>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            <span className="whitespace-nowrap">{role}</span>
            <span aria-hidden="true"> · </span>
            <span className="whitespace-nowrap">Starting XI</span>
          </p>
        </div>
        <span
          title={formation ? `Formation ${formation}` : 'Formation not reported'}
          className="shrink-0 rounded-md bg-white/5 px-2 py-1 font-mono text-xs font-bold text-accent"
        >
          {formation || '—'}
        </span>
      </header>

      {side.starters.length > 0 ? (
        <div className="p-2 sm:p-3">
          <HalfPitch side={side} primary={primary} accent={accent} />
        </div>
      ) : (
        <p className="px-3 py-4 text-sm text-muted-foreground">Starting XI not reported.</p>
      )}

      {side.substitutes.length > 0 && <BenchTable subs={side.substitutes} />}
    </article>
  );
}

function SoccerLineupsView({
  lineups,
  homeColor,
  awayColor,
}: {
  lineups: MatchLineups;
  homeColor?: string;
  awayColor?: string;
}) {
  const homePrimary = homeColor || '#facc15';
  const awayPrimary = awayColor || '#ef4444';
  const homeAccent = contrastText(homePrimary);
  const awayAccent = contrastText(awayPrimary);
  return (
    <div className="@container min-w-0">
      {/* Container query (not a viewport breakpoint): the same panel is used in
          the full-width Match Centre and the narrow match-preview rail. */}
      <div className="grid grid-cols-1 gap-3 @min-[640px]:grid-cols-2 @min-[640px]:items-start">
        <TeamLineupCard
          side={lineups.home}
          role="Home"
          primary={homePrimary}
          accent={homeAccent}
        />
        <TeamLineupCard
          side={lineups.away}
          role="Away"
          primary={awayPrimary}
          accent={awayAccent}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Fallback list (non-soccer sports, e.g. basketball / NFL)
// ---------------------------------------------------------------------------

function SideColumn({ side, align, soccer }: { side: TeamLineup; align: 'left' | 'right'; soccer: boolean }) {
  const right = align === 'right';
  return (
    <div className={`min-w-0 ${right ? 'sm:text-right' : ''}`}>
      <p className="mb-1 break-words text-sm font-bold text-foreground">{side.teamName}</p>
      {side.formation && (
        <p className="mb-3 inline-block rounded-md bg-accent/10 px-2 py-0.5 font-mono text-xs font-bold text-accent">
          {side.formation}
        </p>
      )}
      <h4 className="mb-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
        {soccer ? 'Starting XI' : 'Starters'}
      </h4>
      {side.starters.length === 0 && <p className="text-xs text-white">Starters not reported.</p>}
      <ol className="space-y-1">
        {side.starters.map((p, i) => (
          <li
            key={`${p.name}-${i}`}
            className={`flex items-center gap-2 text-sm ${right ? 'sm:flex-row-reverse' : ''}`}
          >
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 font-mono text-[11px] font-bold text-foreground">
              {p.number ?? '—'}
            </span>
            <span className="min-w-0">
              <span className="block break-words font-medium text-foreground">{p.name}</span>
              {p.position && (
                <span className="block text-[11px] text-muted-foreground">{p.position}</span>
              )}
            </span>
          </li>
        ))}
      </ol>
      {side.substitutes.length > 0 && (
        <>
          <h4 className="mb-1 mt-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Substitutes
          </h4>
          <ol className="space-y-1">
            {side.substitutes.map((p, i) => (
              <li
                key={`${p.name}-${i}`}
                className={`flex items-center gap-2 text-sm text-text-secondary ${right ? 'sm:flex-row-reverse' : ''}`}
              >
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/5 font-mono text-[10px] font-semibold text-muted-foreground">
                  {p.number ?? '–'}
                </span>
                <span className="min-w-0 break-words">{p.name}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

interface Props {
  match: LiveMatch;
  disabled?: boolean;
  summary?: EspnSummary | null;
  summaryState?: EspnSummaryLoadState;
  onRefreshSummary?: () => Promise<void>;
}

export function MatchLineupsPanel({ match, disabled = false, summary, summaryState, onRefreshSummary }: Props) {
  const [state, setState] = useState<LineupState>('loading');
  const [providerLineups, setLineups] = useState<MatchLineups | null>(null);
  const [retry, setRetry] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const espn = match.espnEventId != null;
  const soccer = match.sport === 'soccer' || (match.sport === 'football' && !match.espnLeagueSlug?.startsWith('football/'));
  const liveStatus = summary?.statusState;
  const autoRefresh = liveStatus ? liveStatus !== 'post' : match.status !== 'final';
  const sharedLivePoll = (match.status === 'live' || match.status === 'halftime')
    && liveStatus === 'in' && summaryState === 'ready';

  useEffect(() => {
    if (disabled || espn || summary?.lineups) {
      setState('unavailable');
      setLineups(null);
      return;
    }
    let cancelled = false;
    let pending = false;
    const load = async (force = false) => {
      if (pending) return;
      pending = true;
      setState('loading');
      try {
        const data = await fetchMatchLineups(match.id, { homeName: match.homeTeam, awayName: match.awayTeam }, { force });
        if (!cancelled) { setLineups(data); setState(data ? 'ready' : 'unavailable'); }
      } catch {
        if (!cancelled) { setLineups(null); setState('unavailable'); }
      } finally { pending = false; }
    };
    setLineups(null);
    void load(retry > 0);
    const timer = autoRefresh ? setInterval(() => {
      if (document.visibilityState !== 'hidden') void load();
    }, 60_000) : undefined;
    return () => { cancelled = true; clearInterval(timer); };
  }, [match.id, match.homeTeam, match.awayTeam, espn, disabled, retry, autoRefresh, Boolean(summary?.lineups)]);

  // The shared summary owns ESPN data. Never send ESPN IDs to the other provider.
  useEffect(() => {
    if (disabled || !espn || !autoRefresh || sharedLivePoll || !onRefreshSummary) return;
    let pending = false;
    const timer = setInterval(async () => {
      if (pending || document.visibilityState === 'hidden') return;
      pending = true;
      try { await onRefreshSummary(); } catch { /* next refresh can recover */ }
      finally { pending = false; }
    }, 60_000);
    return () => clearInterval(timer);
  }, [disabled, espn, autoRefresh, sharedLivePoll, onRefreshSummary]);

  const lineups = disabled ? null : summary?.lineups ?? (espn ? null : providerLineups);
  const loading = !disabled && (espn ? summaryState === 'loading' : state === 'loading');
  const canRefresh = !disabled && (!espn || Boolean(onRefreshSummary));
  const refresh = async () => {
    if (espn || summary?.lineups) {
      setRefreshing(true);
      try { await onRefreshSummary?.(); } catch { /* retain the honest unavailable state */ }
      finally { setRefreshing(false); }
    } else setRetry(value => value + 1);
  };

  return <section aria-label="Lineups" className="rounded-xl border border-border bg-card p-4 sm:p-5">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground"><ClipboardList className="h-4 w-4 text-accent" /> Lineups</h3>
      {canRefresh && <button type="button" onClick={() => void refresh()} disabled={loading || refreshing}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-sm text-white disabled:opacity-60">
        <RefreshCw className={`h-4 w-4 ${loading || refreshing ? 'animate-spin' : ''}`} /> Refresh lineups
      </button>}
    </div>
    {!lineups && loading ? <p role="status" className="text-sm text-white"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Loading lineups…</p>
      : !lineups ? <div className="text-center">
        <Shirt className="mx-auto h-8 w-8 text-white" />
        <p className="mt-2 text-sm font-semibold text-foreground">Lineups unavailable</p>
        <p className="mt-1 text-xs text-white">{disabled ? 'Live lineups are unavailable for demo fixtures.'
          : 'No published lineup could be loaded. Coverage varies by competition; refresh closer to kickoff or try again later.'}</p>
      </div> : <>
        {soccer ? (
          // One team-sheet card per side: half-pitch with the formation-spaced
          // XI and the published bench underneath.
          <SoccerLineupsView
            lineups={lineups}
            homeColor={match.homeColor}
            awayColor={match.awayColor}
          />
        ) : (
          <div className="grid gap-6 sm:grid-cols-2">
            <SideColumn side={lineups.home} align="left" soccer={soccer} />
            <SideColumn side={lineups.away} align="right" soccer={soccer} />
          </div>
        )}
        <p className="mt-4 text-xs text-white">Published lineups · {summary?.lineups ? 'ESPN' : 'Stats provider'} · — means shirt number not reported</p>
      </>}
  </section>;
}
