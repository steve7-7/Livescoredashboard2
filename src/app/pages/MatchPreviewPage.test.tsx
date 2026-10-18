import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { loadMatchPreview, buildPreviewModel, toPreviewEvent, parsePreviewTable, type MatchPreviewLoad } from '@/app/services/matchPreview';
import { MatchPreviewPage } from './MatchPreviewPage';

vi.mock('@/app/services/matchPreview', async () => {
  const actual = await vi.importActual<typeof import('@/app/services/matchPreview')>('@/app/services/matchPreview');
  return { ...actual, loadMatchPreview: vi.fn() };
});

// The share card paints on a canvas, which jsdom does not implement.
vi.mock('@/app/services/shareKit', async () => {
  const actual = await vi.importActual<typeof import('@/app/services/shareKit')>('@/app/services/shareKit');
  return { ...actual, drawShareCard: vi.fn(() => false) };
});

const loadMock = vi.mocked(loadMatchPreview);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function espnEvent(state: 'pre' | 'in' | 'post' = 'pre') {
  return {
    id: '700001',
    date: '2026-10-17T14:00:00Z',
    status: { type: { state, completed: state === 'post' } },
    competitions: [
      {
        venue: { fullName: 'Emirates Stadium', address: { city: 'London' } },
        competitors: [
          {
            homeAway: 'home',
            score: state === 'pre' ? '' : '1',
            team: { displayName: 'Arsenal', abbreviation: 'ARS' },
            leaders: [{ name: 'goals', leaders: [{ athlete: { displayName: 'Bukayo Saka' }, displayValue: '9' }] }],
          },
          {
            homeAway: 'away',
            score: state === 'pre' ? '' : '0',
            team: { displayName: 'Chelsea', abbreviation: 'CHE' },
            leaders: [],
          },
        ],
      },
    ],
  };
}

function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/previews/:league/:eventId" element={<MatchPreviewPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

function previewLoad(): MatchPreviewLoad {
  const event = toPreviewEvent(espnEvent('pre'))!;
  const table = parsePreviewTable({
    children: [
      {
        standings: {
          entries: [
            { team: { displayName: 'Arsenal', abbreviation: 'ARS' }, stats: [{ name: 'rank', value: 1 }, { name: 'points', value: 20 }] },
            { team: { displayName: 'Chelsea', abbreviation: 'CHE' }, stats: [{ name: 'rank', value: 4 }, { name: 'points', value: 15 }] },
          ],
        },
      },
    ],
  });
  const model = buildPreviewModel({ slug: 'eng.1', id: '700001', leagueName: 'Premier League', event, table, formEvents: [] });
  return { kind: 'preview', event, leagueName: 'Premier League', model };
}

describe('MatchPreviewPage', () => {
  it('renders the preview, verdict and share section for a fixture still to play', async () => {
    const load = previewLoad();
    loadMock.mockResolvedValue(load);
    renderAt('/previews/eng.1/700001?date=20261017');

    const headline = load.kind === 'preview' ? load.model.headline : '';
    expect(await screen.findByRole('heading', { level: 1, name: headline })).toBeTruthy();
    expect(loadMock).toHaveBeenCalledWith('eng.1', '700001', '20261017');

    const pick = load.kind === 'preview' ? load.model.verdict.pick : '';
    expect(screen.getByText(pick)).toBeTruthy();
    expect(screen.getByText('Premier League')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Match Centre/i }).getAttribute('href')).toBe('/match/700001');
    expect(screen.getByRole('region', { name: /Share this preview/i })).toBeTruthy();
    expect(screen.getByRole('table')).toBeTruthy();
  });

  it('shows the result view instead of a preview once the fixture has started', async () => {
    const event = toPreviewEvent(espnEvent('in'))!;
    loadMock.mockResolvedValue({ kind: 'result', event, leagueName: 'Premier League' });
    renderAt('/previews/eng.1/700001');

    expect(await screen.findByRole('heading', { level: 1, name: /Arsenal 1 – 0 Chelsea/ })).toBeTruthy();
    expect(screen.getByText(/This match is underway/)).toBeTruthy();
    expect(screen.queryByRole('region', { name: /Share this preview/i })).toBeNull();
  });

  it('labels sample fixtures and does not query the feed for them', async () => {
    renderAt('/previews/eng.1/demo-psg-lil');

    expect(await screen.findByText(/sample fixture/i)).toBeTruthy();
    expect(loadMock).not.toHaveBeenCalled();
  });

  it('offers a retry when the fixture cannot be loaded', async () => {
    loadMock.mockResolvedValueOnce({ kind: 'missing' }).mockResolvedValueOnce(previewLoad());
    renderAt('/previews/eng.1/700001');

    expect(await screen.findByText('Could not load this match preview')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));

    await waitFor(() => expect(loadMock).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('region', { name: /Share this preview/i })).toBeTruthy();
  });
});
