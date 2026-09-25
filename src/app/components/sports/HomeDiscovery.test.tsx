import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { LiveMatch } from '@/app/data/sportsData';
import HomeDiscovery from './HomeDiscovery';

const fixture: LiveMatch = {
  id: 11, sport: 'soccer', league: 'Premier League', homeTeam: 'Arsenal', awayTeam: 'Chelsea',
  homeAbbr: 'ARS', awayAbbr: 'CHE', homeColor: '#cd1111', awayColor: '#144481',
  homeScore: 0, awayScore: 0, status: 'scheduled', time: '18:30',
  kickoffAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
};

const mount = (matches: LiveMatch[], source: string) => render(
  <MemoryRouter><HomeDiscovery matches={matches} source={source} /></MemoryRouter>,
);
afterEach(cleanup);

describe('home matchday panels', () => {
  it('shows the next verified fixture and working signup/fixtures links', () => {
    mount([
      { ...fixture, id: 13, homeTeam: 'Past team', kickoffAt: new Date(Date.now() - 86_400_000).toISOString() },
      { ...fixture, id: 12, homeTeam: 'Later team', kickoffAt: new Date(Date.now() + 172_800_000).toISOString() },
      fixture,
    ], 'espn-live');
    expect(screen.getByText(/Arsenal/)).toBeTruthy();
    expect(screen.queryByText(/Past team/)).toBeNull();
    expect(screen.queryByText(/Later team/)).toBeNull();
    expect(screen.getByText('18:30')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Explore upcoming fixtures/ }).getAttribute('href')).toBe('/matches#upcoming-fixtures');
    expect(screen.getByRole('link', { name: /Get email updates/ }).getAttribute('href')).toBe('#newsletter');
  });

  it('does not present demo or cached fixtures as upcoming facts', () => {
    const { unmount } = mount([fixture], 'fallback-demo');
    expect(screen.queryByText(/Arsenal/)).toBeNull();
    expect(screen.getByText(/No verified upcoming fixture/)).toBeTruthy();
    unmount();
    mount([fixture], 'cache');
    expect(screen.queryByText(/Arsenal/)).toBeNull();
  });
});
