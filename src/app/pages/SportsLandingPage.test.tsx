import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { SportsLandingPage } from './SportsLandingPage';

afterEach(cleanup);

describe('SportsLandingPage match cards', () => {
  it('keeps match details on the landing page instead of linking to Match Center', () => {
    render(
      <MemoryRouter initialEntries={['/football-live-scores']}>
        <SportsLandingPage />
      </MemoryRouter>
    );

    const card = screen.getByRole('button', {
      name: /View details for Manchester City versus Liverpool/i,
    });

    expect(card).toBeTruthy();
    expect(card.closest('a')).toBeNull();
    expect(card.getAttribute('aria-haspopup')).toBe('dialog');
  });
});
