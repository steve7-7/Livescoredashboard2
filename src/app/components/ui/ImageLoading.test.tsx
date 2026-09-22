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
