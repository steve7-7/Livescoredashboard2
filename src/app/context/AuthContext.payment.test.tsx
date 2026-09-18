import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Guards the fix for the premium self-grant hole.
 *
 * Before this, `upgrade()` wrote `plan: 'premium'` straight to `user_plans` from
 * the browser, and the RLS policy let any authenticated user update their own
 * row — so anyone could grant themselves premium from the console. These tests
 * pin the two properties that close it:
 *
 *   1. The client NEVER writes entitlement tables (no insert/update/upsert).
 *   2. Premium is taken only from a verified server response; a rejection
 *      throws and leaves the user on the free plan.
 */

interface WriteCall {
  table: string;
  op: string;
}

const writes: WriteCall[] = [];
let planRow: { plan: string; plan_expires_at: string | null } | null = {
  plan: 'free',
  plan_expires_at: null,
};

const FAKE_SESSION = {
  access_token: 'test-access-token',
  user: { id: 'user-1', email: 'fan@example.com', user_metadata: {} },
};

function tableBuilder(table: string) {
  const builder: Record<string, unknown> = {};

  builder.select = () => builder;
  builder.eq = () => builder;
  builder.order = () => builder;
  builder.limit = () => builder;

  builder.maybeSingle = () =>
    Promise.resolve(
      table === 'user_plans' ? { data: planRow, error: null } : { data: null, error: null },
    );

  // Any write to the entitlement tables is a regression — record it so the
  // assertions below can fail loudly rather than silently allowing it.
  builder.insert = (...args: unknown[]) => {
    writes.push({ table, op: 'insert' });
    void args;
    return builder;
  };
  builder.update = (...args: unknown[]) => {
    writes.push({ table, op: 'update' });
    void args;
    return builder;
  };
  builder.upsert = (...args: unknown[]) => {
    writes.push({ table, op: 'upsert' });
    void args;
    return Promise.resolve({ error: null });
  };

  return builder;
}

vi.mock('@/lib/supabase', () => ({
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  supabase: {
    auth: {
      getSession: () => Promise.resolve({ data: { session: FAKE_SESSION } }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => {} } },
      }),
      signOut: () => Promise.resolve(),
      updateUser: () => Promise.resolve({ error: null }),
    },
    from: (table: string) => tableBuilder(table),
  },
}));

const { AuthProvider, useAuth } = await import('./AuthContext');

/** Exposes the context so tests can drive `upgrade()` directly. */
let ctx: ReturnType<typeof useAuth> | null = null;

function Probe() {
  ctx = useAuth();
  return <span data-testid="plan">{ctx?.user?.plan ?? 'signed-out'}</span>;
}

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <AuthProvider>{children}</AuthProvider>
);

async function renderSignedIn() {
  render(<Probe />, { wrapper });
  // Wait for the session + plan load to settle.
  await waitFor(() => expect(screen.getByTestId('plan').textContent).toBe('free'));
}

beforeEach(() => {
  writes.length = 0;
  planRow = { plan: 'free', plan_expires_at: null };
  ctx = null;
  vi.restoreAllMocks();
});

afterEach(cleanup);

describe('AuthContext.upgrade — client cannot grant premium', () => {
  it('never writes to user_plans or payment_logs', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ plan: 'premium', plan_expires_at: '2030-01-01T00:00:00.000Z' }),
      }),
    );

    await renderSignedIn();
    await ctx!.upgrade('paystack-ref-1');

    // The whole point of the fix: no direct entitlement writes from the browser.
    const entitlementWrites = writes.filter(
      (w) => w.table === 'user_plans' || w.table === 'payment_logs',
    );
    expect(entitlementWrites).toEqual([]);
  });

  it('sends the reference to the verify-payment function with the session token', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ plan: 'premium', plan_expires_at: '2030-01-01T00:00:00.000Z' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await renderSignedIn();
    await ctx!.upgrade('paystack-ref-2');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];

    expect(String(url)).toContain('/functions/v1/verify-payment');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ reference: 'paystack-ref-2' });
    // The server derives identity from the token, not from the body.
    expect(init.headers.Authorization).toBe('Bearer test-access-token');
  });

  it('takes the plan from the verified server response', async () => {
    const expiresAt = '2030-01-01T00:00:00.000Z';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ plan: 'premium', plan_expires_at: expiresAt }),
      }),
    );

    await renderSignedIn();
    await ctx!.upgrade('paystack-ref-3');

    await waitFor(() => expect(screen.getByTestId('plan').textContent).toBe('premium'));
    expect(ctx!.user?.plan_expires_at).toBe(expiresAt);
  });

  it('throws and stays on free when the server rejects the payment', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 402,
        json: () => Promise.resolve({ error: 'Payment amount does not match the plan price' }),
      }),
    );

    await renderSignedIn();

    await expect(ctx!.upgrade('unverified-ref')).rejects.toThrow(
      /amount does not match/i,
    );

    // A rejected payment must never look like a successful upgrade.
    expect(ctx!.user?.plan).toBe('free');
    expect(writes.filter((w) => w.table === 'user_plans')).toEqual([]);
  });

  it('throws rather than reporting success when the service is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));

    await renderSignedIn();

    await expect(ctx!.upgrade('paystack-ref-4')).rejects.toThrow(/could not reach/i);
    expect(ctx!.user?.plan).toBe('free');
  });

  it('rejects a missing reference without calling the network', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await renderSignedIn();

    await expect(ctx!.upgrade('')).rejects.toThrow(/missing payment reference/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
