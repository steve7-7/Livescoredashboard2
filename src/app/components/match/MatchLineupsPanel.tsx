// Match Centre lineups tab: formations, starting XIs and substitutes.
//
// Reads published ESPN starters from the shared summary; provider matches
// use the edge lineup endpoint. Only loads/refreshes while the tab is open.
//
// Soccer matches render a pitch-style formation view (shirt icons positioned
// by formation string, modelled after the Betika Livescore lineup screen):
// jerseys display each player's number, the XI is arranged from goalkeeper
// (bottom) up through forwards, and substitutes live in a bench table below.
// Other sports (basketball, NFL, …) keep the compact two-column list.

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
// Pitch / formation view (soccer only)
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

interface PitchPlayer extends LineupPlayer {
  /** Display row index, 0 = back (defenders, closest to own goal). */
  row: number;
  /** Display column index within the row (0 = left-most). */
  col: number;
}

/**
 * Assign the XI to pitch rows/cols based on the formation. Goalkeeper is row
 * -1 (always first player when position/order implies it, otherwise the first
 * starter is taken as GK). The remaining 10 are split across the outfield
 * rows parsed from `formation`, spread evenly across the width.
 *
 * When a provider lists players in a different order (some sources go
 * goalkeeper-last) we try to detect the GK by jersey number 1 or position
 * "G"/"GK".
 */
export function layoutXI(starters: LineupPlayer[], formation: string | undefined): PitchPlayer[] {
  const rows = parseFormation(formation);
  const list = starters.slice(0, 11);
  if (list.length < 11 || rows.length === 0) {
    // Malformed or missing formation — fall back to a flat 4-4-2 style layout
    // so the pitch still looks sensible.
    const fallback = [4, 4, 2];
    return assignToRows(list, fallback);
  }
  return assignToRows(list, rows);
}

function assignToRows(list: LineupPlayer[], rows: number[]): PitchPlayer[] {
  // Try to find the GK: known position codes, shirt #1, or simply index 0.
  const gkPos = /\bg(k|kp)?\b|goalkeeper|keeper/i;
  let gkIdx = list.findIndex((p) => p.position && gkPos.test(p.position));
  if (gkIdx === -1) gkIdx = list.findIndex((p) => p.number === 1);
  if (gkIdx === -1) gkIdx = 0;

  const gk = list[gkIdx];
  const outfield = list.filter((_, i) => i !== gkIdx);

  const placed: PitchPlayer[] = [];
  placed.push({ ...gk, row: -1, col: 0 });

  let cursor = 0;
  const totalOutfield = Math.min(outfield.length, 10);
  for (let r = 0; r < rows.length; r += 1) {
    const count = rows[r];
    for (let c = 0; c < count; c += 1) {
      const p = outfield[cursor];
      cursor += 1;
      if (!p) break;
      placed.push({ ...p, row: r, col: c });
    }
  }
  // Any leftover outfield players (shouldn't happen if sums to 10) get appended
  // to the front-most row so nothing is silently dropped.
  for (let i = totalOutfield; i < outfield.length; i += 1) {
    const p = outfield[i];
    const col = placed.filter((x) => x.row === rows.length - 1).length;
    placed.push({ ...p, row: rows.length - 1, col });
  }
  void totalOutfield;
  return placed;
}

/**
 * A single player rendered as a numbered jersey above their name on the pitch.
 * When `isGk` is true we render the GK in a contrasting dark kit (matching the
 * Betika reference, where keepers wear a different colour than the outfield
 * shirts).
 */
