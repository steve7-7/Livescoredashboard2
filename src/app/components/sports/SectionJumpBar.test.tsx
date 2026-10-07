import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SectionJumpBar } from './SectionJumpBar';

const TARGETS = [
  { id: 'landing-matches', label: 'Matches' },
  { id: 'landing-news', label: 'News' },
];

/** The landing page renders these sections with tabIndex={-1} and an anchor id. */
function appendSection(id: string): HTMLElement {
  const section = document.createElement('section');
  section.id = id;
  section.tabIndex = -1;
  document.body.appendChild(section);
  return section;
}

afterEach(() => {
  cleanup();
  document.querySelectorAll('#landing-matches, #landing-news').forEach((el) => el.remove());
  delete (window as { matchMedia?: unknown }).matchMedia;
  vi.restoreAllMocks();
});

describe('SectionJumpBar', () => {
  it('renders one chip per section', () => {
    render(<SectionJumpBar targets={TARGETS} />);
    const nav = screen.getByRole('navigation', { name: 'Jump to section' });
    expect(nav.querySelectorAll('button')).toHaveLength(2);
    expect(screen.getByRole('button', { name: /Matches/ })).toBeDefined();
  });

  it('scrolls to the section and moves focus there', () => {
    const news = appendSection('landing-news');
    const scrollIntoView = vi.fn();
    news.scrollIntoView = scrollIntoView;

    render(<SectionJumpBar targets={TARGETS} />);
    fireEvent.click(screen.getByRole('button', { name: /News/ }));

    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    // Keyboard and screen-reader users land in the section, not back at the top.
    expect(document.activeElement).toBe(news);
  });

  it('honours prefers-reduced-motion', () => {
    const matches = appendSection('landing-matches');
    const scrollIntoView = vi.fn();
    matches.scrollIntoView = scrollIntoView;
    (window as { matchMedia?: unknown }).matchMedia = vi.fn().mockReturnValue({ matches: true });

    render(<SectionJumpBar targets={TARGETS} />);
    fireEvent.click(screen.getByRole('button', { name: /Matches/ }));

    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' });
  });

  it('does nothing when the target is not on the page', () => {
    render(<SectionJumpBar targets={[{ id: 'missing-section', label: 'Missing' }]} />);
    expect(() => fireEvent.click(screen.getByRole('button', { name: 'Missing' }))).not.toThrow();
  });

  it('renders nothing without targets', () => {
    const { container } = render(<SectionJumpBar targets={[]} />);
    expect(container.firstChild).toBeNull();
  });
});
