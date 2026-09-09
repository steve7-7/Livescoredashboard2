import React from 'react';
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Mutable so one file can cover a signed-in and a signed-out user.
let mockUser: { id: string } | null = null;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser }),
}));

const { SavedPredictionsProvider, useSavedPredictions } = await import(
  '../context/SavedPredictionsContext'
);

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <SavedPredictionsProvider>{children}</SavedPredictionsProvider>
);

/**
 * Two *separate* components reading the hook under one provider. This is the
 * shape that used to break: the hook held its own useState, so PredictionCard
 * and PredictionsList each got a private copy and the "Saved only" filter went
 * stale after a card was bookmarked.
 *
 * Note this must be one tree — two renderHook() calls would build two React
 * roots, each with its own provider, and would not prove sharing.
 */
const seen: Record<string, ReturnType<typeof useSavedPredictions>> = {};

function CardConsumer() {
  seen.card = useSavedPredictions();
  return null;
}

function ListConsumer() {
  seen.list = useSavedPredictions();
  return null;
}

function Tree() {
  return (
    <SavedPredictionsProvider>
      <CardConsumer />
      <ListConsumer />
    </SavedPredictionsProvider>
  );
}

describe('useSavedPredictions', () => {
  beforeEach(() => {
    localStorage.clear();
    mockUser = { id: 'u1' };
    for (const key of Object.keys(seen)) delete seen[key];
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shares one bookmark state across every consumer', async () => {
    render(<Tree />);

    await act(async () => {
      await seen.card.toggleSaved('p1');
    });

    // The card that performed the toggle...
    expect(seen.card.isSaved('p1')).toBe(true);
    // ...and an unrelated component must agree without a reload.
    expect(seen.list.isSaved('p1')).toBe(true);
    expect(seen.list.savedPredictions).toContain('p1');
  });

  it('propagates removals to every consumer too', async () => {
    render(<Tree />);

    await act(async () => {
      await seen.card.toggleSaved('p1');
    });
    // Assert the add landed first, so the removal below cannot pass vacuously
    // (a consumer that never saw the bookmark would also report "not saved").
    expect(seen.list.isSaved('p1')).toBe(true);

    await act(async () => {
      await seen.card.toggleSaved('p1');
    });

    expect(seen.list.isSaved('p1')).toBe(false);
    expect(seen.list.savedPredictions).toEqual([]);
    expect(localStorage.getItem('saved_predictions_u1')).toBe('[]');
  });

  it('persists bookmarks to localStorage keyed by user id', async () => {
    const { result } = renderHook(() => useSavedPredictions(), { wrapper });

    await act(async () => {
      await result.current.savePrediction('p1');
    });

    expect(result.current.savedPredictions).toEqual(['p1']);
    expect(result.current.isSaved('p1')).toBe(true);
    expect(localStorage.getItem('saved_predictions_u1')).toBe('["p1"]');
  });

  it('reloads bookmarks saved in an earlier session', () => {
    localStorage.setItem('saved_predictions_u1', JSON.stringify(['p7']));

    const { result } = renderHook(() => useSavedPredictions(), { wrapper });

    expect(result.current.isSaved('p7')).toBe(true);
  });

  it('issues no network request — bookmarks are localStorage-only', async () => {
    // The Express backend that served /api/predictions/save was retired in
    // Phase 3, so those calls only ever produced a 404 on Vercel.
    const fetchSpy = vi.fn(() => Promise.resolve(new Response('{}', { status: 200 })));
    vi.stubGlobal('fetch', fetchSpy);

    const { result } = renderHook(() => useSavedPredictions(), { wrapper });

    await act(async () => {
      await result.current.savePrediction('p1');
      await result.current.removeSavedPrediction('p1');
    });

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('is a no-op for a signed-out visitor', async () => {
    mockUser = null;

    const { result } = renderHook(() => useSavedPredictions(), { wrapper });

    let saved: boolean | undefined;
    await act(async () => {
      saved = await result.current.savePrediction('p1');
    });

    expect(saved).toBe(false);
    expect(result.current.savedPredictions).toEqual([]);
  });

  it('reads a different key per user, so accounts never share bookmarks', async () => {
    localStorage.setItem('saved_predictions_u1', JSON.stringify(['from-u1']));
    localStorage.setItem('saved_predictions_u2', JSON.stringify(['from-u2']));

    mockUser = { id: 'u2' };
    const { result } = renderHook(() => useSavedPredictions(), { wrapper });

    expect(result.current.savedPredictions).toEqual(['from-u2']);
    expect(result.current.isSaved('from-u1')).toBe(false);
  });

  it('throws outside the provider, like the other app contexts', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // React re-throws render errors through a synthetic error event in dev
    // mode; swallow it so this deliberate throw does not spam the run.
    const swallow = (event: ErrorEvent) => event.preventDefault();
    window.addEventListener('error', swallow);

    try {
      expect(() => renderHook(() => useSavedPredictions())).toThrow(/SavedPredictionsProvider/);
    } finally {
      window.removeEventListener('error', swallow);
      spy.mockRestore();
    }
  });
});
