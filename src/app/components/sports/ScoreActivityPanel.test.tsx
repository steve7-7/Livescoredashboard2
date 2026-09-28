import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StrictMode } from 'react';
import type { LiveMatch } from '@/app/data/sportsData';
import { ScoreActivityPanel } from './ScoreActivityPanel';

const match: LiveMatch = { id: 1, sport: 'soccer', league: 'Premier League', homeTeam: 'Arsenal', awayTeam: 'Chelsea',
  homeScore: 0, awayScore: 0, status: 'live', time: "20'", homeColor: '#fff', awayColor: '#000', homeAbbr: 'ARS', awayAbbr: 'CHE' };
afterEach(cleanup);

describe('activity drawer', () => {
  it('tracks unread changes, marks them read on open, clears history and restores trigger focus', async () => {
    const view = (score: number) => <StrictMode><ScoreActivityPanel matches={[{ ...match, homeScore: score }]} source="espn-live" scope="all" /></StrictMode>;
    const { rerender } = render(view(0));
    expect(screen.queryByLabelText(/unread update/)).toBeNull();
    rerender(view(1));
    expect(screen.getByLabelText('1 unread update')).toBeTruthy();
    const trigger = screen.getByRole('button', { name: /What changed/ });
    act(() => trigger.focus());
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog', { name: 'What changed?' })).toBeTruthy();
    expect(screen.getByText('Score changed: 0–0 → 1–0')).toBeTruthy();
    expect(screen.queryByLabelText(/unread update/)).toBeNull();
    rerender(view(2));
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Clear activity' }));
    expect(screen.getByText('No changes recorded yet')).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('explains paused tracking for non-live feeds', () => {
    render(<ScoreActivityPanel matches={[match]} source="fallback-demo" scope="all" />);
    fireEvent.click(screen.getByRole('button', { name: /What changed/ }));
    expect(screen.getByRole('status').textContent).toContain('Tracking paused');
    expect((screen.getByRole('button', { name: 'Clear activity' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
