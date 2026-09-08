import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import Footer from './Footer';

afterEach(cleanup);

function renderFooter() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<Footer />} />
        <Route path="/matches" element={<div>matches-page</div>} />
        <Route path="/streams" element={<div>streams-page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('Footer sports links', () => {
  it('navigates to /matches when "Match Center" is clicked', () => {
    renderFooter();
    fireEvent.click(screen.getByRole('button', { name: /match center/i }));
    expect(screen.queryByText('matches-page')).toBeTruthy();
  });

  it('navigates to /streams when "Live Streams" is clicked', () => {
    renderFooter();
    fireEvent.click(screen.getByRole('button', { name: /live streams/i }));
    expect(screen.queryByText('streams-page')).toBeTruthy();
  });
});
