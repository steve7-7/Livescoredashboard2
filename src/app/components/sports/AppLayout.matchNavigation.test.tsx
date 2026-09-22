import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import AppLayout, { useMatchModal } from './AppLayout';
import type { LiveMatch } from '../../data/sportsData';

vi.mock('./Header', () => ({ default: () => null }));
vi.mock('./Footer', () => ({ default: () => null }));
vi.mock('./Breadcrumb', () => ({ default: () => null }));
vi.mock('./TabNavigation', () => ({ default: () => null }));
vi.mock('./BackToTop', () => ({ default: () => null }));
vi.mock('@/utils/seoMeta', () => ({ setPageMeta: vi.fn() }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const match = { id: 123, homeTeam: 'Home', awayTeam: 'Away' } as LiveMatch;
function ScoreCard() {
  const { onMatchClick } = useMatchModal();
  return <button onClick={() => onMatchClick(match, { demo: true })}>Open match</button>;
}
function Destination() {
  const location = useLocation();
  return <div>{location.pathname}|{location.state.selectedMatch.homeTeam}|{String(location.state.demo)}</div>;
}
describe('score-card destination', () => {
  it('navigates to the match page with the selected fixture instead of opening the old modal', () => {
    vi.stubGlobal('scrollTo', vi.fn());
    render(<MemoryRouter><Routes><Route element={<AppLayout />}>
      <Route path="/" element={<ScoreCard />} />
      <Route path="/match/:id" element={<Destination />} />
    </Route></Routes></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Open match' }));
    expect(screen.getByText('/match/123|Home|true')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
