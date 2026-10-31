import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import type { ProviderQuote } from '../../services/espnBoardQuotes';

const fetchBoardQuotes = vi.fn();
const resolveEventRef = vi.fn();

vi.mock('../../services/espnBoardQuotes', () => ({
  fetchBoardQuotes: (...args: unknown[]) => fetchBoardQuotes(...args),
}));

vi.mock('../../services/espnSecondOpinion', () => ({
  resolveEventRef: (...args: unknown[]) => resolveEventRef(...args),
}));

const { BookmakerCompare } = await import('./BookmakerCompare');

const quote = (overrides: Partial<ProviderQuote> = {}): ProviderQuote => ({
  providerId: '2000',
  provider: 'Bet365',
  neutral: false,
  home: null,
  draw: null,
  away: null,
  spreadLine: null,
  homeSpread: null,
  awaySpread: null,
  totalLine: null,
  over: null,
  under: null,
  homeOpen: null,
  awayOpen: null,
  details: null,
  ...overrides,
});

const REF = { sport: 'soccer', league: 'eng.1', eventId: '401000001', competitionId: '401000001' };

function renderPanel(props: Partial<Parameters<typeof BookmakerCompare>[0]> = {}) {
  return render(
    <BookmakerCompare
      homeTeam="Arsenal"
      awayTeam="Chelsea"
      league="Premier League"
      kickoffAt="2099-10-20T18:30:00Z"
      publishedOdds="2.10"
      {...props}
    />,
  );
}

beforeEach(() => {
  fetchBoardQuotes.mockReset();
  resolveEventRef.mockReset();
});

afterEach(cleanup);

