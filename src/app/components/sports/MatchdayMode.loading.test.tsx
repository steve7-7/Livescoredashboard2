import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MatchdayMode } from './MatchdayMode';

const state = vi.hoisted(() => ({ fail: false, pending: new Promise<never>(() => {}) }));
vi.mock('./MatchdayBoard', () => ({ default: () => {
  if (state.fail) throw new Error('Optional board could not load');
  throw state.pending;
} }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); state.fail = false; });

const mount = () => render(<MatchdayMode matches={[]} filteredMatches={[]} pins={[]} onOpenMatch={vi.fn()} />);

describe('on-demand Matchday loading', () => {
  it('keeps the title and exit usable while optional content is loading', async () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Matchday mode' }));
    expect(await screen.findByText('Loading Matchday board…')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Matchday board' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Exit matchday' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Matchday mode' })).toBeTruthy();
  });
  it('isolates an optional-content failure without trapping the user', async () => {
    state.fail = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Matchday mode' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Exit matchday' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
