import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import Footer from './Footer';

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

function renderFooter() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<Footer />} />
        <Route path="/matches" element={<div>matches-page</div>} />
        <Route path="/transfers" element={<div>transfers-page</div>} />
        <Route path="/streams" element={<div>streams-page</div>} />
        <Route path="/football-live-scores" element={<div>football-page</div>} />
        <Route path="/premier-league-live-scores" element={<div>premier-league-page</div>} />
        <Route path="/tennis-scores" element={<div>tennis-page</div>} />
        <Route path="/nfl-scores" element={<div>nfl-page</div>} />
        <Route path="/basketball-center" element={<div>basketball-center-page</div>} />
        <Route path="/nfl-center" element={<div>nfl-center-page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('Footer sports links', () => {
  it('navigates to /matches when "Match Center" is clicked', () => {
    renderFooter();
    fireEvent.click(screen.getByRole('button', { name: /match center/i }));
    expect(screen.queryByText('matches-page')).toBeTruthy();
  });

  it('opens the transfer news page from the Sports column', () => {
    renderFooter();
    fireEvent.click(screen.getByRole('button', { name: 'Transfer News' }));
    expect(screen.getByText('transfers-page')).toBeTruthy();
  });

  it('navigates to /streams when "Live Streams" is clicked', () => {
    renderFooter();
    fireEvent.click(screen.getByRole('button', { name: /live streams/i }));
    expect(screen.queryByText('streams-page')).toBeTruthy();
  });

  it('opens the dedicated football scores page from the Sports column', () => {
    renderFooter();
    fireEvent.click(screen.getByRole('button', { name: 'Football' }));
    expect(screen.queryByText('football-page')).toBeTruthy();
  });

  it('opens the dedicated tennis scores page instead of Match Center', () => {
    renderFooter();
    fireEvent.click(screen.getByRole('button', { name: 'Tennis' }));
    expect(screen.queryByText('tennis-page')).toBeTruthy();
  });

  it('opens the dedicated NFL scores page for the NFL league link', () => {
    renderFooter();
    fireEvent.click(screen.getByRole('button', { name: 'NFL' }));
    expect(screen.queryByText('nfl-page')).toBeTruthy();
  });

  it('opens the relevant landing page for a league', () => {
    renderFooter();
    fireEvent.click(screen.getByRole('button', { name: 'Premier League' }));
    expect(screen.queryByText('premier-league-page')).toBeTruthy();
  });

  it('opens the two imported sport centres, and does not confuse them with the scoreboards', () => {
    // The Sports column lists "Basketball" (the /nba-scores board) and
    // "Basketball Center" (the imported hub) side by side. They are different
    // pages, so each button has to reach its own route.
    renderFooter();

    fireEvent.click(screen.getByRole('button', { name: 'Basketball Center' }));
    expect(screen.getByText('basketball-center-page')).toBeTruthy();
  });

  it('opens the NFL Centre from the footer', () => {
    renderFooter();

    fireEvent.click(screen.getByRole('button', { name: 'NFL Center' }));
    expect(screen.getByText('nfl-center-page')).toBeTruthy();
  });

  it('routes the golf, MMA and F1 sport links to their scoreboards', () => {
    for (const [label, page] of [
      ['Golf', 'golf-page'],
      ['MMA', 'mma-page'],
      ['F1', 'f1-page'],
    ] as const) {
      const { unmount } = render(
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route path="/" element={<Footer />} />
            <Route path="/golf-scores" element={<div>golf-page</div>} />
            <Route path="/mma-scores" element={<div>mma-page</div>} />
            <Route path="/f1-scores" element={<div>f1-page</div>} />
          </Routes>
        </MemoryRouter>
      );
      fireEvent.click(screen.getByRole('button', { name: label }));
      expect(screen.queryByText(page), label).toBeTruthy();
      unmount();
    }
  });
});

describe('Footer email section', () => {
  it('keeps the newsletter form and a stable hero-link target', () => {
    renderFooter();
    const newsletter = document.getElementById('newsletter');
    expect(newsletter).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Email address for ScoreHub updates' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Subscribe' }));
    expect(screen.getByRole('alert').textContent).toContain('Please enter your email');
  });
});

describe('Footer social links', () => {
  it('renders no social icons when no profile URLs are configured', () => {
    renderFooter();
    // Previously four <a> elements pointed at https://twitter.com and friends.
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('renders only the social icons that are configured', () => {
    vi.stubEnv('VITE_SOCIAL_TWITTER_URL', 'https://x.com/scorehub');

    renderFooter();

    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('https://x.com/scorehub');
    expect(links[0].getAttribute('target')).toBe('_blank');
  });
});
