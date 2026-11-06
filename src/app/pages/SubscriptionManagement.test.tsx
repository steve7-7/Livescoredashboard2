vi.mock('../components/ReferralDashboard',()=>({ReferralDashboard:()=>null}));
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const mocks = vi.hoisted(() => ({ useAuth: vi.fn(), from: vi.fn() }));
vi.mock('../context/AuthContext', () => ({ useAuth: mocks.useAuth }));
vi.mock('@/lib/supabase', () => ({ supabase: { from: mocks.from } }));

import { SubscriptionManagement } from './SubscriptionManagement';

const query = {
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(),
  limit: vi.fn(),
};

function renderPage() {
  return render(<MemoryRouter><SubscriptionManagement /></MemoryRouter>);
}

beforeEach(() => {
  query.limit.mockResolvedValue({ data: [], error: null });
  mocks.from.mockReturnValue(query);
  mocks.useAuth.mockReturnValue({
    user: { id: 'user-1', plan: 'premium', plan_expires_at: new Date(Date.now() + 3_600_000).toISOString() },
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('one-time premium pass page', () => {
  it('shows a real expiry and verified payments, not a recurring cancellation action', async () => {
    query.limit.mockResolvedValueOnce({
      data: [
        { id: 'payment-1', amount: 10000, currency: 'KES', reference: 'real-ref-123', created_at: '2026-09-24T10:00:00Z' },
        { id: 'payment-2', amount: 99, currency: 'USD', reference: 'usd-ref-456', created_at: '2026-09-23T10:00:00Z' },
      ],
      error: null,
    });
    renderPage();

    expect(screen.getByText('Premium Pass Active')).toBeTruthy();
    expect(screen.getByText(/remaining/)).toBeTruthy();
    expect(screen.getByText(/no recurring subscription to cancel/i)).toBeTruthy();
    await waitFor(() => expect(screen.getByText('Ref: real-ref-123')).toBeTruthy());
    expect(screen.getAllByText('KSh 100').length).toBeGreaterThan(0);
    expect(screen.getByText('$0.99')).toBeTruthy();
    expect(screen.getByText('Ref: usd-ref-456')).toBeTruthy();
    expect(query.select).toHaveBeenCalledWith('id, amount, currency, reference, created_at');
    expect(query.eq).toHaveBeenCalledWith('user_id', 'user-1');
    expect(query.eq).toHaveBeenCalledWith('status', 'success');
    expect(screen.queryByRole('button', { name: /cancel/i })).toBeNull();
  });

  it('never invents an expiry or payments when the account has no recorded expiry', async () => {
    mocks.useAuth.mockReturnValue({ user: { id: 'user-1', plan: 'premium', plan_expires_at: null } });
    renderPage();
    expect(screen.getByText('Expiry time unavailable')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('No payment history yet.')).toBeTruthy());
    expect(screen.queryByText(/Ref:/)).toBeNull();
  });

  it('does not expose the prior account’s payment references during an account switch', async () => {
    query.limit.mockResolvedValueOnce({
      data: [{ id: 'old', amount: 10000, currency: 'KES', reference: 'old-private-ref', created_at: '2026-09-24T10:00:00Z' }],
      error: null,
    });
    const page = <MemoryRouter><SubscriptionManagement /></MemoryRouter>;
    const { rerender } = render(page);
    expect(await screen.findByText('Ref: old-private-ref')).toBeTruthy();

    mocks.useAuth.mockReturnValue({ user: { id: 'user-2', plan: 'free', plan_expires_at: null } });
    query.limit.mockResolvedValueOnce({
      data: [{ id: 'new', amount: 99, currency: 'USD', reference: 'new-ref', created_at: '2026-09-24T11:00:00Z' }],
      error: null,
    });
    rerender(<MemoryRouter><SubscriptionManagement /></MemoryRouter>);
    expect(screen.queryByText('Ref: old-private-ref')).toBeNull();
    expect(screen.getByText('Loading payment history...')).toBeTruthy();
    expect(await screen.findByText('Ref: new-ref')).toBeTruthy();
  });

  it('reports payment-history failures instead of replacing them with sample transactions', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    query.limit.mockResolvedValueOnce({ data: null, error: new Error('database unavailable') });
    renderPage();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Unable to load payment history');
    expect(screen.queryByText('No payment history yet.')).toBeNull();
  });

  it('does not display an expired pass as active', () => {
    mocks.useAuth.mockReturnValue({
      user: { id: 'user-1', plan: 'premium', plan_expires_at: '2020-01-01T00:00:00Z' },
    });
    renderPage();
    expect(screen.getByText('No Active Pass')).toBeTruthy();
    expect(screen.queryByText('Premium Pass Active')).toBeNull();
  });
});
