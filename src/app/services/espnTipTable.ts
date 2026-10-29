// ESPN league-table rows for a tip's competition, shaped for the detail panel.
//
// The ported panel shipped a hardcoded table: fixed positions for the two real
// teams plus three invented clubs ("Team Alpha", "Team Beta", "Team Gamma").
// This replaces all five rows with the league's actual standings, highlighting
// the two sides in the tip.
//
// The table is only fetched when the Stats tab is opened (callers gate on
// `enabled`), and ESPN's own table cache holds it for 10 minutes, so switching
// between tips in the same league costs nothing.

import { useEffect, useState } from 'react';
import { guessLeagueRef } from './espnLeagueMeta';
import { fetchLeagueTable } from './espnStandings';
import { normalizeTeamName } from './espnTeams';

/**
 * A club name reduced to the part that identifies it, for matching a
 * prediction provider's spelling against ESPN's.
 *
 * Exact equivalence only after the common club affixes are stripped —
 * deliberately NOT substring matching: `includes()` makes "Team 1" match
 * "Team 12", and a wrongly highlighted row reads as a wrong league position.
 */
export function clubKey(name: string): string {
  const norm = normalizeTeamName(name);
  if (!norm) return '';
  return norm
    .replace(/^(afc|fc|cf|sc|ac|as|ss|cd|ud|rc|sv|bk|club|the)/, '')
    .replace(/(fc|cf|sc|afc|united|utd|city|town)$/, '');
}

export interface PanelTableRow {
  pos: number;
  name: string;
  p: number;
  w: number;
  d: number;
  l: number;
  pts: number;
  highlight: boolean;
}

/** How many rows around the highlighted sides to show. */
const CONTEXT_ROWS = 6;

/**
 * Trim a full league table to the rows near the two teams in the tip.
 *
 * A 20-team table is mostly irrelevant to a single fixture; the panel shows the
 * highlighted sides plus enough context to read their position. Returns the
 * whole table when it is already short, and `[]` when neither side is in it —
 * which happens when the feed's league name resolves to the wrong competition,
 * and is better left blank than shown wrong.
 */
export function trimTableForTip(
  rows: { rank: number; team: string; played: number; won: number; drawn: number; lost: number; points: number }[],
  homeTeam: string,
  awayTeam: string,
): PanelTableRow[] {
  if (rows.length === 0) return [];
  const wantHome = clubKey(homeTeam);
  const wantAway = clubKey(awayTeam);
  const matches = (team: string, want: string) => {
    const key = clubKey(team);
    return key !== '' && want !== '' && key === want;
  };

  const indexOf = (want: string) => rows.findIndex((row) => matches(row.team, want));
  const homeIndex = indexOf(wantHome);
  const awayIndex = indexOf(wantAway);
  if (homeIndex < 0 && awayIndex < 0) return [];

  if (rows.length <= CONTEXT_ROWS) {
    return rows.map((row, i) => ({
      pos: row.rank,
      name: row.team,
      p: row.played,
      w: row.won,
      d: row.drawn,
      l: row.lost,
      pts: row.points,
      highlight: i === homeIndex || i === awayIndex,
    }));
  }

  const anchors = [homeIndex, awayIndex].filter((i) => i >= 0);
  const keep = new Set<number>();
  for (const anchor of anchors) {
    for (let i = anchor - 1; i <= anchor + 2; i += 1) {
      if (i >= 0 && i < rows.length) keep.add(i);
    }
  }

  return [...keep]
    .sort((a, b) => a - b)
    .map((i) => ({
      pos: rows[i].rank,
      name: rows[i].team,
      p: rows[i].played,
      w: rows[i].won,
      d: rows[i].drawn,
      l: rows[i].lost,
      pts: rows[i].points,
      highlight: i === homeIndex || i === awayIndex,
    }));
}

/**
 * League-table rows for a tip. `enabled` gates the request so the table is only
 * fetched once the Stats tab is actually opened.
 */
export function useTipLeagueTable(
  league: string,
  homeTeam: string,
  awayTeam: string,
  enabled: boolean,
): PanelTableRow[] {
  const [rows, setRows] = useState<PanelTableRow[]>([]);

  useEffect(() => {
    if (!enabled) return;
    const ref = guessLeagueRef(league);
    if (!ref) {
      setRows([]);
      return;
    }

    let active = true;
    void fetchLeagueTable(ref)
      .then((table) => {
        if (!active) return;
        setRows(table ? trimTableForTip(table.rows, homeTeam, awayTeam) : []);
      })
      .catch(() => {
        if (active) setRows([]);
      });

    return () => {
      active = false;
    };
  }, [league, homeTeam, awayTeam, enabled]);

  return rows;
}