function Jersey({
  player,
  primary,
  accent,
  isGk = false,
  size = 'md',
}: {
  player: LineupPlayer;
  primary: string;
  accent: string;
  isGk?: boolean;
  size?: 'sm' | 'md';
}) {
  const outfieldFill = primary || '#facc15';
  const outfieldNumber = accent || '#111827';
  // GK kit: default to black with the team's primary as a sleeve/collar accent.
  // On very dark team colours, invert to a light grey so the GK still stands
  // out against the dark pitch.
  const gkFill = isDark(primary) ? '#9ca3af' : '#111827';
  const gkNumber = isDark(primary) ? '#111827' : '#f9fafb';
  const shirtFill = isGk ? gkFill : outfieldFill;
  const numberColor = isGk ? gkNumber : outfieldNumber;
  const collarColor = isGk ? primary : accent;
  const dim = size === 'sm' ? 'h-9 w-8' : 'h-12 w-11';
  return (
    <div className="flex flex-col items-center gap-0.5 text-center">
      <svg
        viewBox="0 0 48 54"
        className={`${dim} drop-shadow-[0_2px_3px_rgba(0,0,0,0.6)]`}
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
          fontSize={size === 'sm' ? '14' : '16'}
          fontWeight="800"
          fill={numberColor}
        >
          {player.number ?? ''}
        </text>
      </svg>
      <span className="max-w-[76px] text-[11px] font-semibold leading-tight text-white/95">
        {(player.name || 'Unknown').split(' ').slice(-1)[0]}
      </span>
    </div>
  );
}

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

interface PositionedPlayer {
  player: PitchPlayer;
  /** Horizontal position in percent, 0 = left edge, 100 = right edge. */
  xPct: number;
  /** Vertical position in percent, 0 = top (away goal), 100 = bottom (home goal). */
  yPct: number;
  isGk: boolean;
}

/**
 * Map a team's laid-out XI into absolute (x%, y%) coordinates on the shared
 * pitch. `side` chooses which half the team occupies: "home" attacks from
 * bottom -> top on the LEFT half, "away" attacks from top -> bottom on the
 * RIGHT half so they face each other.
 */
function positionedPlayers(
  side: TeamLineup,
  which: 'home' | 'away',
): PositionedPlayer[] {
  const placed = layoutXI(side.starters, side.formation);
  const rows = parseFormation(side.formation);
  const outfieldRows = rows.length > 0 ? rows.length : 3;
  const gk = placed.find((p) => p.row === -1);

  // Vertical bands: the pitch is divided into (outfieldRows + 2) horizontal
  // strips (GK row + one per outfield row). We want attackers for home at the
  // TOP of the pitch (near away goal), defenders lower down, GK at the BOTTOM.
  // The pitch vertical area we actually use is 6%..94% so no player sits right
  // on the edge; GK gets its own strip, and outfield rows are distributed in
  // the middle.
  const totalBands = outfieldRows + 1; // + GK
  // Band indices: 0 = top (attackers for home, GK for away), totalBands-1 = bottom
  // Vertical space for outfield rows lives between y=15 and y=85; GK sits
  // near their own goal (bottom for home, top for away).
  const gkY = which === 'home' ? 90 : 10;

  // For outfield: defenders (row=0) closest to own goal, forwards (row=last)
  // closest to opponent goal. When which=home, defenders are low (y large),
  // forwards high (y small). When which=away, reversed.
  const outfieldTop = 22;
  const outfieldBottom = 78;
  const outfieldHeight = outfieldBottom - outfieldTop;

  const out: PositionedPlayer[] = [];

  if (gk) {
    // GK is centered on their goal line within their team's half.
    const gkX = which === 'home' ? 6 : 94;
    out.push({ player: gk, xPct: gkX, yPct: gkY, isGk: true });
  }

  for (let r = 0; r < outfieldRows; r += 1) {
    const rowPlayers = placed.filter((p) => p.row === r);
    const count = rowPlayers.length;
    // For home team: row 0 (defenders) should be near bottom -> higher y; last row (forwards) near top -> lower y.
    // For away team: we mirror both vertically and horizontally so they face home.
    const homeProgress = (r + 1) / (outfieldRows + 1); // 0 = first def-row, 1 = last fwd-row
    const y = which === 'home'
      ? outfieldBottom - homeProgress * outfieldHeight
      : outfieldTop + homeProgress * outfieldHeight;

    // Horizontal: distribute across the team's half. Home players live in
    // x = 10..48 (left half), away in x = 52..90 (right half). Endpoints
    // inside the centre circle stay clear.
    const halfLeft = which === 'home' ? 12 : 52;
    const halfRight = which === 'home' ? 48 : 88;
    const width = halfRight - halfLeft;
    rowPlayers.forEach((p, i) => {
      const col = count === 1 ? 0.5 : i / (count - 1);
      const x = halfLeft + col * width;
      out.push({ player: p, xPct: x, yPct: y, isGk: false });
    });
  }

  return out;
}

