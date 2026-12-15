import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { LeagueLogo, feedLeagueLogo } from './LeagueLogo';
import { POPULAR_LEAGUES } from '@/app/data/popularLeagues';
import type { LiveMatch } from '@/app/data/sportsData';
import { crestImageUrl } from '@/app/services/teamCrest';

afterEach(cleanup);

describe('league logos', () => {
  it('provides a logo for every popular league and reserves image space', () => {
    for (const league of POPULAR_LEAGUES) {
      expect(league.logo).toMatch(/^(https:\/\/|\/league-logos\/)/);
      const { container, unmount } = render(<LeagueLogo league={league} />);
      const image = container.querySelector('img')!;
      // ESPN marks are painted through the CDN resizer; anything else is untouched.
      expect(image.getAttribute('src')).toBe(crestImageUrl(league.logo, 28));
      expect(image.getAttribute('loading')).toBe('lazy');
      expect(image.getAttribute('alt')).toBe('');
      expect(image.getAttribute('width')).toBe('20');
      unmount();
    }
  });

  it('tries a feed logo after a failed static mark, then falls back to initials', () => {
    const league = POPULAR_LEAGUES[0];
    const { container, rerender } = render(<LeagueLogo league={league} feedLogo="https://example.com/nfl.png" />);
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')?.getAttribute('src')).toBe('https://example.com/nfl.png');
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('NFL');
    rerender(<LeagueLogo league={league} feedLogo="https://example.com/nfl-new.png" />);
    expect(container.querySelector('img')?.getAttribute('src')).toBe('https://example.com/nfl-new.png');
  });

  it('finds provider backups by exact competition slug', () => {
    const partial = { espnLeagueSlug: 'football/nfl', leagueLogo: 'https://example.com/nfl.png' } as LiveMatch;
    expect(feedLeagueLogo(POPULAR_LEAGUES[0], [partial])).toBe(partial.leagueLogo);
    expect(feedLeagueLogo(POPULAR_LEAGUES[1], [partial])).toBeUndefined();
  });
});
