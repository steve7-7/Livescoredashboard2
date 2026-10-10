import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { fetchTeamSchedule, type ScheduleGame } from '@/app/services/espnSchedule';
import { ALL_CLUB_HUBS } from '@/app/data/teamHubs';
import { TeamMatchesSection, groupTeamSchedule, resultFor } from './TeamMatchesSection';

vi.mock('@/app/services/espnSchedule', () => ({
  fetchTeamSchedule: vi.fn(),
}));

const fetchMock = vi.mocked(fetchTeamSchedule);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const NOW = new Date('2026-10-10T12:00:00Z').getTime();

function game(overrides: Partial<ScheduleGame> & { id: string }): ScheduleGame {
  return {
    completed: false,
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    homeScore: null,
    awayScore: null,
    ...overrides,
  };
}

describe('groupTeamSchedule', () => {
  it('splits live, upcoming and finished and orders each group', () => {
    const groups = groupTeamSchedule(
      [
        game({ id: 'fin-old', completed: true, date: '2026-10-01T15:00:00Z' }),
        game({ id: 'up-soon', date: '2026-10-11T15:00:00Z' }),
        game({ id: 'fin-new', completed: true, date: '2026-10-08T15:00:00Z' }),
        game({ id: 'live', date: '2026-10-10T11:00:00Z' }), // kicked off, not completed
        game({ id: 'up-later', date: '2026-10-15T15:00:00Z' }),
      ],
      NOW,
    );
    expect(groups.live.map((g) => g.id)).toEqual(['live']);
    expect(groups.upcoming.map((g) => g.id)).toEqual(['up-soon', 'up-later']);
    expect(groups.finished.map((g) => g.id)).toEqual(['fin-new', 'fin-old']); // most recent first
  });

  it('caps upcoming and finished lists', () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      game({ id: `up-${i}`, date: `2026-10-${String(11 + i).padStart(2, '0')}T15:00:00Z` }),
    );
    expect(groupTeamSchedule(many, NOW).upcoming).toHaveLength(8);
  });

  it('treats undated unfinished games as upcoming', () => {
    const groups = groupTeamSchedule([game({ id: 'tbc' })], NOW);
    expect(groups.upcoming.map((g) => g.id)).toEqual(['tbc']);
  });
});

describe('resultFor', () => {
  it('scores from the club\u2019s perspective home and away', () => {
    expect(resultFor(game({ id: '1', completed: true, homeScore: 2, awayScore: 0 }), 'Arsenal')).toBe('W');
    expect(resultFor(game({ id: '2', completed: true, homeScore: 2, awayScore: 0 }), 'Chelsea')).toBe('L');
    expect(resultFor(game({ id: '3', completed: true, homeScore: 1, awayScore: 1 }), 'Arsenal')).toBe('D');
  });

  it('returns null before scores exist', () => {
    expect(resultFor(game({ id: '4' }), 'Arsenal')).toBeNull();
  });
});

describe('TeamMatchesSection', () => {
  const arsenal = ALL_CLUB_HUBS.find((h) => h.slug === 'arsenal')!;

  function renderSection() {
    return render(
      <MemoryRouter>
        <TeamMatchesSection hub={arsenal} />
      </MemoryRouter>,
    );
  }

  it('fetches the schedule with the club\u2019s sport path, league and ESPN id', async () => {
    fetchMock.mockResolvedValue([]);
    renderSection();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith({
      sportPath: 'soccer',
      slug: 'eng.1',
      teamId: '359',
    });
  });

  it('renders live, upcoming and finished groups with deep links', async () => {
    // Dates relative to the real clock: kickoff an hour ago (live), in a
    // week (upcoming) and five days back (finished).
    const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();
    fetchMock.mockResolvedValue([
      game({
        id: '700100',
        date: iso(-3_600_000),
        statusDetail: "63'",
        homeTeam: 'Arsenal',
        awayTeam: 'Liverpool',
      }),
      game({
        id: '700200',
        date: iso(7 * 86_400_000),
        homeTeam: 'Arsenal',
        awayTeam: 'Everton',
        homeScore: 0,
        awayScore: 0,
      }),
      game({
        id: '700300',
        completed: true,
        date: iso(-5 * 86_400_000),
        statusDetail: 'FT',
        homeTeam: 'Chelsea',
        awayTeam: 'Arsenal',
        homeScore: 1,
        awayScore: 3,
      }),
    ]);
    renderSection();

    // The heading plus the header "Live now" chip — both are expected.
    expect(await screen.findByRole('heading', { name: 'Live now' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Upcoming' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Recent results' })).toBeTruthy();

    // Live row links into the match centre; opponent shown from the club side.
    const liveLink = screen.getByRole('link', { name: /vs Liverpool/i });
    expect(liveLink.getAttribute('href')).toBe('/match/700100');

    // Away win shows the scoreline and a W badge.
    expect(screen.getByText('1–3')).toBeTruthy();
    expect(screen.getByText('W')).toBeTruthy();
    expect(screen.getByText(/@ Chelsea/i)).toBeTruthy();
  });

  it('shows an honest note when the schedule is empty or unavailable', async () => {
    fetchMock.mockResolvedValue([]);
    renderSection();
    expect(await screen.findByText(/No fixtures available right now/i)).toBeTruthy();
  });
});