function SharedPitch({
  home,
  away,
  homePrimary,
  homeAccent,
  awayPrimary,
  awayAccent,
}: {
  home: TeamLineup;
  away: TeamLineup;
  homePrimary: string;
  homeAccent: string;
  awayPrimary: string;
  awayAccent: string;
}) {
  const homePlayers = useMemo(() => positionedPlayers(home, 'home'), [home]);
  const awayPlayers = useMemo(() => positionedPlayers(away, 'away'), [away]);

  return (
    <div
      className="relative overflow-hidden rounded-lg border border-white/10"
      style={{
        aspectRatio: '3 / 4',
        maxHeight: '640px',
        background: 'linear-gradient(180deg, #1e2533 0%, #1a2030 100%)',
      }}
      aria-label={`${home.teamName} (${home.formation ?? '—'}) vs ${away.teamName} (${away.formation ?? '—'})`}
    >
      {/* Pitch outline & markings (white lines on dark pitch, per Betika) */}
      <svg viewBox="0 0 100 133" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
        {/* Outer boundary */}
        <rect x="3" y="3" width="94" height="127" rx="2" ry="2" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.6" />
        {/* Halfway line */}
        <line x1="3" y1="66.5" x2="97" y2="66.5" stroke="rgba(255,255,255,0.35)" strokeWidth="0.6" />
        {/* Centre circle + spot */}
        <circle cx="50" cy="66.5" r="9" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.6" />
        <circle cx="50" cy="66.5" r="0.8" fill="rgba(255,255,255,0.5)" />
        {/* Home penalty area (bottom) */}
        <rect x="22" y="106" width="56" height="24" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.6" />
        <rect x="36" y="118" width="28" height="12" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.6" />
        <circle cx="50" cy="119" r="0.8" fill="rgba(255,255,255,0.5)" />
        {/* Away penalty area (top) */}
        <rect x="22" y="3" width="56" height="24" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.6" />
        <rect x="36" y="3" width="28" height="12" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.6" />
        <circle cx="50" cy="14" r="0.8" fill="rgba(255,255,255,0.5)" />
        {/* Corner arcs */}
        {[
          [3, 3, 0], [97, 3, 90], [97, 130, 180], [3, 130, 270],
        ].map(([cx, cy, rot]) => (
          <path key={`c-${cx}-${cy}`} d={`M ${cx} ${cy} m -1.5 0 a 1.5 1.5 0 0 1 1.5 -1.5`}
            transform={`rotate(${rot} ${cx} ${cy})`}
            fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.5" />
        ))}
      </svg>

      {/* Positioned players */}
      {homePlayers.map((pp, i) => (
        <div
          key={`h-${pp.player.name || 'p'}-${i}`}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${pp.xPct}%`, top: `${pp.yPct}%` }}
        >
          <Jersey player={pp.player} primary={homePrimary} accent={homeAccent} isGk={pp.isGk} />
        </div>
      ))}
      {awayPlayers.map((pp, i) => (
        <div
          key={`a-${pp.player.name || 'p'}-${i}`}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${pp.xPct}%`, top: `${pp.yPct}%` }}
        >
          <Jersey player={pp.player} primary={awayPrimary} accent={awayAccent} isGk={pp.isGk} />
        </div>
      ))}
    </div>
  );
}

