// Match artwork, and the play card that carries it.
//
// The rule these tests protect: a card must never depend on the provider
// supplying a photo. Neither API does reliably — V2 has no image field at all,
// and V1's `poster` is often the empty string — so the composed plate (crests
// plus the competition) is the normal path, not the fallback.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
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

describe('MatchArtwork — team tints', () => {
  const tintOf = (container: HTMLElement) => {
    const plate = container.querySelector('[data-tint-home]') as HTMLElement | null;
    return plate
      ? { home: plate.getAttribute('data-tint-home'), away: plate.getAttribute('data-tint-away') }
      : null;
  };

  it('paints both halves, each from its own team', () => {
    const { container } = render(<MatchArtwork match={match()} variant="hero" />);
    const tints = tintOf(container);

    expect(tints).not.toBeNull();
    expect(tints!.home).not.toBe(tints!.away);
  });

  it('gives the same team the same tint every time it is drawn', () => {
    // Two renders, as the page would do on a refresh.
    const first = render(<MatchArtwork match={match()} variant="card" />);
    const firstTints = tintOf(first.container);
    first.unmount();

    const second = render(<MatchArtwork match={match()} variant="card" />);
    expect(tintOf(second.container)).toEqual(firstTints);
  });

  it('is unchanged by the fixture id, so a rematch keeps its colours', () => {
    const a = render(<MatchArtwork match={match({ id: 'one' })} variant="card" />);
    const b = render(<MatchArtwork match={match({ id: 'two' })} variant="card" />);

    expect(tintOf(a.container)).toEqual(tintOf(b.container));
  });

  it('follows a real provider colour when one is supplied', () => {
    const { container } = render(
      <MatchArtwork
        match={match({ homeColor: '#0000ff', awayColor: '#ff0000' })}
        variant="hero"
      />,
    );

    expect(tintOf(container)).toEqual({ home: '240', away: '0' });
  });

  it('ignores a grey provider colour rather than painting the side red', () => {
    const plain = render(<MatchArtwork match={match()} variant="hero" />);
    const withGrey = render(
      <MatchArtwork match={match({ homeColor: '#808080' })} variant="hero" />,
    );

    expect(tintOf(withGrey.container)!.home).toBe(tintOf(plain.container)!.home);
  });

  it('leaves a channel on the neutral accent plate — it has no two sides', () => {
    const channel = match({
      kind: 'channel',
      homeTeam: undefined,
      awayTeam: undefined,
      title: 'Sky Sports Golf',
      league: { name: 'Broadcasts' },
    });
    const { container } = render(<MatchArtwork match={channel} variant="card" />);

    expect(tintOf(container)).toBeNull();
  });

  it('does not tint over a real poster — the photograph is the artwork', () => {
    const { container } = render(
      <MatchArtwork match={match({ poster: 'https://sportsrc.org/p.webp' })} variant="card" />,
    );

    expect(tintOf(container)).toBeNull();
    expect(container.querySelector('img[src*="p.webp"]')).toBeTruthy();
  });

  it('keeps the tint out of the accessibility tree', () => {
    const { container } = render(<MatchArtwork match={match()} variant="hero" />);
    const plate = container.querySelector('[data-tint-home]') as HTMLElement;

    expect(plate.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('PlayCard', () => {
  // A card is a link now: a broadcast has its own page, so the card carries a
  // real href — middle-click, open in new tab and sharing all work.
  function renderCard(overrides: Partial<SportSrcMatch> = {}) {
    return render(
      <MemoryRouter>
        <PlayCard match={match(overrides)} />
      </MemoryRouter>,
    );
  }

  it('is one link to the match page with the fixture in its name', () => {
    renderCard();

    const card = screen.getByRole('link');
    expect(card.getAttribute('aria-label')).toContain('River Plate vs Racing Club');
    expect(card.getAttribute('aria-label')).toContain('live now');
    expect(card.getAttribute('href')).toBe(
      '/broadcasts/v2/football/river-plate-racing-club-1',
    );
  });

  it('encodes the source and sport so a cold link can fetch without a listing', () => {
    render(
      <MemoryRouter>
        <PlayCard
          match={match({ source: 'v1', sport: 'american-football', id: 'a b/c' })}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link').getAttribute('href')).toBe(
      '/broadcasts/v1/american-football/a%20b%2Fc',
    );
  });

  it('shows the provider’s own live status rather than a guessed minute', () => {
    renderCard({ statusDetail: '2nd half' });

    expect(screen.getByText('2nd half')).toBeTruthy();
  });

  it('labels an upcoming fixture with its kick-off', () => {
    renderCard({
      status: 'upcoming',
      homeScore: undefined,
      awayScore: undefined,
      statusDetail: 'Not started',
    });

    expect(screen.getByRole('link').getAttribute('aria-label')).toMatch(/upcoming|not started/i);
    expect(screen.queryByText(/2nd half/i)).toBeNull();
  });

  it('shows both sides as text under the artwork', () => {
    renderCard();

    expect(screen.getByText('River Plate')).toBeTruthy();
    expect(screen.getByText('Racing Club')).toBeTruthy();
  });

  it('can draw the same card decoratively, without a second link or name', () => {
    // The marquee repeats its list to make the loop seamless. That repeat is
    // decoration: a screen reader must not hear every broadcast twice, and the
    // keyboard must not tab through it.
    const { container } = render(
      <MemoryRouter>
        <PlayCard match={match()} decorative />
      </MemoryRouter>,
    );

    expect(screen.queryByRole('link')).toBeNull();
    const copy = container.firstElementChild as HTMLElement;
    expect(copy.getAttribute('aria-hidden')).toBe('true');
    // Still the same visible card.
    expect(copy.textContent).toContain('River Plate');
    expect(copy.querySelector('[data-tint-home]')).not.toBeNull();
  });
});

it('tries a new thumbnail after a previous poster failed',()=>{
 const first=match({poster:'https://sportsrc.org/failed-poster.webp'});
 const {container,rerender}=render(<MatchArtwork match={first}/>);
 fireEvent.error(container.querySelector('img[src*="failed-poster.webp"]')!);
 expect(container.querySelector('img[src*="failed-poster.webp"]')).toBeNull();
 rerender(<MatchArtwork match={{...first,poster:'https://sportsrc.org/new-poster.webp'}}/>);
 expect(container.querySelector('img[src*="new-poster.webp"]')).toBeTruthy();
});

it('adds sport identity and metadata without changing the artwork aspect or adding a grid player',()=>{
 const game=match({source:'v1',sport:'american-football',league:{name:'Example competition'},statusDetail:'Live'});
 const {container}=render(<MemoryRouter><PlayCard match={game}/></MemoryRouter>);
 expect(screen.getByText('American Football')).toBeTruthy();expect(screen.getByTitle(/Example competition ·/)).toBeTruthy();
 expect(container.querySelector('.aspect-\\[16\\/9\\]')).toBeTruthy();expect(container.querySelector('iframe')).toBeNull();expect(container.querySelector('video')).toBeNull();
 expect(screen.getByTitle(game.homeTeam!)).toBeTruthy();expect(screen.getByTitle(game.awayTeam!)).toBeTruthy();
});
it('does not print the placeholder league or duplicate a grouped competition',()=>{
 const {rerender}=render(<MemoryRouter><PlayCard match={match({league:{name:'Broadcasts'}})}/></MemoryRouter>);
 expect(screen.queryByText('Broadcasts')).toBeNull();
 rerender(<MemoryRouter><PlayCard match={match()} showLeague={false}/></MemoryRouter>);
 expect(screen.queryByText(/Liga Profesional Argentina/)).toBeNull();expect(screen.getByText('Football')).toBeTruthy();
});
it('labels finished cards as ended and preserves one navigable card',()=>{
 render(<MemoryRouter><PlayCard match={match({status:'finished',statusDetail:'FT'})}/></MemoryRouter>);
 expect(screen.getByText('Ended')).toBeTruthy();expect(screen.getAllByRole('link')).toHaveLength(1);
});

describe('PlayCard — locked competitions (V3.5)', () => {
  function renderCard(overrides: Partial<SportSrcMatch> = {}) {
    return render(
      <MemoryRouter>
        <PlayCard match={match(overrides)} />
      </MemoryRouter>,
    );
  }

  it('keeps the fixture and score but marks a locked league unavailable instead of promising a play button', () => {
    renderCard({ league: { name: 'Jamaica Premier League', country: 'Jamaica', locked: true } });

    const card = screen.getByRole('link');
    // Still one link to the fixture's own page — nothing disappears.
    expect(card.getAttribute('href')).toBe('/broadcasts/v2/football/river-plate-racing-club-1');
    expect(card.getAttribute('aria-label')).toContain('River Plate vs Racing Club');
    expect(card.getAttribute('aria-label')).toContain('not available on current plan');
    expect(card.getAttribute('data-locked')).toBe('');
    // The play glyph is replaced by a Locked badge; the score stays on the art.
    expect(card.textContent).toContain('Locked');
    // The score is still drawn on the artwork (per-digit spans) and in the label.
    expect(card.textContent).toMatch(/1\s*-\s*0/);
    expect(card.getAttribute('aria-label')).toContain('1 to 0');
  });

  it('leaves an unlocked card exactly as it was', () => {
    renderCard();

    const card = screen.getByRole('link');
    expect(card.getAttribute('aria-label')).not.toMatch(/not available/i);
    expect(card.hasAttribute('data-locked')).toBe(false);
    expect(card.textContent).not.toContain('Locked');
  });
});
