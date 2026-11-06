vi.mock('../components/ReferralDashboard',()=>({ReferralDashboard:()=>null}));
import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { fireEvent } from '@testing-library/react';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The premium page must never claim a pass was granted unless the server
 * confirmed it. Before the hardening work the page rendered a success card the
 * moment Paystack's popup closed, then fired an unawaited write that failed
 * silently — so a user could pay and still not be premium, with a stale
 * "Verified Successfully" card on screen.
 */

let mockUser: Record<string, unknown> | null = null;
const mockUpgrade = vi.fn();
const mockNavigate = vi.fn();

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    upgrade: mockUpgrade,
    planLoading: false,
  }),
}));

vi.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
}));

// Use a harmless test key even when the local .env is not present in CI.
vi.stubEnv('VITE_PAYSTACK_PUBLIC_KEY', 'pk_test_checkout');
const { PremiumUpgrade } = await import('./PremiumUpgrade');

beforeEach(() => {
  mockUser = {
    id: 'user-1',
    email: 'fan@example.com',
    name: 'Fan',
    plan: 'free',
    plan_expires_at: null,
  };
  mockUpgrade.mockReset();
  mockNavigate.mockReset();
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
afterAll(() => { vi.unstubAllEnvs(); });

describe('PremiumUpgrade — activation feedback', () => {
  it('shows a recoverable error with the reference when the server rejects the payment', async () => {
    // Simulates verify-payment refusing an unverifiable reference.
    mockUpgrade.mockRejectedValue(new Error('Payment could not be verified'));

    render(<PremiumUpgrade />);

    // The dev-only probe drives the real activation path with a bad reference.
    const probe = screen.getByRole('button', {
      name: /unverifiable reference/i,
    });
    fireEvent.click(probe);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/correctly rejected/i);
    expect(alert.textContent).toMatch(/could not be verified/i);
    // The reference is shown so the user can quote it to support after paying.
    expect(alert.textContent).toMatch(/FP_DAY_FAKE_/);

    // And crucially: no success state.
    expect(screen.queryByText(/verified successfully/i)).toBeNull();
  });

  it('flags a security problem if the server ever accepts an unverifiable reference', async () => {
    mockUpgrade.mockResolvedValue(undefined);

    render(<PremiumUpgrade />);
    fireEvent.click(screen.getByRole('button', { name: /unverifiable reference/i }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/SECURITY PROBLEM/i);
  });

  it('charges USD when the USD checkout button is clicked even if KES was selected', () => {
    const openIframe = vi.fn();
    const setup = vi.fn(() => ({ openIframe }));
    vi.stubGlobal('PaystackPop', { setup });
    render(<PremiumUpgrade />);

    // KES is the selected plan on first render. Checkout must use the button's
    // plan, not that state (which would otherwise charge KSh 100 for a $0.99 click).
    fireEvent.click(screen.getByRole('button', { name: /Unlock with \$0\.99/i }));
    expect(setup).toHaveBeenCalledTimes(1);
    expect(setup).toHaveBeenCalledWith(expect.objectContaining({
      amount: 99,
      currency: 'USD',
      metadata: expect.objectContaining({
        user_id: 'user-1',
        custom_fields: expect.arrayContaining([expect.objectContaining({ variable_name: 'plan_id', value: 'daily_usd' })]),
      }),
    }));
    expect(openIframe).toHaveBeenCalledOnce();
  });

  it('blocks checkout and explains why when nobody is signed in', async () => {
    mockUser = null;

    render(<PremiumUpgrade />);

    expect(screen.getByText(/sign in to continue/i)).toBeDefined();

    // The checkout button's label depends on script state ("Loading Gateway…"
    // in jsdom, since the Paystack script never loads) — match either, and
    // assert it is disabled rather than matching a fixed label.
    const checkout = await screen.findByRole('button', {
      name: /unlock premium now|loading gateway/i,
    });
    expect((checkout as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(checkout);
    await waitFor(() => expect(mockUpgrade).not.toHaveBeenCalled());
  });
});
