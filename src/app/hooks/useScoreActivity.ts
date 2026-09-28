import { useEffect, useRef, useState } from 'react';
import type { LiveMatch } from '@/app/data/sportsData';

export const MAX_SCORE_ACTIVITY = 50;
const LIVE_SOURCES = new Set(['api-live', 'espn-live', 'allsports-api', 'sport-highlights-nba']);
const identity = (match: LiveMatch) => JSON.stringify([match.sport, match.league, match.id, match.homeTeam, match.awayTeam]);

export interface ScoreActivity {
  id: number;
  observedAt: number;
  homeTeam: string;
  awayTeam: string;
  league: string;
  message: string;
}

/** Compare snapshots, not inferred goals, scorers or disciplinary events. */
export function describeScoreChanges(before: LiveMatch, after: LiveMatch): string[] {
  const changes: string[] = [];
  const validScores = [before.homeScore, before.awayScore, after.homeScore, after.awayScore]
    .every((score) => Number.isFinite(score) && score >= 0);
  if (validScores && before.status !== 'scheduled' && after.status !== 'scheduled'
    && (before.homeScore !== after.homeScore || before.awayScore !== after.awayScore)) {
    changes.push(`Score changed: ${before.homeScore}–${before.awayScore} → ${after.homeScore}–${after.awayScore}`);
  }
  if (before.status !== after.status) {
    if (after.status === 'final') changes.push('Match marked finished');
    else if (after.status === 'halftime') changes.push('Half-time reported');
    else if (after.status === 'live' && before.status === 'scheduled') changes.push('Match started');
    else if (after.status === 'live' && before.status === 'halftime') changes.push('Play resumed');
    else changes.push(`Status changed: ${before.status} → ${after.status}`);
  }
  return changes;
}

/** Bounded, memory-only log. A new feed/sport always establishes a fresh baseline. */
export function useScoreActivity(matches: LiveMatch[], source?: string, scope = 'all', paused = false) {
  const [entries, setEntries] = useState<ScoreActivity[]>([]);
  const previous = useRef<Map<string, LiveMatch> | null>(null);
  const feed = useRef<string | null>(null);
  const sequence = useRef(0);
  const recording = LIVE_SOURCES.has(source ?? '') && !paused;

  useEffect(() => {
    const nextFeed = JSON.stringify([source, scope]);
    if (feed.current !== nextFeed) {
      feed.current = nextFeed;
      previous.current = null;
      setEntries([]);
    }
    if (!recording) { previous.current = null; return; }
    const next = new Map(matches.map((match) => [identity(match), { ...match }]));
    const updates: ScoreActivity[] = [];
    const observedAt = Date.now();
    if (previous.current) {
      for (const [key, match] of next) {
        const before = previous.current.get(key);
        // New/returning rows are baseline data, not a new match event.
        if (!before) continue;
        for (const message of describeScoreChanges(before, match)) {
          updates.push({ id: ++sequence.current, observedAt, homeTeam: match.homeTeam,
            awayTeam: match.awayTeam, league: match.league, message });
        }
      }
    }
    previous.current = next;
    if (updates.length) setEntries((current) => [...updates.reverse(), ...current].slice(0, MAX_SCORE_ACTIVITY));
  }, [matches, source, scope, recording]);

  return { entries, recording, clear: () => setEntries([]) };
}
