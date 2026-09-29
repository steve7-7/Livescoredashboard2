import { afterEach, describe, it, expect } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import MobileTabBar from './MobileTabBar';

afterEach(cleanup);

const renderBar = (initialEntries: string[]) =>
  render(
    <MemoryRouter initialEntries={initialEntries}>
      <MobileTabBar />
    </MemoryRouter>,
  );

describe('MobileTabBar', () => {
  it('marks the live tab active on the dashboard root', () => {
    renderBar(['/']);
    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Live' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Matches' }).getAttribute('aria-current')).toBeNull();
  });

  it('keeps the live tab active on the legacy /live-scores route', () => {
    renderBar(['/live-scores']);
    expect(screen.getByRole('link', { name: 'Live' }).getAttribute('aria-current')).toBe('page');
  });

  it('activates a tab by route prefix', () => {
    renderBar(['/matches']);
    expect(screen.getByRole('link', { name: 'Matches' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Live' }).getAttribute('aria-current')).toBeNull();
  });
});