function BenchTable({
  teamName,
  subs,
  primary,
  accent,
}: {
  teamName: string;
  subs: LineupPlayer[];
  primary: string;
  accent: string;
}) {
  if (subs.length === 0) return null;
  return (
    <div className="overflow-hidden rounded-lg border border-white/10 bg-black/20">
      <h4 className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-white/70">
        {teamName} · Bench
      </h4>
      <div className="border-t border-white/10">
        <div className="grid grid-cols-[3rem_3rem_1fr] gap-x-2 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/50">
          <span>POS</span>
          <span>#</span>
          <span>Player</span>
        </div>
        {subs.map((p, i) => (
          <div
            key={`${p.name || 'sub'}-${i}`}
            className="grid grid-cols-[3rem_3rem_1fr] items-center gap-x-2 border-t border-white/5 px-3 py-1.5 text-sm text-white/95"
          >
            <span className="font-mono text-[12px] font-bold uppercase text-white/70">
              {p.position ?? '—'}
            </span>
            <span className="font-mono text-[12px] text-white/60">{p.number ?? '—'}</span>
            <span className="truncate">{p.name || 'Unknown'}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ManagerRow({ teamName }: { teamName: string }) {
  // ESPN / provider data does not currently expose a manager name. We surface
  // the row regardless so the layout matches the Betika reference, while
  // being honest that the manager name is not available from the feed.
  return (
    <div className="flex items-center justify-between border-y border-white/10 px-1 py-2">
      <span className="text-xs uppercase tracking-wider text-white/50">{teamName} · Manager</span>
      <span className="text-xs italic text-white/40">Not reported</span>
    </div>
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
  const homeAccent = contrastText(homeColor);
  const awayAccent = contrastText(awayColor);
  return (
    <div className="rounded-xl bg-slate-900/95 p-3 sm:p-5">
      {/* Team header strip, like the Betika header above the pitch */}
      <div className="mb-3 flex items-center justify-between gap-3 text-white">
        <div className="flex min-w-0 items-center gap-2">
          <MiniShirt color={homePrimary} accent={homeAccent} />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold sm:text-base">{lineups.home.teamName}</p>
            <p className="font-mono text-xs text-white/70">{lineups.home.formation ?? '—'}</p>
          </div>
        </div>
        <div className="flex min-w-0 items-center gap-2 text-right">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold sm:text-base">{lineups.away.teamName}</p>
            <p className="font-mono text-xs text-white/70">{lineups.away.formation ?? '—'}</p>
          </div>
          <MiniShirt color={awayPrimary} accent={awayAccent} stripes />
        </div>
      </div>

      <SharedPitch
        home={lineups.home}
        away={lineups.away}
        homePrimary={homePrimary}
        homeAccent={homeAccent}
        awayPrimary={awayPrimary}
        awayAccent={awayAccent}
      />

      {/* Manager + bench sections below the pitch, one block per team */}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <ManagerRow teamName={lineups.home.teamName} />
          <BenchTable
            teamName={lineups.home.teamName}
            subs={lineups.home.substitutes}
            primary={homePrimary}
            accent={homeAccent}
          />
        </div>
        <div>
          <ManagerRow teamName={lineups.away.teamName} />
          <BenchTable
            teamName={lineups.away.teamName}
            subs={lineups.away.substitutes}
            primary={awayPrimary}
            accent={awayAccent}
          />
        </div>
      </div>
    </div>
  );
}

function MiniShirt({ color, accent, stripes = false }: { color: string; accent: string; stripes?: boolean }) {
  return (
    <svg viewBox="0 0 48 54" className="h-10 w-9 shrink-0" aria-hidden="true">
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
          // Tactical pitch view modelled on the Betika Livescore lineup
          // screen: dark shared pitch, numbered jerseys placed by formation
          // (home attacking up on the left, away on the right), mini-shirts
          // + formation string in the header, a manager row, and POS/#/Player
          // bench tables beneath each side.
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

/**
 * Pick white vs. black text for the number printed on a jersey so it stays
 * legible on both light and dark team colours. Returns "#ffffff" when the
 * colour is missing.
 */
function contrastText(hex: string | undefined): string {
  if (!hex) return '#ffffff';
  const m = hex.replace('#', '');
  const full = m.length === 3
    ? m.split('').map((c) => c + c).join('')
    : m.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return '#ffffff';
  // Perceived luminance (ITU-R BT.601)
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.55 ? '#111827' : '#ffffff';
}
