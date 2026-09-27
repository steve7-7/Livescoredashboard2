import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import PopularLeaguesRail from './PopularLeaguesRail';

describe('popular leagues rail', () => {
  it('links every league to its scores page in a sticky nav', () => {
    render(<MemoryRouter><PopularLeaguesRail /></MemoryRouter>);

    const nav = screen.getByRole('navigation', { name: 'Popular leagues' });
    expect(nav.className).toContain('lg:sticky');
    expect(screen.getByRole('heading', { name: 'Popular Leagues' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Premier League/ }).getAttribute('href')).toBe('/premier-league-live-scores');
    expect(screen.getByRole('link', { name: /NFL/ }).getAttribute('href')).toBe('/nfl-scores');
    expect(screen.getByRole('link', { name: /NBA/ }).getAttribute('href')).toBe('/nba-scores');
    expect(screen.getByRole('link', { name: /Formula 1/ }).getAttribute('href')).toBe('/f1-scores');
  });
});
