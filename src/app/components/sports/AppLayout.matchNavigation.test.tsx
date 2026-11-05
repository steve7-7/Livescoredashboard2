import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router';
import AppLayout, { useMatchModal } from './AppLayout';
import { setPageMeta } from '@/utils/seoMeta';
import type { LiveMatch } from '../../data/sportsData';

vi.mock('./Header', () => ({ default: () => null }));
vi.mock('./Footer', () => ({ default: () => null }));
vi.mock('./Breadcrumb', () => ({ default: () => null }));
vi.mock('./TabNavigation', () => ({ default: () => null }));
vi.mock('./BackToTop', () => ({ default: () => null }));
vi.mock('@/utils/seoMeta', () => ({ setPageMeta: vi.fn() }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const match = { id: 123, homeTeam: 'Home', awayTeam: 'Away' } as LiveMatch;
function ScoreCard() {
  const { onMatchClick } = useMatchModal();
  return <button onClick={() => onMatchClick(match, { demo: true })}>Open match</button>;
}
function Destination() {
  const location = useLocation();
  return <div>{location.pathname}|{location.state.selectedMatch.homeTeam}|{String(location.state.demo)}</div>;
}
describe('score-card destination', () => {
  it('navigates to the match page with the selected fixture instead of opening the old modal', () => {
    vi.stubGlobal('scrollTo', vi.fn());
    render(<MemoryRouter><Routes><Route element={<AppLayout />}>
      <Route path="/" element={<ScoreCard />} />
      <Route path="/match/:id" element={<Destination />} />
    </Route></Routes></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Open match' }));
    expect(screen.getByText('/match/123|Home|true')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

function DeferredFixtures() {
  const [ready, setReady] = useState(false);
  return <>
    <button onClick={() => setReady(true)}>Mount fixtures</button>
    {ready && <section id="upcoming-fixtures">Fixture section</section>}
  </>;
}

it('scrolls to the upcoming section even when it mounts after navigation', async () => {
  vi.stubGlobal('scrollTo', vi.fn());
  const previousScroll = HTMLElement.prototype.scrollIntoView;
  const scrollIntoView = vi.fn();
  HTMLElement.prototype.scrollIntoView = scrollIntoView;
  try {
    render(<MemoryRouter><Routes><Route element={<AppLayout />}>
      <Route path="/" element={<Link to="/matches#upcoming-fixtures">Upcoming fixtures</Link>} />
      <Route path="/matches" element={<DeferredFixtures />} />
    </Route></Routes></MemoryRouter>);

    fireEvent.click(screen.getByRole('link', { name: 'Upcoming fixtures' }));
    expect(scrollIntoView).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Mount fixtures' }));
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' }));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  } finally {
    HTMLElement.prototype.scrollIntoView = previousScroll;
  }
});

describe('per-route head', () => {
  /**
   * The layout owes every route in `PATH_META` its own document head. An entry
   * missing there does not error — it silently serves the *homepage* title and
   * description, which is how /nhl-scores spent a while shipping the wrong
   * head to anyone who navigated to it in-app. The sport centres are new
   * routes, so they get the assertion rather than the benefit of the doubt.
   */
  const setPageMetaMock = vi.mocked(setPageMeta);

  // Clear *before* each case: the tests above already ran the layout at `/`
  // and recorded a `home` call, which would otherwise look like a leak here.
  beforeEach(() => setPageMetaMock.mockClear());

  it.each([
    ['/basketball-center', 'basketballCenter'],
    ['/nfl-center', 'nflCenter'],
  ])('gives %s its own meta key', (path, metaKey) => {
    vi.stubGlobal('scrollTo', vi.fn());
    render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path={path} element={<div>page</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(setPageMetaMock).toHaveBeenCalledWith(metaKey);
    // And not the fallback, which is what a missing entry would look like.
    expect(setPageMetaMock).not.toHaveBeenCalledWith('home');
  });

  it('still falls back to the home head for an unmapped route', () => {
    vi.stubGlobal('scrollTo', vi.fn());
    render(
      <MemoryRouter initialEntries={['/some-unmapped-route']}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/some-unmapped-route" element={<div>page</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(setPageMetaMock).toHaveBeenCalledWith('home');
  });
});
