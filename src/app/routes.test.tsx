import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AuthProvider } from './context/AuthContext';
import { AlertsProvider } from './context/AlertsContext';

/**
 * Smoke tests for the route table — every real URL must render without
 * crashing (rendering through the same provider tree the app uses).
 * Heavy pages are code-split; here we render the route tree directly.
 */
async function renderAt(path: string) {
  // Lazy chunks resolve during the test render — import the route table fresh
  const { router } = await import('./routes');
  // createMemoryRouter with the same route definitions, starting at `path`
  const memoryRouter = createMemoryRouter(router.routes, { initialEntries: [path] });
  render(
    <AuthProvider>
      <AlertsProvider>
        <RouterProvider router={memoryRouter} />
      </AlertsProvider>
    </AuthProvider>
  );
  return memoryRouter;
}

describe('route smoke tests', () => {
  it('renders the dashboard at /', async () => {
    await renderAt('/');
    // The dashboard section heading (h2) is unique vs the nav tab link
    await waitFor(() => expect(screen.getByRole('heading', { name: /Live Scores/i })).toBeTruthy());
  });

  it('renders the 404 page for unknown paths', async () => {
    await renderAt('/does-not-exist');
    await waitFor(() => expect(screen.getByText(/Page Not Found/i)).toBeTruthy());
  });
});
