import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { fetchEspnSecondOpinion } from '../services/espnSecondOpinion';
import { useEspnSecondOpinion, type SecondOpinionInput } from './useEspnSecondOpinion';

vi.mock('../services/espnSecondOpinion', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/espnSecondOpinion')>();
  return { ...actual, fetchEspnSecondOpinion: vi.fn() };
});

const fetchMock = vi.mocked(fetchEspnSecondOpinion);

const SOON = new Date(Date.now() + 3 * 3_600_000).toISOString();

function upcoming(overrides: Partial<SecondOpinionInput> = {}): SecondOpinionInput {
  return {
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    league: 'Premier League',
    date: SOON,
    prediction: 'Arsenal win',
    pickCode: '1',
    ...overrides,
  };
}

function Probe({ input, enabled }: { input: SecondOpinionInput | null; enabled?: boolean }) {
  const { status, opinion } = useEspnSecondOpinion(input, { enabled });
  return (
    <div
      data-testid="probe"
      data-status={status}
      data-favorite={opinion?.favorite ?? ''}
      data-outcome={opinion?.outcome ?? ''}
      data-agrees={opinion?.agrees == null ? '' : String(opinion.agrees)}
      data-source={opinion?.source ?? ''}
    >
      {opinion ? `${opinion.home}/${opinion.draw}/${opinion.away}` : 'none'}
    </div>
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('useEspnSecondOpinion', () => {
  it('resolves the opinion and compares it with the pick', async () => {
    fetchMock.mockResolvedValue({ home: 58, draw: 22, away: 20, favorite: 'home', source: 'predictor', eventId: '1' });
    render(<Probe input={upcoming()} />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.status).toBe('ready'));
    expect(probe.textContent).toBe('58/22/20');
    expect(probe.dataset.agrees).toBe('true');
    expect(probe.dataset.source).toBe('predictor');
    expect(fetchMock).toHaveBeenCalledWith({
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      league: 'Premier League',
      date: SOON,
    });
  });

  it('reports disagreement when ESPN favours the other side', async () => {
    fetchMock.mockResolvedValue({ home: 25, draw: 25, away: 50, favorite: 'away', source: 'probabilities', eventId: '1' });
    render(<Probe input={upcoming()} />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.status).toBe('ready'));
    expect(probe.dataset.agrees).toBe('false');
  });

  it('leaves agreement blank for multi-outcome markets', async () => {
    fetchMock.mockResolvedValue({ home: 58, draw: 22, away: 20, favorite: 'home', source: 'predictor', eventId: '1' });
    render(<Probe input={upcoming({ pickCode: '1X', prediction: 'Arsenal or draw' })} />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.status).toBe('ready'));
    expect(probe.dataset.outcome).toBe('');
    expect(probe.dataset.agrees).toBe('');
  });

  it('is unavailable without fetching when disabled, finished, or out of window', async () => {
    fetchMock.mockResolvedValue({ home: 58, draw: 22, away: 20, favorite: 'home', source: 'predictor', eventId: '1' });
    const cases: { label: string; input: SecondOpinionInput | null; enabled?: boolean }[] = [
      { label: 'disabled', input: upcoming(), enabled: false },
      { label: 'null input', input: null },
      { label: 'finished by result', input: upcoming({ result: '2-1' }) },
      { label: 'finished by status', input: upcoming({ status: 'won' }) },
      { label: 'kicked off', input: upcoming({ date: new Date(Date.now() - 3_600_000).toISOString() }) },
      { label: 'too far out', input: upcoming({ date: new Date(Date.now() + 10 * 86_400_000).toISOString() }) },
      { label: 'bad date', input: upcoming({ date: 'not-a-date' }) },
    ];
    for (const { label, input, enabled } of cases) {
      const { unmount } = render(<Probe input={input} enabled={enabled} />);
      const probe = await screen.findByTestId('probe');
      await waitFor(() => expect(probe.dataset.status, label).toBe('unavailable'));
      expect(probe.textContent, label).toBe('none');
      unmount();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is unavailable when ESPN has no read', async () => {
    fetchMock.mockResolvedValue(null);
    render(<Probe input={upcoming()} />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.status).toBe('unavailable'));
    expect(probe.textContent).toBe('none');
  });
});
