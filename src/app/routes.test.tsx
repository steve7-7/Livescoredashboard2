import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AppProviders } from './AppProviders';

/**
 * Smoke tests for the route table — every real URL must render without
 * crashing. Wraps in <AppProviders> so this genuinely renders the same
 * provider tree the app uses; hand-rolling the stack here previously drifted
 * out of sync with App.tsx.
 * Heavy pages are code-split; here we render the route tree directly.
 */
async function renderAt(path: string) {
  // Lazy chunks resolve during the test render — import the route table fresh
  const { router } = await import('./routes');
  // createMemoryRouter with the same route definitions, starting at `path`
  const memoryRouter = createMemoryRouter(router.routes, { initialEntries: [path] });
  render(
    <AppProviders>
      <RouterProvider router={memoryRouter} />
    </AppProviders>
  );
  return memoryRouter;
}

afterEach(cleanup);

describe('route smoke tests', () => {
  it('renders the dashboard at /', async () => {
    await renderAt('/');
    // The new editorial layout keeps the live board and navigation below it.
    expect(screen.getByRole('heading', { level: 1, name: /Live sports/i })).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Live matches' }, { timeout: 5000 })).toBeTruthy();
    // The headlines rail mounts after the lazy dashboard chunk and the news
    // feed settle. That is ~12 s on an idle machine, and the whole suite runs
    // two-wide on a 2-core CI runner, so this wait has now been widened twice
    // (15 s, then 30 s). It timed out at 30 s on a run whose only change was
    // thirteen extra test files elsewhere in the suite; the wait is contention,
    // not a behaviour change, so it gets enough room to survive the load.
    expect(await screen.findByRole('heading', { name: 'Top headlines' }, { timeout: 75000 })).toBeTruthy();
    expect(screen.getByRole('heading', { name: "Today's sports" })).toBeTruthy();
    const tickerHeading = document.getElementById('trending-ticker-heading');
    expect(tickerHeading).toBeTruthy();
    const hero = screen.getByRole('region', { name: 'Featured sports' });
    expect(tickerHeading!.compareDocumentPosition(hero) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Match Center' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Predictions' })).toBeTruthy();
    expect(document.getElementById('newsletter')).toBeTruthy();
    // The homepage carries the dashboard's slim Popular Leagues rail (h3),
    // not Match Center's league-cards section (h2).
    expect(screen.queryByRole('heading', { level: 2, name: 'Popular Leagues' })).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Popular leagues' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'History Predictions' })).toBeNull();
    // This test waits up to 75 s for the headlines rail above, so its own
    // budget has to stay above that — a cap smaller than the wait inside it
    // reports a timeout that misattributes the cause.
  }, 90000);

  it('renders Popular Leagues on the Match Center route', async () => {
    await renderAt('/matches');
    expect(await screen.findByRole('heading', { level: 2, name: 'Popular Leagues' }, { timeout: 5000 })).toBeTruthy();
    expect(within(screen.getByRole('main')).getByRole('link', { name: /Premier League/ }).getAttribute('href')).toBe('/premier-league-live-scores');
  });

  it('renders the public Free Money guide through the real route tree', async () => {
    await renderAt('/free-money');
    expect(await screen.findByRole('heading',{level:1,name:'Free Money: How to Earn with ScoreHub Referrals'})).toBeTruthy();
    expect(screen.getByRole('link',{name:'Free Money'}).getAttribute('href')).toBe('/free-money');
  });

  it('renders History Predictions on the Predictions route', async () => {
    await renderAt('/predictions');
    // The route is code-split; let the chunk settle even on a busy CI worker.
    expect(await screen.findByRole('heading', { level: 1, name: 'Predictions' }, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Prediction board' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'History Predictions' })).toBeTruthy();
    const hero = document.querySelector('section[aria-labelledby="predictions-hero-title"]');
    const board = document.getElementById('prediction-board');
    const summary = document.querySelector('[data-testid="prediction-summary-stats"]');
    expect(hero).not.toBeNull();
    expect(board).not.toBeNull();
    expect(summary).not.toBeNull();
    expect(hero!.compareDocumentPosition(board!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(summary!.compareDocumentPosition(board!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('link', { name: 'History predictions' }).getAttribute('href')).toBe('#prediction-history');
  });

  it('renders the dedicated Sure Bets route', async () => {
    await renderAt('/sure-bets');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sure Bets' }, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Sure Bets' }).getAttribute('aria-selected')).toBe('true');
  });

  it('renders the dedicated transfers route', async () => {
    await renderAt('/transfers');
    expect(await screen.findByRole('heading', { level: 1, name: 'Football transfer news' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Transfers' }).getAttribute('aria-selected')).toBe('true');
  });

  it('renders the club news hub on /team/:teamSlug', async () => {
    await renderAt('/team/arsenal');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Arsenal News' }, { timeout: 5000 }),
    ).toBeTruthy();
  });

  it('renders the match preview page on /previews/:league/:eventId', async () => {
    // Sample ids answer without a network call, so this stays offline-safe.
    await renderAt('/previews/eng.1/demo-psg-lil');
    expect(await screen.findByText(/sample fixture/i)).toBeTruthy();
  });

  it('renders the Broadcasts page on its own route', async () => {
    // The page is a lazy chunk behind its own URL, and the tab bar must report
    // it as the active one — a private route nobody can find is not shipped.
    await renderAt('/broadcasts');
    expect(await screen.findByRole('heading', { level: 1, name: 'Live sports broadcasts' }, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Broadcasts' }).getAttribute('aria-selected')).toBe('true');
    // It must not be the Watch page under a different URL.
    expect(screen.queryByRole('heading', { level: 2, name: 'Live Matches' })).toBeNull();
  });

  it('renders a per-match broadcast page on /broadcasts/:source/:sport/:id', async () => {
    // An unresolvable link is answered by the page itself, which needs no
    // network — and proves the child route is registered and that the
    // Broadcasts tab stays lit underneath it (the tab matches by prefix).
    await renderAt('/broadcasts/v9/football/nope');
    expect(await screen.findByText(/not valid/i, {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Broadcasts' }).getAttribute('aria-selected')).toBe('true');
  });

  it('renders the 404 page for unknown paths', async () => {
    await renderAt('/does-not-exist');
    await waitFor(() => expect(screen.getByText(/Page Not Found/i)).toBeTruthy());
  });
});
