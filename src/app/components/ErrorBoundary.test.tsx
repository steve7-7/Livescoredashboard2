import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { ErrorBoundary, RouteErrorBoundary } from './ErrorBoundary';

/** Throws on demand so a test can control exactly when a render fails. */
function Bomb({ armed }: { armed: boolean }) {
  if (armed) throw new Error('boom');
  return <p>all good</p>;
}

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  // React logs the caught error; silence it so the output stays readable.
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  consoleError.mockRestore();
  cleanup();
});

describe('ErrorBoundary', () => {
  it('renders children untouched when nothing throws', () => {
    render(
      <ErrorBoundary>
        <Bomb armed={false} />
      </ErrorBoundary>,
    );

    expect(screen.getByText('all good')).toBeDefined();
    expect(screen.queryByText(/something went wrong/i)).toBeNull();
  });

  it('shows a recoverable fallback instead of unmounting the tree', () => {
    render(
      <ErrorBoundary>
        <Bomb armed />
      </ErrorBoundary>,
    );

    // The whole point: a message and a way out, not a blank page.
    expect(screen.getByRole('alert')).toBeDefined();
    expect(screen.getByText(/something went wrong/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /try again/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /reload page/i })).toBeDefined();
  });

  it('recovers when "Try again" is pressed after the fault clears', () => {
    // Rerender with a healthy child, then click Try again to clear the error.
    const { rerender } = render(
      <ErrorBoundary>
        <Bomb armed />
      </ErrorBoundary>,
    );

    rerender(
      <ErrorBoundary>
        <Bomb armed={false} />
      </ErrorBoundary>,
    );

    // Still showing the fallback — the error state persists until reset.
    expect(screen.getByRole('alert')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /try again/i }));

    expect(screen.getByText('all good')).toBeDefined();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('clears the error when resetKey changes', () => {
    const { rerender } = render(
      <ErrorBoundary resetKey="/a">
        <Bomb armed />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toBeDefined();

    rerender(
      <ErrorBoundary resetKey="/b">
        <Bomb armed={false} />
      </ErrorBoundary>,
    );

    expect(screen.getByText('all good')).toBeDefined();
  });

  it('renders a compact card for section-level failures', () => {
    render(
      <ErrorBoundary compact label="live scores">
        <Bomb armed />
      </ErrorBoundary>,
    );

    // Names the area so the user knows what failed, and stays small.
    expect(screen.getByText(/couldn't load the live scores section/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /try again/i })).toBeDefined();
    expect(screen.queryByRole('heading', { name: /something went wrong/i })).toBeNull();
  });
});

describe('RouteErrorBoundary', () => {
  it('keeps surrounding chrome rendered when a page throws', () => {
    render(
      <MemoryRouter initialEntries={['/broken']}>
        <header>Site header</header>
        <RouteErrorBoundary>
          <Routes>
            <Route path="/broken" element={<Bomb armed />} />
          </Routes>
        </RouteErrorBoundary>
      </MemoryRouter>,
    );

    // The shell survives — this is why the boundary sits inside AppLayout.
    expect(screen.getByText('Site header')).toBeDefined();
    expect(screen.getByRole('alert')).toBeDefined();
  });

  it('recovers automatically when the route changes', () => {
    function Nav() {
      const navigate = useNavigate();
      return (
        <button type="button" onClick={() => navigate('/fine')}>
          go somewhere else
        </button>
      );
    }

    render(
      <MemoryRouter initialEntries={['/broken']}>
        <Nav />
        <RouteErrorBoundary>
          <Routes>
            <Route path="/broken" element={<Bomb armed />} />
            <Route path="/fine" element={<Bomb armed={false} />} />
          </Routes>
        </RouteErrorBoundary>
      </MemoryRouter>,
    );

    expect(screen.getByRole('alert')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /go somewhere else/i }));

    // Navigating away resets the boundary — no full reload needed.
    expect(screen.getByText('all good')).toBeDefined();
  });
});
