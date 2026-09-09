import React from 'react';
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const updateProfile = vi.fn(() => Promise.resolve());
let mockUser: { id: string; preferences?: { favorite_teams?: string[] } } | null = null;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, updateProfile }),
}));

const { FavoriteTeamsProvider, useFavoriteTeams } = await import(
  '../context/FavoriteTeamsContext'
);

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <FavoriteTeamsProvider>{children}</FavoriteTeamsProvider>
);

/**
 * Two *separate* components under one provider — the shape that used to break.
 * Settings, LiveScores, MyMatches and AlertsContext each called the hook, and
 * only the one performing the toggle saw the change.
 *
 * Must be one tree: two renderHook() calls build two React roots, each with its
 * own provider, and would not prove sharing.
 */
const seen: Record<string, ReturnType<typeof useFavoriteTeams>> = {};

function SettingsConsumer() {
  seen.settings = useFavoriteTeams();
  return null;
}

function AlertsConsumer() {
  seen.alerts = useFavoriteTeams();
  return null;
}

function Tree() {
  return (
    <FavoriteTeamsProvider>
      <SettingsConsumer />
      <AlertsConsumer />
    </FavoriteTeamsProvider>
  );
}

describe('useFavoriteTeams', () => {
  beforeEach(() => {
    localStorage.clear();
    mockUser = { id: 'u1', preferences: {} };
    updateProfile.mockClear();
    for (const key of Object.keys(seen)) delete seen[key];
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shares one followed-teams list across every consumer', () => {
    render(<Tree />);

    act(() => {
      seen.settings.toggleFavorite('Arsenal');
    });

    // Settings performed the toggle...
    expect(seen.settings.favorites).toContain('Arsenal');
    // ...and an unrelated consumer (the alerts feed) must agree immediately.
    expect(seen.alerts.favorites).toContain('Arsenal');
    expect(seen.alerts.isFavorite('Arsenal')).toBe(true);
  });

  it('propagates removals to every consumer too', () => {
    render(<Tree />);

    act(() => {
      seen.settings.toggleFavorite('Arsenal');
    });
    // Assert the add landed first, so the removal below cannot pass vacuously
    // (a consumer that never saw the team would also report "not followed").
    expect(seen.alerts.isFavorite('Arsenal')).toBe(true);

    act(() => {
      seen.settings.toggleFavorite('Arsenal');
    });

    expect(seen.alerts.isFavorite('Arsenal')).toBe(false);
    expect(seen.alerts.favorites).toEqual([]);
  });

  it('survives two toggles in the same tick', () => {
    render(<Tree />);

    act(() => {
      seen.settings.toggleFavorite('Arsenal');
    });
    // Seed state first so the assertions below cannot pass vacuously.
    expect(seen.alerts.isFavorite('Arsenal')).toBe(true);

    act(() => {
      seen.settings.toggleFavorite('Arsenal'); // remove
      seen.settings.toggleFavorite('Arsenal'); // add again
    });

    // Each toggle must read current state. If both read one stale snapshot
    // they would both remove, leaving the list empty.
    expect(seen.alerts.favorites).toEqual(['Arsenal']);
    expect(seen.alerts.isFavorite('Arsenal')).toBe(true);
  });

  it('persists to localStorage', () => {
    const { result } = renderHook(() => useFavoriteTeams(), { wrapper });

    act(() => {
      result.current.toggleFavorite('Arsenal');
    });

    expect(localStorage.getItem('scorehub_favorite_teams')).toBe('["Arsenal"]');
  });

  it('reloads teams saved in an earlier session', () => {
    localStorage.setItem('scorehub_favorite_teams', JSON.stringify(['Chelsea']));

    const { result } = renderHook(() => useFavoriteTeams(), { wrapper });

    expect(result.current.favorites).toEqual(['Chelsea']);
    expect(result.current.isFavorite('Chelsea')).toBe(true);
  });

  it('prefers the signed-in profile over localStorage', () => {
    localStorage.setItem('scorehub_favorite_teams', JSON.stringify(['Stale Local']));
    mockUser = { id: 'u1', preferences: { favorite_teams: ['From Profile'] } };

    const { result } = renderHook(() => useFavoriteTeams(), { wrapper });

    expect(result.current.favorites).toEqual(['From Profile']);
  });

  it('syncs the change to the profile when signed in', () => {
    const { result } = renderHook(() => useFavoriteTeams(), { wrapper });

    act(() => {
      result.current.toggleFavorite('Arsenal');
    });

    expect(updateProfile).toHaveBeenCalledWith({
      preferences: { favorite_teams: ['Arsenal'] },
    });
  });

  it('does not sync for an anonymous visitor', () => {
    mockUser = null;

    const { result } = renderHook(() => useFavoriteTeams(), { wrapper });

    act(() => {
      result.current.toggleFavorite('Arsenal');
    });

    expect(result.current.favorites).toContain('Arsenal');
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('matches teams case-insensitively', () => {
    const { result } = renderHook(() => useFavoriteTeams(), { wrapper });

    act(() => {
      result.current.toggleFavorite('Arsenal');
    });

    expect(result.current.isFavorite('arsenal')).toBe(true);
    expect(result.current.isFavorite(' ARSENAL ')).toBe(true);
  });

  it('replaceFavorites dedupes and trims', () => {
    const { result } = renderHook(() => useFavoriteTeams(), { wrapper });

    act(() => {
      result.current.replaceFavorites([' Arsenal ', 'Arsenal', '', 'Chelsea']);
    });

    expect(result.current.favorites).toEqual(['Arsenal', 'Chelsea']);
  });

  it('clearFavorites empties the list and removes the key', () => {
    localStorage.setItem('scorehub_favorite_teams', JSON.stringify(['Arsenal']));

    const { result } = renderHook(() => useFavoriteTeams(), { wrapper });

    act(() => {
      result.current.clearFavorites();
    });

    expect(result.current.favorites).toEqual([]);
    expect(localStorage.getItem('scorehub_favorite_teams')).toBeNull();
  });

  it('throws outside the provider, like the other app contexts', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // React re-throws render errors through a synthetic error event in dev
    // mode; swallow it so this deliberate throw does not spam the run.
    const swallow = (event: ErrorEvent) => event.preventDefault();
    window.addEventListener('error', swallow);

    try {
      expect(() => renderHook(() => useFavoriteTeams())).toThrow(/FavoriteTeamsProvider/);
    } finally {
      window.removeEventListener('error', swallow);
      spy.mockRestore();
    }
  });
});
