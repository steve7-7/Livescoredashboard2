/**
 * The main section tabs (`AppLayout` → `TabNavigation`).
 *
 * This strip is the app's primary navigation, so the only thing worth pinning
 * is that it keeps telling the truth about where you are:
 *
 *   • every tab is a real route, so no tab can be a soft 404;
 *   • exactly one tab is selected, and it is the one whose page you are on —
 *     including the two sport centres, whose paths are prefixes of nothing;
 *   • the tabs that were there before are still there. Adding the centres must
 *     not quietly retire somebody's route.
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import TabNavigation from './TabNavigation';
import routesSource from '@/app/routes.tsx?raw';

afterEach(cleanup);

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <TabNavigation />
    </MemoryRouter>,
  );
}

/** The tabs, by their visible label. */
function tabNames(): string[] {
  const nav = screen.getByRole('tablist', { name: 'Main sections' });
  return within(nav)
    .getAllByRole('tab')
    .map((tab) => tab.textContent?.trim() ?? '');
}

function selectedTab(): string | null {
  const nav = screen.getByRole('tablist', { name: 'Main sections' });
  const selected = within(nav)
    .getAllByRole('tab')
    .filter((tab) => tab.getAttribute('aria-selected') === 'true');
  // More than one selected is a bug of its own, so the length is asserted
  // rather than quietly taking the first.
  expect(selected).toHaveLength(1);
  return selected[0]?.textContent?.trim() ?? null;
}

describe('the sport centres are reachable from the main sections', () => {
  it('lists both, pointing at their own routes', () => {
    renderAt('/');

    const nav = screen.getByRole('tablist', { name: 'Main sections' });
    expect(within(nav).getByRole('tab', { name: 'Basketball Center' }).getAttribute('href'))
      .toBe('/basketball-center');
    expect(within(nav).getByRole('tab', { name: 'NFL Center' }).getAttribute('href'))
      .toBe('/nfl-center');
  });

  it.each([
    ['/basketball-center', 'Basketball Center'],
    ['/nfl-center', 'NFL Center'],
  ])('selects the %s tab when you are on it', (path, label) => {
    renderAt(path);
    expect(selectedTab()).toBe(label);
    expect(tabNames()).toContain(label);
  });

  it('lights exactly one tab on a centre page — not Match Center as well', () => {
    renderAt('/basketball-center');
    // `/basketball-center` starts with none of the other paths, but this is
    // the assertion that would catch a future `startsWith` tab added without
    // `end`, which is the way this strip has broken before.
    expect(selectedTab()).toBe('Basketball Center');
  });

  it('does not leave a centre lit once you navigate to its sport board', () => {
    renderAt('/nba-scores');

    // A sport board is not one of these sections, so nothing is selected —
    // that is the strip's pre-existing behaviour on every scoreboard route.
    // What matters here is that a centre does not linger.
    const nav = screen.getByRole('tablist', { name: 'Main sections' });
    const selected = within(nav)
      .getAllByRole('tab')
      .filter((tab) => tab.getAttribute('aria-selected') === 'true')
      .map((tab) => tab.textContent?.trim());
    expect(selected).toEqual([]);
  });
});

describe('the tabs that were already there', () => {
  it('keeps every pre-existing section', () => {
    renderAt('/');
    const names = tabNames();
    for (const label of [
      'Live Scores',
      'Match Center',
      'Live Streams',
      'Broadcasts',
      'Highlights',
      'Previews',
      'Predictions',
      'Results',
      'Sports News',
      'Transfers',
      'Sure Bets',
      'Leaderboard',
      'Premium',
      'Settings',
    ]) {
      expect(names, `the ${label} tab disappeared`).toContain(label);
    }
  });

  it('every tab is a declared route', () => {
    renderAt('/');
    const declared = [...routesSource.matchAll(/path:\s*"([^"]+)"/g)].map((match) =>
      match[1] === '/' ? '/' : `/${match[1]}`,
    );
    const nav = screen.getByRole('tablist', { name: 'Main sections' });
    const dangling = within(nav)
      .getAllByRole('tab')
      .map((tab) => tab.getAttribute('href') ?? '')
      .filter((href) => !declared.includes(href));
    expect(dangling, `tabs with no route in routes.tsx: ${dangling.join(', ')}`).toEqual([]);
  });
});
