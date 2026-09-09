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
        <Route path="/streams" element={<div>streams-page</div>} />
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

  it('navigates to /streams when "Live Streams" is clicked', () => {
    renderFooter();
    fireEvent.click(screen.getByRole('button', { name: /live streams/i }));
    expect(screen.queryByText('streams-page')).toBeTruthy();
  });

  /**
   * The Sports and Leagues columns used to call
   * `document.getElementById('live-scores' | 'standings')?.scrollIntoView()`.
   * Those ids only exist on /matches, so from any other page all sixteen links
   * were silent no-ops. They now navigate to /matches first.
   */
  it('navigates to /matches when a sport is clicked from another page', () => {
    renderFooter();
    fireEvent.click(screen.getByRole('button', { name: 'Football' }));
    expect(screen.queryByText('matches-page')).toBeTruthy();
  });

  it('navigates to /matches when a league is clicked from another page', () => {
    renderFooter();
    fireEvent.click(screen.getByRole('button', { name: 'Premier League' }));
    expect(screen.queryByText('matches-page')).toBeTruthy();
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
