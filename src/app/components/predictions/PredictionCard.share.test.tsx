import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Prediction } from '../../data/mockData';

// The card reads the signed-in user and the saved-prediction store; neither is
// part of what the share control does.
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: null }),
}));

vi.mock('../../hooks/useSavedPredictions', () => ({
  useSavedPredictions: () => ({
    isSaved: () => false,
    toggleSaved: vi.fn(),
    savedPredictions: new Set<string>(),
    loading: false,
  }),
}));

vi.mock('react-router', () => ({
  useNavigate: () => vi.fn(),
}));

const { PredictionCard } = await import('./PredictionCard');

const PREDICTION: Prediction = {
  id: 'api-40838',
  homeTeam: 'Feyenoord',
  awayTeam: 'VVV-Venlo',
  homeLogo: '',
  awayLogo: '',
  league: 'Eredivisie',
  date: '2026-08-30T19:00:00Z',
  prediction: 'Feyenoord win',
  pickCode: '1',
  odds: '1.22',
  confidence: 54,
  isPremium: true,
};

function renderCard(props: Partial<React.ComponentProps<typeof PredictionCard>> = {}) {
  return render(<PredictionCard prediction={PREDICTION} onUpgrade={() => {}} {...props} />);
}

describe('PredictionCard share button', () => {
  afterEach(() => {
    cleanup();
    // Tests attach these only for the duration of a case. Reflect.deleteProperty
    // is typed to accept any key, so this needs no suppression comment that
    // could go stale.
    Reflect.deleteProperty(navigator, 'share');
    Reflect.deleteProperty(navigator, 'clipboard');
    vi.restoreAllMocks();
  });

  it('offers sharing on every card, signed in or not', () => {
    renderCard();
    expect(screen.getByRole('button', { name: /share prediction/i })).toBeTruthy();
  });

  it('hands the fixture, the message and the deep link to the OS share sheet', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });

    renderCard();
    fireEvent.click(screen.getByRole('button', { name: /share prediction/i }));

    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    const payload = share.mock.calls[0][0];
    expect(payload.title).toBe('Feyenoord vs VVV-Venlo — ScoreHub');
    expect(payload.text).toContain('Pick: Feyenoord win @ 1.22');
    expect(payload.url).toContain('/predictions?');
    expect(payload.url).toContain('match=api-40838');
  });

  it('copies the link and confirms when there is no share sheet', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    renderCard();
    const button = screen.getByRole('button', { name: /share prediction/i });
    fireEvent.click(button);

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0][0]).toContain('match=api-40838');
    await waitFor(() =>
      expect(button.getAttribute('aria-label')).toBe('Prediction link copied')
    );
  });

  it('highlights and scrolls to the card a shared link points at', () => {
    // jsdom ships no scrollIntoView — the card may only call it when present.
    const scrollIntoView = vi.fn();
    (Element.prototype as unknown as { scrollIntoView: unknown }).scrollIntoView = scrollIntoView;

    renderCard({ highlighted: true });

    const card = screen.getByRole('article');
    expect(card.getAttribute('data-prediction-id')).toBe('api-40838');
    expect(card.className).toContain('ring-accent');
    expect(scrollIntoView).toHaveBeenCalledTimes(1);

    delete (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it('leaves ordinary cards unhighlighted', () => {
    renderCard();
    const card = screen.getByRole('article');
    expect(card.className).not.toContain('ring-accent');
  });

  it('shares a locked pick without revealing the selection', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });

    renderCard({ forceLocked: true });
    fireEvent.click(screen.getByRole('button', { name: /share prediction/i }));

    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    const payload = share.mock.calls[0][0];
    expect(payload.text).toContain('Pick locked until kick-off');
    expect(payload.text).not.toContain('Feyenoord win');
  });
});
