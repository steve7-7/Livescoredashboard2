import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import MobileJumpBar from './MobileJumpBar';

afterEach(cleanup);

describe('MobileJumpBar', () => {
  it('offers the four thumb-reach sections', () => {
    render(<MobileJumpBar onJump={() => undefined} />);
    const nav = screen.getByRole('navigation', { name: 'Jump to section' });
    expect(nav).toBeTruthy();
    for (const label of ['Scores', 'Standings', 'News', 'Highlights']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }
  });

  it('reports the target id for every segment', () => {
    const onJump = vi.fn();
    render(<MobileJumpBar onJump={onJump} />);
    fireEvent.click(screen.getByRole('button', { name: 'Scores' }));
    fireEvent.click(screen.getByRole('button', { name: 'Standings' }));
    fireEvent.click(screen.getByRole('button', { name: 'News' }));
    fireEvent.click(screen.getByRole('button', { name: 'Highlights' }));
    expect(onJump.mock.calls.map(([id]) => id)).toEqual([
      'live-scores',
      'standings',
      'news',
      'highlights',
    ]);
  });
});
