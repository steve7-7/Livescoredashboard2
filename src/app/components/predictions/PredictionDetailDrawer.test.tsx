import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Prediction } from '../../data/mockData';
import type { SecondOpinionView } from '../../hooks/useEspnSecondOpinion';

// The drawer reads nothing from auth, the saved store or the router — it is
// handed everything it renders. These mocks only keep the card's own imports
// from pulling a provider in when the drawer is rendered through it.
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

// The card's ESPN strip reads the network; the drawer is fed a fixture instead.
vi.mock('../../hooks/useEspnSecondOpinion', () => ({
  useEspnSecondOpinion: () => ({ status: 'unavailable', opinion: null }),
}));

const { PredictionDetailDrawer } = await import('./PredictionDetailDrawer');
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
  isPremium: false,
  rationale: 'Feyenoord have won their last six at home.',
};

const OPINION: SecondOpinionView = {
  home: 71,
  draw: 19,
  away: 10,
  source: 'predictor',
  favorite: 'home',
  outcome: 'home',
  agrees: true,
  pick: null,
} as unknown as SecondOpinionView;

function renderDrawer(props: Partial<React.ComponentProps<typeof PredictionDetailDrawer>> = {}) {
  return render(
    <PredictionDetailDrawer
      prediction={PREDICTION}
      locked={false}
      opinion={null}
      opinionStatus="unavailable"
      onClose={() => {}}
      onUpgrade={() => {}}
      {...props}
    />,
  );
}

describe('PredictionDetailDrawer', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('is a modal dialog named after the fixture', () => {
    renderDrawer();
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.textContent).toContain('Feyenoord');
    expect(dialog.textContent).toContain('VVV-Venlo');
    expect(dialog.textContent).toContain('Eredivisie');
  });

  it('shows the published pick, price and the confidence the card derived', () => {
    renderDrawer();
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Feyenoord win');
    expect(dialog.textContent).toContain('1.22');
    // 1.22 implies 82% (81.96 rounded) — the price, not a model claim.
    expect(dialog.textContent).toContain('82%');
    expect(dialog.textContent).toContain('54%');
    // 54 − 82 is 28 points below the market, which is a real gap, not noise.
    expect(dialog.textContent).toContain('-28 pts vs market');

    const meter = within(dialog).getByRole('meter', { name: 'Model confidence' });
    expect(meter.getAttribute('aria-valuenow')).toBe('54');
  });

  it('says nothing about an edge when the model is within noise of the price', () => {
    // 2.00 implies 50%; a 52% pick is 2 points away, under VALUE_EDGE_MIN.
    renderDrawer({ prediction: { ...PREDICTION, odds: '2.00', confidence: 52 } });
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).not.toContain('pts vs market');
    expect(dialog.textContent).toContain('within 5 points of the price');
  });

  it("renders ESPN's read and whether it backs the pick", () => {
    renderDrawer({ opinion: OPINION, opinionStatus: 'ready' });
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('ESPN Predictor');
    expect(dialog.textContent).toContain('71%');
    expect(dialog.textContent).toContain('Agrees with pick');
  });

  it('omits the ESPN block entirely when no read exists', () => {
    renderDrawer();
    expect(screen.getByRole('dialog').textContent).not.toContain('ESPN');
  });

  it('keeps a locked pick\u2019s selection out of the DOM', () => {
    renderDrawer({ locked: true });
    const dialog = screen.getByRole('dialog');
    // The published pick text must not leak, even in a hidden node.
    expect(document.body.textContent).not.toContain('Feyenoord win');
    expect(dialog.textContent).toContain('Selection locked until kick-off');
    expect(within(dialog).getByRole('button', { name: 'Unlock pick' })).toBeTruthy();
  });

  it('closes on Escape, on the close button and on the backdrop', () => {
    const onClose = vi.fn();
    renderDrawer({ onClose });

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Close match details' }));
    expect(onClose).toHaveBeenCalledTimes(2);

    const backdrop = screen.getByRole('dialog').firstElementChild as HTMLElement;
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('locks the page behind it and restores scrolling on close', () => {
    const { unmount } = renderDrawer();
    expect(document.body.style.overflow).toBe('hidden');
    unmount();
    expect(document.body.style.overflow).toBe('');
  });
});

describe('PredictionCard detail drawer', () => {
  afterEach(cleanup);

  it('opens the detail drawer in place instead of navigating away', async () => {
    render(<PredictionCard prediction={PREDICTION} onUpgrade={() => {}} />);

    expect(screen.queryByRole('dialog')).toBeNull();
    const button = screen.getByRole('button', { name: /view match details/i });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-haspopup')).toBe('dialog');

    fireEvent.click(button);

    // The drawer is a separate chunk, so it arrives a tick later.
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(screen.getByRole('button', { name: /view match details/i }).getAttribute('aria-expanded')).toBe(
      'true',
    );
    expect(screen.getByRole('dialog').textContent).toContain('Feyenoord win');

    fireEvent.click(screen.getByRole('button', { name: 'Close match details' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