describe('BookmakerCompare', () => {
  it('lists every book ESPN published, with the best price marked per side', async () => {
    fetchBoardQuotes.mockResolvedValue([
      quote({ provider: 'Bet365', home: 2.1, draw: 3.4, away: 3.1 }),
      quote({ provider: 'Pinnacle', providerId: '3000', home: 2.25, draw: 3.5, away: 3.1 }),
    ]);

    renderPanel({ reference: REF });

    await waitFor(() => expect(screen.getByTestId('bookmaker-compare')).toBeTruthy());

    const rows = screen.getAllByRole('row');
    // header + one row per book
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getByText('Bet365')).toBeTruthy();
    expect(within(rows[2]).getByText('Pinnacle')).toBeTruthy();

    // 2.25 is Pinnacle's home price and the best home price, so its cell is the
    // emphasised one; 2.10 is a real quote but not the best.
    const cell = (row: HTMLElement, price: string) =>
      within(row).getByText(price).closest('td') as HTMLElement;
    expect(cell(rows[2], '2.25').className).toContain('font-bold');
    expect(cell(rows[1], '2.10').className).not.toContain('font-bold');
    // Away is level at 3.10 for both books — both are the best price.
    expect(cell(rows[1], '3.10').className).toContain('font-bold');
  });

  it('reads the fixture it was handed instead of guessing it', async () => {
    fetchBoardQuotes.mockResolvedValue([quote({ home: 2.1, draw: 3.4, away: 3.1 })]);

    renderPanel({ reference: REF });

    await waitFor(() => expect(fetchBoardQuotes).toHaveBeenCalledWith(REF));
    expect(resolveEventRef).not.toHaveBeenCalled();
  });

  it('resolves the fixture from the kickoff when the tip carries no ids', async () => {
    resolveEventRef.mockResolvedValue(REF);
    fetchBoardQuotes.mockResolvedValue([quote({ home: 2.1 })]);

    renderPanel();

    await waitFor(() =>
      expect(resolveEventRef).toHaveBeenCalledWith({
        homeTeam: 'Arsenal',
        awayTeam: 'Chelsea',
        league: 'Premier League',
        date: '2099-10-20T18:30:00Z',
      }),
    );
    await waitFor(() => expect(fetchBoardQuotes).toHaveBeenCalledWith(REF));
  });

  it('says one book is a price, not a comparison', async () => {
    fetchBoardQuotes.mockResolvedValue([quote({ home: 2.1, draw: 3.4, away: 3.1 })]);

    renderPanel({ reference: REF });

    await waitFor(() => expect(screen.getByText(/Only one book publishes prices/i)).toBeTruthy());
    // The single real price is still shown rather than hidden with the table.
    expect(within(screen.getByRole('table')).getByText('Bet365')).toBeTruthy();
  });

  it('reports an unreadable comparison and still states the price the tip cites', async () => {
    fetchBoardQuotes.mockResolvedValue(null);

    renderPanel({ reference: REF });

    await waitFor(() => expect(screen.getByTestId('bookmaker-compare-unavailable')).toBeTruthy());
    const block = screen.getByTestId('bookmaker-compare-unavailable');
    expect(block.textContent).toContain('no per-book prices');
    expect(block.textContent).toContain('2.10');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('never invents a book to fill the table', async () => {
    fetchBoardQuotes.mockResolvedValue([quote({ provider: 'Pinnacle', home: 2.2 })]);

    renderPanel({ reference: REF });

    await waitFor(() => expect(screen.getByTestId('bookmaker-compare')).toBeTruthy());
    for (const invented of ['BetKing', 'SportyBet', 'Betika', 'MozzartBet', '1xBet']) {
      expect(screen.queryByText(invented)).toBeNull();
    }
  });

  it('shows the market at its best published price, naming the book', async () => {
    fetchBoardQuotes.mockResolvedValue([
      quote({ provider: 'Bet365', home: 2.1, draw: 3.4, away: 3.1 }),
      quote({ provider: 'Pinnacle', providerId: '3000', home: 2.25, draw: 3.6, away: 3.05 }),
    ]);

    renderPanel({ reference: REF });

    const markets = await waitFor(() => {
      const found = screen.getByTestId('markets-priced');
      expect(found).toBeTruthy();
      return found;
    });

    // Best of the two books, per side — not our own cited price. Pinnacle names
    // both the home and the draw tile, so read the tiles rather than the text.
    const tiles = within(markets).getAllByText('Pinnacle');
    expect(tiles).toHaveLength(2);
    expect(within(markets).getByText('2.25')).toBeTruthy();
    expect(within(markets).getByText('3.60')).toBeTruthy();
    expect(within(markets).getByText('3.10')).toBeTruthy();
  });

  it('posts the totals at the line the board publishes, never a fixed 2.5', async () => {
    fetchBoardQuotes.mockResolvedValue([
      quote({ provider: 'Bet365', totalLine: 3.5, over: 1.95, under: 1.87 }),
      quote({ provider: 'Pinnacle', providerId: '3000', totalLine: 3.5, over: 2.02, under: 1.8 }),
    ]);

    renderPanel({ reference: REF });

    const markets = await waitFor(() => {
      const found = screen.getByTestId('markets-priced');
      expect(found).toBeTruthy();
      return found;
    });

    expect(within(markets).getByText('Over 3.5')).toBeTruthy();
    expect(within(markets).getByText('Under 3.5')).toBeTruthy();
    expect(within(markets).queryByText('Over 2.5')).toBeNull();
    // 2.02 over / 1.87 under are the best at that line.
    expect(within(markets).getByText('2.02')).toBeTruthy();
    expect(within(markets).getByText('1.87')).toBeTruthy();
  });

  it('takes the line most books post when they disagree', async () => {
    fetchBoardQuotes.mockResolvedValue([
      quote({ provider: 'A', providerId: '1', totalLine: 2.5, over: 1.9, under: 1.9 }),
      quote({ provider: 'B', providerId: '2', totalLine: 2.5, over: 1.95, under: 1.85 }),
      quote({ provider: 'C', providerId: '3', totalLine: 3.5, over: 2.4, under: 1.55 }),
    ]);

    renderPanel({ reference: REF });

    const markets = await waitFor(() => {
      const found = screen.getByTestId('markets-priced');
      expect(found).toBeTruthy();
      return found;
    });

    expect(within(markets).getByText('Over 2.5')).toBeTruthy();
    // The 3.5 price is real but belongs to a different line, so it is not shown here.
    expect(within(markets).queryByText('2.40')).toBeNull();
  });

  it('omits the totals block when no book posts a line', async () => {
    fetchBoardQuotes.mockResolvedValue([quote({ provider: 'Bet365', home: 2.1, draw: 3.4, away: 3.1 })]);

    renderPanel({ reference: REF });

    const markets = await waitFor(() => {
      const found = screen.getByTestId('markets-priced');
      expect(found).toBeTruthy();
      return found;
    });
    expect(within(markets).queryByText(/Over|Under/)).toBeNull();
  });

  it('never prints a BTTS market, because no feed publishes one', async () => {
    fetchBoardQuotes.mockResolvedValue([
      quote({ provider: 'Bet365', home: 2.1, draw: 3.4, away: 3.1, totalLine: 2.5, over: 1.9, under: 1.9 }),
    ]);

    renderPanel({ reference: REF });

    await waitFor(() => expect(screen.getByTestId('markets-priced')).toBeTruthy());
    expect(screen.queryByText(/BTTS|Both teams to score/i)).toBeNull();
  });

  it('prices the payout for the side the tip backs, at each book', async () => {
    fetchBoardQuotes.mockResolvedValue([
      quote({ provider: 'Bet365', home: 2.1, draw: 3.4, away: 3.1 }),
      quote({ provider: 'Pinnacle', providerId: '3000', home: 2.25, draw: 3.6, away: 3.05 }),
    ]);

    renderPanel({ reference: REF, selection: 'home', stake: 100 });

    await waitFor(() => expect(screen.getByTestId('bookmaker-compare')).toBeTruthy());
    // 100 × 2.10 = 210, 100 × 2.25 = 225 — the payout for the backed side only.
    expect(screen.getByText('Ksh 210')).toBeTruthy();
    expect(screen.getByText('Ksh 225')).toBeTruthy();
    // The wording pins what the figure means.
    expect(screen.getByText(/returned amount, stake included, not profit/i)).toBeTruthy();
  });

  it('hides the payout column when the tip backs no single side', async () => {
    fetchBoardQuotes.mockResolvedValue([quote({ provider: 'Bet365', home: 2.1, draw: 3.4, away: 3.1 })]);

    renderPanel({ reference: REF, selection: null, stake: 100 });

    await waitFor(() => expect(screen.getByTestId('bookmaker-compare')).toBeTruthy());
    expect(screen.queryByText(/^Payout$/)).toBeNull();
    expect(screen.queryByText(/^Ksh /)).toBeNull();
  });
});
