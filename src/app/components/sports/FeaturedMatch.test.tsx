import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { LiveMatch } from '@/app/data/sportsData';
import { clearEspnSummaryCache } from '@/app/services/espnSummary';
import FeaturedMatch from './FeaturedMatch';

/**
 * The match modal's events section.
 *
 * Clicking a card anywhere (dashboard, match center, landing pages) opens this
 * modal. Its edge-feed details call has nothing for ESPN matches — the primary
 * feed — so key events come from ESPN's summary instead, with the edge feed's
 * own events kept strictly as a fallback.
 */

const SUMMARY = 'site.api.espn.com';
const SCOREBOARD = 'scoreboard';
const EDGE = '/match/';

/** Minimal ESPN summary payload: one goal + one yellow card. */
function summaryPayload(home: string, away: string) {
  return JSON.stringify({
    header: {
      competitions: [
        {
          competitors: [
            { homeAway: 'home', score: '1', team: { displayName: home, abbreviation: home.slice(0, 3).toUpperCase() } },
            { homeAway: 'away', score: '0', team: { displayName: away, abbreviation: away.slice(0, 3).toUpperCase() } },
          ],
          status: { displayClock: "67'", period: 2, type: { state: 'in', detail: '2nd Half', shortDetail: "67'" } },
        },
      ],
      leagues: [{ name: 'English Premier League' }],
    },
    commentary: [
      { text: `Goal! ${home} score through Saka!`, scoringPlay: true, time: { displayValue: "67'" } },
      { text: 'Yellow card to Caicedo for a tactical foul.', time: { displayValue: "54'" } },
    ],
  });
}

/** Scoreboard payload whose single event matches the modal's teams + date. */
function scoreboardPayload(eventId: string, kickoffAt: string, home: string, away: string) {
  return JSON.stringify({
    events: [
      {
        id: eventId,
        date: kickoffAt,
        competitions: [
          {
            competitors: [
              { homeAway: 'home', team: { displayName: home } },
              { homeAway: 'away', team: { displayName: away } },
            ],
          },
        ],
      },
    ],
  });
}

function liveMatch(overrides: Partial<LiveMatch> = {}): LiveMatch {
  return {
    id: 401879276,
    sport: 'soccer',
    league: 'Premier League',
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    homeScore: 1,
    awayScore: 0,
    time: "67'",
    minute: "67'",
    status: 'live',
    kickoffAt: '2026-09-20T16:30:00.000Z',
    homeColor: '#EF0107',
    awayColor: '#034694',
    homeAbbr: 'ARS',
    awayAbbr: 'CHE',
    espnEventId: '401879276',
    espnLeagueSlug: 'soccer/eng.1',
    ...overrides,
  };
}

const calls: string[] = [];

function stubFetch(handler: (url: string) => { body: string; status?: number }) {
  calls.length = 0;
  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    const { body, status = 200 } = handler(url);
    return Promise.resolve(
      new Response(body, { status, headers: { 'Content-Type': 'application/json' } }),
    );
  });
}

const callsTo = (fragment: string) => calls.filter((url) => url.includes(fragment)).length;

beforeEach(() => {
  calls.length = 0;
  // The resolver + summary caches outlive a test; a stubbed scoreboard from
  // one case must not resolve (or serve) the next.
  clearEspnSummaryCache();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  clearEspnSummaryCache();
});

describe('FeaturedMatch events', () => {
  it('shows the ESPN key-events timeline for a live match', async () => {
    stubFetch((url) => {
      if (url.includes(SUMMARY)) return { body: summaryPayload('Arsenal', 'Chelsea') };
      return { body: '{"error":"not stubbed"}', status: 404 };
    });
    render(<FeaturedMatch match={liveMatch()} onClose={vi.fn()} />);

    expect(await screen.findByText('Match Events')).toBeTruthy();
    expect(await screen.findByText('Live Commentary')).toBeTruthy();
    expect(screen.getByText('UPDATING LIVE')).toBeTruthy();
    // Key moments appear in both the timeline and the commentary feed.
    expect(await screen.findAllByText(/Goal! Arsenal score through Saka!/)).toHaveLength(2);
    expect(screen.getAllByText(/Yellow card to Caicedo/)).toHaveLength(2);
    // Accessible per-event labels carry kind + minute.
    expect(screen.getByRole('listitem', { name: "Goal 67'" })).toBeTruthy();
    expect(screen.getByRole('listitem', { name: "Yellow card 54'" })).toBeTruthy();
  });

  it('resolves ESPN ids for matches that do not carry them', async () => {
    const { espnEventId: _e, espnLeagueSlug: _s, ...noIds } = liveMatch({ id: 777001 });
    stubFetch((url) => {
      if (url.includes(SCOREBOARD)) {
        return { body: scoreboardPayload('401879276', noIds.kickoffAt!, noIds.homeTeam, noIds.awayTeam) };
      }
      if (url.includes(SUMMARY)) return { body: summaryPayload('Arsenal', 'Chelsea') };
      return { body: '{"error":"not stubbed"}', status: 404 };
    });
    render(<FeaturedMatch match={noIds} onClose={vi.fn()} />);

    expect(await screen.findAllByText(/Goal! Arsenal score through Saka!/)).toHaveLength(2);
    expect(callsTo(SCOREBOARD)).toBeGreaterThan(0);
  });

  it('shows no events section for scheduled fixtures', async () => {
    stubFetch(() => ({ body: '{"error":"not stubbed"}', status: 404 }));
    render(
      <FeaturedMatch
        match={liveMatch({ status: 'scheduled', time: '8:00 PM', minute: undefined, homeScore: 0, awayScore: 0 })}
        onClose={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByText('Arsenal')).toBeTruthy());
    expect(screen.queryByText('Match Events')).toBeNull();
    expect(screen.queryByText('Live Commentary')).toBeNull();
    expect(callsTo(SUMMARY)).toBe(0);
  });

  it('falls back to the edge feed events when ESPN has nothing', async () => {
    stubFetch((url) => {
      if (url.includes(EDGE)) {
        return {
          body: JSON.stringify({
            success: true,
            match: {
              events: [{ time: '23', type: 'Goal', player: 'Edge Scorer', team: { name: 'Arsenal' } }],
            },
          }),
        };
      }
      // ESPN scoreboard + summary both miss.
      return { body: '{"events":[]}' };
    });
    const { espnEventId: _e, espnLeagueSlug: _s, ...noIds } = liveMatch({ id: 777002 });
    render(<FeaturedMatch match={noIds} onClose={vi.fn()} />);

    // Edge events use the legacy "23'" rendering with player + team.
    expect(await screen.findByText(/Edge Scorer/)).toBeTruthy();
    expect(screen.getByText(/\(Arsenal\)/)).toBeTruthy();
  });

  it('renders nothing when no match is selected', () => {
    const { container } = render(<FeaturedMatch match={null} onClose={vi.fn()} />);
    expect(container.textContent).toBe('');
  });
});
