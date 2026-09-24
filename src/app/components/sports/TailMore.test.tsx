import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import TailMore from './TailMore';

// Drive the phone/desktop switch from the test; keep the real
// safeScrollIntoView so the jump path is exercised, not stubbed.
const sizeState = vi.hoisted(() => ({ compact: true }));
vi.mock('@/app/hooks/useIsCompact', async () => {
  const actual = await vi.importActual<typeof import('@/app/hooks/useIsCompact')>(
    '@/app/hooks/useIsCompact'
  );
  return { ...actual, useIsCompact: () => sizeState.compact };
});

afterEach(() => {
  cleanup();
  sizeState.compact = true;
});

function renderTail(props: Partial<React.ComponentProps<typeof TailMore>> = {}) {
  const onExpand = vi.fn();
  const onCollapse = vi.fn();
  const onJumped = vi.fn();
  const utils = render(
    <TailMore
      open={false}
      pendingJump={null}
      onExpand={onExpand}
      onCollapse={onCollapse}
      onJumped={onJumped}
      {...props}
    >
      <div data-testid="tail-child">tail content</div>
    </TailMore>
  );
  return { onExpand, onCollapse, onJumped, ...utils };
}

describe('TailMore (mobile)', () => {
  it('collapses the tail behind a summary card and mounts nothing below', () => {
    renderTail();
    expect(screen.getByText('More on ScoreHub')).toBeTruthy();
    expect(screen.getByText('Show everything')).toBeTruthy();
    // Collapsed really means not rendered — lazy sections never fetch.
    expect(screen.queryByTestId('tail-child')).toBeNull();
  });

  it('the three shortcuts expand with their section id, plain expand otherwise', () => {
    const { onExpand } = renderTail();
    fireEvent.click(screen.getByRole('button', { name: /Standings/ }));
    expect(onExpand).toHaveBeenCalledWith('standings');
    fireEvent.click(screen.getByRole('button', { name: /News feeds/ }));
    expect(onExpand).toHaveBeenCalledWith('news');
    fireEvent.click(screen.getByRole('button', { name: /Popular leagues/ }));
    expect(onExpand).toHaveBeenCalledWith('popular-leagues');
    fireEvent.click(screen.getByTestId('tail-show-all'));
    expect(onExpand).toHaveBeenLastCalledWith();
    expect(onExpand).toHaveBeenCalledTimes(4);
  });

  it('renders children with a collapse control when open', () => {
    const { onCollapse } = renderTail({ open: true });
    expect(screen.getByTestId('tail-child')).toBeTruthy();
    expect(screen.queryByText('Show everything')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse' }));
    expect(onCollapse).toHaveBeenCalled();
  });

  it('a pending jump scrolls to the mounted target and clears itself', () => {
    const marker = document.createElement('div');
    marker.id = 'standings';
    // jsdom has no scrollIntoView; give it one to observe the call.
    const spy = vi.fn();
    marker.scrollIntoView = spy;
    document.body.appendChild(marker);
    try {
      const { onJumped } = renderTail({ open: true, pendingJump: 'standings' });
      expect(spy).toHaveBeenCalled();
      expect(onJumped).toHaveBeenCalled();
    } finally {
      marker.remove();
    }
  });

  it('desktop renders the tail straight through — no summary, no state', () => {
    sizeState.compact = false;
    renderTail(); // open=false must not matter here
    expect(screen.getByTestId('tail-child')).toBeTruthy();
    expect(screen.queryByText('More on ScoreHub')).toBeNull();
  });
});
