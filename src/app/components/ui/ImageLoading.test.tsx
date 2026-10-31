import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Crest } from './Crest';
import { ImageWithFallback } from '../figma/ImageWithFallback';

afterEach(cleanup);

describe('native image loading', () => {
  it('defers and asynchronously decodes team crests', () => {
    render(<Crest src="/team.png" alt="Team crest" />);
    const img = screen.getByRole('img');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('decoding')).toBe('async');
    fireEvent.error(img);
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('lazily loads shared images and preserves the error fallback', () => {
    render(<ImageWithFallback src="/news.jpg" alt="Match news" />);
    expect(screen.getByRole('img').getAttribute('loading')).toBe('lazy');
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByAltText('Error loading image').getAttribute('data-original-url')).toBe('/news.jpg');
  });

  it('allows an above-the-fold caller to opt into eager loading', () => {
    render(<ImageWithFallback src="/hero.jpg" alt="Hero" loading="eager" decoding="sync" />);
    expect(screen.getByRole('img').getAttribute('loading')).toBe('eager');
    expect(screen.getByRole('img').getAttribute('decoding')).toBe('sync');
  });
});

describe('crest stability', () => {
  it('refuses a remote-initials placeholder and draws the badge instead', () => {
    const { container } = render(
      <Crest src="https://ui-avatars.com/api/?name=Arsenal" alt="Arsenal" fallback="ARS" />,
    );
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.querySelector('img[src*="ui-avatars"]')).toBeNull();
    expect(screen.getByText('ARS')).toBeTruthy();
  });

  it('keeps the last loaded crest when the prop momentarily disappears', () => {
    const { rerender, container } = render(<Crest src="/arsenal.png" alt="Arsenal" />);
    const img = screen.getByRole('img');
    fireEvent.load(img);

    // A polling refresh sends a row without artwork for one render.
    rerender(<Crest src={undefined} alt="Arsenal" />);
    const kept = container.querySelector('img');
    expect(kept?.getAttribute('src')).toBe('/arsenal.png');
  });

  it('upgrades to a better crest when one arrives', () => {
    const { rerender, container } = render(<Crest src="/arsenal-small.png" alt="Arsenal" />);
    fireEvent.load(screen.getByRole('img'));

    rerender(<Crest src="/arsenal.png" alt="Arsenal" />);
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/arsenal.png');
  });

  it('never carries a crest across to a different badge', () => {
    const { rerender, container } = render(<Crest src="/arsenal.png" alt="Arsenal" />);
    fireEvent.load(screen.getByRole('img'));

    // Same slot recycled for another fixture: Chelsea has no crest yet, so the
    // Arsenal badge must not linger.
    rerender(<Crest src={undefined} alt="Chelsea" fallback="CHE" />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('CHE')).toBeTruthy();
  });

  it('falls back to initials after a failed load, not to the placeholder', () => {
    const { container } = render(
      <Crest src="/broken.png" alt="Arsenal" fallback="ARS" bgColor="#e20520" />,
    );
    fireEvent.error(screen.getByRole('img'));
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('ARS')).toBeTruthy();
  });
});
