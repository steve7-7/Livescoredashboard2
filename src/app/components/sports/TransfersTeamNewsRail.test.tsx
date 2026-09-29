import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const state = vi.hoisted(() => ({
  transfers: [{ id: 't1', headline: 'Forward joins Arsenal on loan', summary: '', timeLabel: '2h ago', link: 'https://www.espn.com/soccer/story/_/id/1' }],
  articles: [
    { id: 1, title: 'Arsenal striker ruled out with injury', excerpt: '', image: '', category: 'Premier League', author: '', time: '1h ago', readTime: '2 min', sport: 'soccer' },
    { id: 2, title: 'Manager discusses title race', excerpt: '', image: '', category: 'Premier League', author: '', time: '2h ago', readTime: '2 min', sport: 'soccer' },
  ],
}));
vi.mock('./useTransfersHook', () => ({ useTransfers: () => ({ stories: state.transfers, loading: false }) }));
vi.mock('./useNewsHook', () => ({ useNews: () => ({ articles: state.articles, source: 'espn-live', loading: false }) }));

import TransfersTeamNewsRail from './TransfersTeamNewsRail';

afterEach(() => { cleanup(); });

function mount() { return render(<MemoryRouter><TransfersTeamNewsRail /></MemoryRouter>); }

describe('TransfersTeamNewsRail', () => {
  it('shows move stories and filters the news wire for injury or lineup updates', () => {
    mount();
    expect(screen.getByText('Forward joins Arsenal on loan')).toBeTruthy();
    expect(screen.getByText('Arsenal striker ruled out with injury')).toBeTruthy();
    expect(screen.queryByText('Manager discusses title race')).toBeNull();
    expect(screen.getByRole('link', { name: 'Transfer desk' }).getAttribute('href')).toBe('/transfers');
  });

  it('shows empty states when there are no relevant headlines', () => {
    state.transfers = [];
    state.articles = [];
    mount();
    expect(screen.getByText('No transfer headlines are available right now.')).toBeTruthy();
    expect(screen.getByText('No injury or lineup updates in the latest headlines.')).toBeTruthy();
  });
});
