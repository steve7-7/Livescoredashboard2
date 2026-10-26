// Match artwork, and the play card that carries it.
//
// The rule these tests protect: a card must never depend on the provider
// supplying a photo. Neither API does reliably — V2 has no image field at all,
// and V1's `poster` is often the empty string — so the composed plate (crests
// plus the competition) is the normal path, not the fallback.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MatchArtwork } from './MatchArtwork';
import { PlayCard } from './PlayCard';
import type { SportSrcMatch } from '@/app/services/sportSrcStreams';

function match(overrides: Partial<SportSrcMatch> = {}): SportSrcMatch {
  return {
    id: 'river-plate-racing-club-1',
    kind: 'fixture',
    source: 'v2',
    sport: 'football',
    title: 'River Plate vs Racing Club',
    homeTeam: 'River Plate',
    awayTeam: 'Racing Club',
    homeBadge: 'https://img.sportsrc.org/riv.png',
    awayBadge: 'https://img.sportsrc.org/rac.png',
    league: { name: 'Liga Profesional Argentina', country: 'Argentina', logo: 'https://img.sportsrc.org/lpf.png' },
    status: 'live',
    statusDetail: '2nd half',
    homeScore: 1,
    awayScore: 0,
    startsAt: Date.now() - 600_000,
    popular: false,
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
});

describe('MatchArtwork', () => {
  it('composes a plate from the crests when there is no poster', () => {
    const { container } = render(<MatchArtwork match={match()} variant="hero" />);

    // Both crests, no photograph.
    expect(container.querySelectorAll('img')).toHaveLength(3); // 2 crests + league watermark
    expect(container.querySelector('img[src*="riv.png"]')).toBeTruthy();
    expect(container.querySelector('img[src*="rac.png"]')).toBeTruthy();
  });

  it('shows the score once there is one', () => {
    // Rendered as a single unit — "1-0" — rather than three loose digits, so
    // the assertion is on the scoreline, not on any occurrence of "1".
    const { container } = render(<MatchArtwork match={match()} variant="hero" />);

    expect(container.textContent).toContain('1-0');
  });

  it('says VS — not 0-0 — for a fixture that has not started', () => {
    const upcoming = match({ status: 'upcoming', homeScore: undefined, awayScore: undefined });
    render(<MatchArtwork match={upcoming} variant="hero" />);

    expect(screen.getByText(/vs/i)).toBeTruthy();
  });

  it('uses the provider’s poster as the backdrop when one exists', () => {
    const { container } = render(
      <MatchArtwork match={match({ poster: 'https://sportsrc.org/img/poster.webp' })} variant="card" />,
    );

    expect(container.querySelector('img[src*="poster.webp"]')).toBeTruthy();
  });

  it('drops back to the composed plate when the poster fails to load', () => {
    const { container } = render(
      <MatchArtwork match={match({ poster: 'https://sportsrc.org/img/gone.webp' })} variant="card" />,
    );

    const img = container.querySelector('img[src*="gone.webp"]') as HTMLImageElement;
    fireEvent.error(img);

    // The photograph is gone; the crests are not.
    expect(container.querySelector('img[src*="gone.webp"]')).toBeNull();
    expect(container.querySelector('img[src*="riv.png"]')).toBeTruthy();
  });

  it('renders a channel without inventing two teams', () => {
    const channel = match({
      kind: 'channel',
      homeTeam: undefined,
      awayTeam: undefined,
      homeBadge: undefined,
      awayBadge: undefined,
      title: 'Sky Sports Golf',
      league: { name: 'Broadcasts' },
    });

    const { container } = render(<MatchArtwork match={channel} variant="thumb" />);

    // A television, not an empty crest pair.
    expect(container.querySelectorAll('img')).toHaveLength(0);
  });

  it('keeps the artwork out of the accessibility tree', () => {
    const { container } = render(<MatchArtwork match={match()} variant="hero" />);

    container.querySelectorAll('img').forEach((img) => {
      expect(img.getAttribute('alt')).toBe('');
      expect(img.getAttribute('aria-hidden')).toBe('true');
    });
  });
});

describe('PlayCard', () => {
  it('is one button with a play affordance and the fixture in its name', () => {
    render(<PlayCard match={match()} selected={false} onSelect={() => {}} />);

    const card = screen.getByRole('button');
    expect(card.getAttribute('aria-label')).toContain('River Plate vs Racing Club');
    expect(card.getAttribute('aria-label')).toContain('live now');
    expect(card.getAttribute('aria-pressed')).toBe('false');
  });

  it('reports selection to assistive tech', () => {
    render(<PlayCard match={match()} selected onSelect={() => {}} />);

    expect(screen.getByRole('button').getAttribute('aria-pressed')).toBe('true');
  });

  it('calls back when clicked', () => {
    const onSelect = vi.fn();
    render(<PlayCard match={match()} selected={false} onSelect={onSelect} />);

    fireEvent.click(screen.getByRole('button'));

    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('shows the provider’s own live status rather than a guessed minute', () => {
    render(<PlayCard match={match({ statusDetail: '2nd half' })} selected={false} onSelect={() => {}} />);

    expect(screen.getByText('2nd half')).toBeTruthy();
  });

  it('labels an upcoming fixture with its kick-off', () => {
    render(
      <PlayCard
        match={match({ status: 'upcoming', homeScore: undefined, awayScore: undefined, statusDetail: 'Not started' })}
        selected={false}
        onSelect={() => {}}
      />,
    );

    expect(screen.getByRole('button').getAttribute('aria-label')).toMatch(/upcoming|not started/i);
    expect(screen.queryByText(/2nd half/i)).toBeNull();
  });

  it('shows both sides as text under the artwork', () => {
    render(<PlayCard match={match()} selected={false} onSelect={() => {}} />);

    expect(screen.getByText('River Plate')).toBeTruthy();
    expect(screen.getByText('Racing Club')).toBeTruthy();
  });
});
