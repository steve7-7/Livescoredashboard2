import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { LiveMatch } from '@/app/data/sportsData';
import { MatchShareSection, buildMatchShareMeta } from './MatchShareSection';
import { shareLinks } from '@/app/services/shareKit';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  try {
    // @ts-expect-error – tests may attach a clipboard stub
    delete navigator.clipboard;
  } catch {
    /* non-configurable in some engines */
  }
});

function liveMatch(overrides: Partial<LiveMatch> = {}): LiveMatch {
  return {
    id: 700001,
    sport: 'soccer',
    league: 'Premier League',
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    homeScore: 2,
    awayScore: 1,
    time: 'FT',
    status: 'final',
    kickoffAt: '2026-10-10T15:00:00.000Z',
    venue: 'Emirates Stadium',
    homeColor: '#EF0107',
    awayColor: '#034694',
    homeAbbr: 'ARS',
    awayAbbr: 'CHE',
    espnEventId: '700001',
    espnLeagueSlug: 'soccer/eng.1',
    ...overrides,
  };
}

function renderSection(match: LiveMatch, demo?: boolean) {
  return render(
    <MemoryRouter>
      <MatchShareSection match={match} demo={demo} />
    </MemoryRouter>,
  );
}

describe('buildMatchShareMeta', () => {
  it('builds a finished-match card with the scoreline and full-time tag', () => {
    const meta = buildMatchShareMeta(liveMatch());
    expect(meta.card.kicker).toBe('Premier League');
    expect(meta.card.title).toBe('Arsenal  vs  Chelsea');
    expect(meta.card.middle).toBe('2 – 1');
    expect(meta.card.tag).toBe('Full time');
    expect(meta.card.sub).toContain('Emirates Stadium');
    expect(meta.title).toBe('Arsenal vs Chelsea — Premier League');
    expect(meta.filename).toBe('arsenal-vs-chelsea.png');
  });

  it('deep-links to the match on the current origin', () => {
    const meta = buildMatchShareMeta(liveMatch());
    expect(meta.url).toBe(`${window.location.origin}/match/700001`);
  });

  it('shows the live clock for in-play matches', () => {
    const meta = buildMatchShareMeta(liveMatch({ status: 'live', time: "67'" }));
    expect(meta.card.middle).toBe("2 – 1 · 67'");
    expect(meta.card.tag).toBe('Live');
  });

  it('shows the kickoff instead of a score before the match starts', () => {
    const meta = buildMatchShareMeta(
      liveMatch({ status: 'scheduled', time: '18:30', homeScore: 0, awayScore: 0 }),
    );
    expect(meta.card.middle).not.toContain('–');
    expect(meta.card.tag).not.toBe('Full time');
  });

  it('labels demo matches as sample data on the card', () => {
    const meta = buildMatchShareMeta(liveMatch(), { demo: true });
    expect(meta.card.tag).toBe('Full time · sample');
  });
});

describe('MatchShareSection', () => {
  it('renders the share card canvas and the button row', () => {
    renderSection(liveMatch());
    expect(screen.getByRole('heading', { level: 2, name: 'Share this match' })).toBeTruthy();
    const canvas = screen.getByRole('img', { name: /Share card for Arsenal vs Chelsea/ }) as HTMLCanvasElement;
    expect(canvas.width).toBe(1200);
    expect(canvas.height).toBe(630);
    expect(screen.getByRole('button', { name: /Share card/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Download PNG/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Copy link/ })).toBeTruthy();
  });

  it('wires the social links from the match URL and message', () => {
    renderSection(liveMatch());
    const meta = buildMatchShareMeta(liveMatch());
    const expected = shareLinks(meta.url, meta.text);
    expect(screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href')).toBe(expected.whatsapp);
    expect(screen.getByRole('link', { name: /X/ }).getAttribute('href')).toBe(expected.x);
    expect(screen.getByRole('link', { name: 'Telegram' }).getAttribute('href')).toBe(expected.telegram);
    expect(screen.getByRole('link', { name: 'Facebook' }).getAttribute('href')).toBe(expected.facebook);
    for (const link of screen.getAllByRole('link')) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toContain('noopener');
    }
  });

  it('copies the match link and confirms it', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderSection(liveMatch());

    fireEvent.click(screen.getByRole('button', { name: /Copy link/ }));
    await waitFor(() => {
      expect(screen.getByText('Link copied')).toBeTruthy();
    });
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/match/700001`);
  });

  it('reports copy failures instead of failing silently', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn(async () => Promise.reject(new Error('denied'))) },
      configurable: true,
    });
    // Block the execCommand fallback too so the failure path is honest.
    Object.defineProperty(document, 'execCommand', {
      value: vi.fn(() => false),
      configurable: true,
    });
    renderSection(liveMatch());

    fireEvent.click(screen.getByRole('button', { name: /Copy link/ }));
    await waitFor(() => {
      expect(screen.getByText(/Copy failed/)).toBeTruthy();
    });
  });

  it('reports a failed share attempt and points to the download', async () => {
    // The canvas cannot export a PNG here (toBlob reports failure), so
    // shareCard resolves 'failed' — the UI must say so instead of hanging.
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
      this: HTMLCanvasElement,
      cb: BlobCallback,
    ) {
      cb(null);
    });
    renderSection(liveMatch());
    fireEvent.click(screen.getByRole('button', { name: /Share card/ }));
    await waitFor(() => {
      expect(screen.getByText(/Sharing unavailable/)).toBeTruthy();
    });
  });
});
