import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import Header from './Header';

vi.mock('@/app/context/AuthContext', () => ({
  useAuth: () => ({ user: null, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() }),
}));
vi.mock('@/app/hooks/useSportFilter', () => ({
  useSportFilter: () => ({ sport: 'all', searchQuery: '', setSport: vi.fn(), setSearchQuery: vi.fn() }),
}));
vi.mock('./NotificationsPanel', () => ({ default: () => null }));
afterEach(cleanup);

function mountHeader() {
  return render(<MemoryRouter><Header /></MemoryRouter>);
}

describe('mobile header controls', () => {
  it('labels the menu, exposes its state, and closes it after sport selection', () => {
    mountHeader();
    const toggle = screen.getByRole('button', { name: 'Open sports menu' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.className).toContain('min-h-11');
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Close sports menu' }).getAttribute('aria-expanded')).toBe('true');
    const menu = document.getElementById(toggle.getAttribute('aria-controls')!);
    expect(menu?.className).toContain('overflow-y-auto');
    expect(menu?.className).toContain('max-h-[calc(100dvh-9rem)]');
    fireEvent.click(screen.getByRole('link', { name: 'Football' }));
    expect(screen.getByRole('button', { name: 'Open sports menu' }).getAttribute('aria-expanded')).toBe('false');
  });

  it('puts a glyph on every sport tab and keeps the link named for its sport', () => {
    mountHeader();

    // Same vocabulary as the broadcasts filter, via the app's own Sport keys:
    // `football` here is the NFL (🏈), not association football (⚽).
    const expected: [string, string][] = [
      ['Football', '⚽'],
      ['NFL', '🏈'],
      ['Basketball', '🏀'],
      ['Baseball', '⚾'],
      ['Tennis', '🎾'],
      ['Hockey', '🏒'],
      ['Golf', '⛳'],
      ['MMA', '🥊'],
      ['F1', '🏁'],
    ];

    for (const [label, glyph] of expected) {
      const link = screen.getByRole('link', { name: label });
      const mark = link.querySelector('[aria-hidden="true"]');
      // The glyph is decoration: it must not join the accessible name, or the
      // link would be announced as "soccer ball Football".
      expect(link.textContent).toBe(`${glyph}${label}`);
      expect(mark?.textContent).toBe(glyph);
    }

    // "All Sports" is navigation, not a competition: it keeps its icon and no
    // emoji, so the list reads as nine sports under one "everything" entry.
    const all = screen.getByRole('link', { name: 'All Sports' });
    expect(all.textContent).toBe('All Sports');
    expect(all.querySelector('svg')).not.toBeNull();
  });

  it('opens an accessible mobile search and closes it again', () => {
    mountHeader();
    fireEvent.click(screen.getByRole('button', { name: 'Open search' }));
    expect(document.getElementById('mobile-search')?.querySelector('input')?.getAttribute('aria-label'))
      .toBe('Search teams, matches, leagues');
    fireEvent.click(screen.getByRole('button', { name: 'Close search' }));
    expect(document.getElementById('mobile-search')).toBeNull();
  });

  it('opens a height-bounded, scrollable sign-in modal and restores body scrolling', () => {
    mountHeader();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    const close = screen.getByRole('button', { name: 'Close sign in' });
    expect(close.parentElement?.className).toContain('max-h-[calc(100dvh-2rem)]');
    expect(close.parentElement?.className).toContain('overflow-y-auto');
    expect(close.className).toContain('min-h-11');
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.click(close);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe('');
  });
});
