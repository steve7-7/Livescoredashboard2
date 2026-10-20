import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { hubCoverage, hubYmd, loadPreviewsHub } from '@/app/services/previewsHub';
import type { HubMatch, HubResult } from '@/app/services/previewsHub';
import PreviewsPage from './PreviewsPage';

vi.mock('@/app/services/previewsHub', async () => {
  const actual = await vi.importActual<typeof import('@/app/services/previewsHub')>(
    '@/app/services/previewsHub',
  );
  return { ...actual, loadPreviewsHub: vi.fn() };
});

const loadMock = vi.mocked(loadPreviewsHub);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function hubMatch(overrides: Partial<HubMatch> = {}): HubMatch {
  return {
    id: '700001',
    slug: 'eng.1',
    code: 'EPL',
    leagueName: 'Premier League',
    date: '2026-10-10T15:00:00Z',
    t: new Date('2026-10-10T15:00:00Z').getTime(),
    home: { name: 'Arsenal', code: 'ARS', logo: '' },
    away: { name: 'Chelsea', code: 'CHE', logo: '' },
    hPos: 1,
    aPos: 4,
    score: 5,
    venue: 'Emirates Stadium',
    hs: null,
    as: null,
    ...overrides,
  };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/previews']}>
      <PreviewsPage />
    </MemoryRouter>,
  );
}

describe('PreviewsPage', () => {
  it('renders the three slates from the live hub result', async () => {
    const result: HubResult = {
      source: 'live',
      big: [hubMatch({ big: true })],
      reports: [hubMatch({ id: '700002', hs: 2, as: 1, hPos: 2, aPos: 5, score: 7 })],
      rest: [hubMatch({ id: '700003', hPos: null, aPos: null, score: 60, venue: '' })],
    };
    loadMock.mockResolvedValue(result);
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: /Previews & Reports/i })).toBeTruthy();
    // Section headings come through SectionHeading (h2).
    expect(await screen.findByText("This week's big matches")).toBeTruthy();
    expect(screen.getByText('Latest match reports')).toBeTruthy();
    expect(screen.getByText('More upcoming fixtures')).toBeTruthy();

    // Big-match badge; upcoming cards open the match preview.
    expect(screen.getByText('Big match')).toBeTruthy();
    const previewLinks = screen.getAllByRole('link', { name: /Read preview/i });
    expect(previewLinks).toHaveLength(2); // big + rest
    expect(previewLinks[0].getAttribute('href')).toBe(`/previews/eng.1/700001?date=${hubYmd('2026-10-10T15:00:00Z')}`);

    // Report card: FT scoreline, report link and YouTube highlights link.
    expect(screen.getByText('FT 2–1')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Read report/i }).getAttribute('href')).toBe('/match/700002');
    const highlights = screen.getByRole('link', { name: /Highlights/i });
    expect(highlights.getAttribute('href')).toContain('youtube.com/results?search_query=');
    expect(highlights.getAttribute('target')).toBe('_blank');
    expect(screen.getByText('1st vs 4th · Emirates Stadium')).toBeTruthy();

    // No demo banner on live data.
    expect(screen.queryByText(/sample matches/i)).toBeNull();
  });

  it('states real competition coverage and labels each card with country + competition', async () => {
    loadMock.mockResolvedValue({
      source: 'live',
      big: [hubMatch({ big: true, country: 'England' })],
      reports: [],
      rest: [],
    });
    renderPage();

    // The header counts the competitions the hub actually polls, not "top leagues".
    const { competitions, countries } = hubCoverage();
    expect(
      await screen.findByText(
        new RegExp(`${competitions} soccer competitions in ${countries} countries and regions`),
      ),
    ).toBeTruthy();
    // The card names the competition's country alongside its badge.
    expect(screen.getByText('England · Premier League')).toBeTruthy();
  });

  it('labels the demo fallback slate', async () => {
    loadMock.mockResolvedValue({
      source: 'demo',
      big: [hubMatch({ big: true })],
      reports: [],
      rest: [],
    });
    renderPage();

    expect(await screen.findByText(/sample matches/i)).toBeTruthy();
    expect(screen.getByText('No finished matches yet.')).toBeTruthy();
    expect(screen.getByText('No more upcoming fixtures right now.')).toBeTruthy();
  });

  it('shows the empty notes when the live slate has no rows', async () => {
    loadMock.mockResolvedValue({ source: 'live', big: [], reports: [], rest: [] });
    renderPage();

    expect(await screen.findByText('No big matches scheduled right now.')).toBeTruthy();
    expect(screen.getByText('No finished matches yet.')).toBeTruthy();
    expect(screen.getByText('No more upcoming fixtures right now.')).toBeTruthy();
  });

  it('offers a retry when the load fails', async () => {
    loadMock.mockRejectedValueOnce(new Error('boom'));
    loadMock.mockResolvedValue({ source: 'live', big: [], reports: [], rest: [] });
    renderPage();

    expect(await screen.findByText('Could not load previews and reports')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    await waitFor(() => {
      expect(screen.getByText('No big matches scheduled right now.')).toBeTruthy();
    });
    expect(loadMock).toHaveBeenCalledTimes(2);
  });
});
