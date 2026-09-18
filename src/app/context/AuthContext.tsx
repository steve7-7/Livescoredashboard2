import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { User, Session, AuthError } from '@supabase/supabase-js';
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from '@/lib/supabase';
import { claimPendingReferral, getStoredReferralCode } from '../services/referrals';

export type Plan = 'free' | 'premium';

export interface UserPlan {
  plan: Plan;
  plan_expires_at: string | null;
}

export interface UserPreferences {
  email_notifications: boolean;
  push_notifications: boolean;
  sms_notifications: boolean;
  favorite_teams: string[];
  favorite_leagues: string[];
  dark_mode: boolean;
  language: string;
  referral_code?: string;
}

export interface AuthUser extends User {
  plan: Plan;
  plan_expires_at: string | null;
  name?: string;
  country?: string;
  bio?: string;
  preferences?: UserPreferences;
}

interface AuthContextValue {
  user: AuthUser | null;
  session: Session | null;
  loading: boolean;
  planLoading: boolean;
  signUp: (email: string, password: string, displayName?: string) => Promise<{ error: AuthError | null }>;
  signIn: (email: string, password: string) => Promise<{ error: AuthError | null }>;
  signOut: () => Promise<void>;
  upgrade: (paystackRef: string) => Promise<void>;
  refreshPlan: () => Promise<void>;
  updateProfile: (data: { name?: string; country?: string; bio?: string; preferences?: Partial<UserPreferences> }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// ─── Supabase helpers ──────────────────────────────────────────────────────────

async function fetchUserPlan(userId: string): Promise<UserPlan> {
  const { data, error } = await supabase
    .from('user_plans')
    .select('plan, plan_expires_at')
    .eq('user_id', userId)
    .maybeSingle();

  if (error || !data) return { plan: 'free', plan_expires_at: null };

  // An expired pass reads as free. This is derived, never written: `user_plans`
  // is server-authoritative, so the client has no write access to it (see the
  // harden_premium_rls migration). A scheduled job clears stale rows.
  if (data.plan === 'premium' && data.plan_expires_at) {
    if (new Date(data.plan_expires_at) < new Date()) {
      return { plan: 'free', plan_expires_at: null };
    }
  }

  return { plan: data.plan ?? 'free', plan_expires_at: data.plan_expires_at ?? null };
}

interface PlanActivationResponse {
  plan: Plan;
  plan_expires_at: string | null;
  reference: string;
  granted?: boolean;
}

/**
 * Activate premium for a Paystack reference.
 *
 * The browser cannot grant entitlement: `user_plans` is read-only for clients
 * (see the harden_premium_rls migration). The `verify-payment` edge function
 * re-checks the reference against Paystack's API — amount, currency and
 * ownership — and writes the plan with the service role.
 *
 * Any failure here means no premium was granted, so the caller must surface it
 * rather than pretending the purchase succeeded.
 */
async function requestPlanActivation(reference: string): Promise<PlanActivationResponse> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error('Please sign in to activate your pass.');
  }

  let response: Response;
  try {
    response = await fetch(`${SUPABASE_URL}/functions/v1/verify-payment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ reference }),
    });
  } catch {
    throw new Error(
      'We could not reach our payment service. If you were charged, contact support with your reference — your pass is not lost.'
    );
  }

  const body = await response.json().catch(() => null);

  if (!response.ok) {
    const message = body && typeof body === 'object' && 'error' in body
      ? String((body as { error: unknown }).error)
      : 'Payment verification failed.';
    throw new Error(message);
  }

  if (!body || typeof body !== 'object' || !('plan' in body)) {
    throw new Error('Unexpected response from the payment service.');
  }

  return body as PlanActivationResponse;
}

async function fetchUserPreferences(userId: string): Promise<UserPreferences | null> {
  const { data } = await supabase
    .from('user_preferences')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  return data ? {
    email_notifications: data.email_notifications ?? true,
    push_notifications: data.push_notifications ?? true,
    sms_notifications: data.sms_notifications ?? false,
    favorite_teams: data.favorite_teams ?? [],
    favorite_leagues: data.favorite_leagues ?? [],
    dark_mode: data.dark_mode ?? false,
    language: data.language ?? 'en',
  } : undefined;
}

// ─── Provider ─────────────────────────────────────────────────────────────────

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [planLoading, setPlanLoading] = useState(false);

  const buildAuthUser = (u: User, planData: UserPlan, prefsData?: UserPreferences): AuthUser => ({
    ...u,
    plan: planData.plan,
    plan_expires_at: planData.plan_expires_at,
    name: u.user_metadata?.display_name || u.email?.split('@')[0],
    country: u.user_metadata?.country,
    bio: u.user_metadata?.bio,
    preferences: prefsData,
  });

  const loadPlan = useCallback(async (u: User) => {
    setPlanLoading(true);
    try {
      const [planData, prefsData] = await Promise.all([
        fetchUserPlan(u.id),
        fetchUserPreferences(u.id),
      ]);
      setUser(buildAuthUser(u, planData, prefsData));
    } catch {
      setUser(buildAuthUser(u, { plan: 'free', plan_expires_at: null }));
    } finally {
      setPlanLoading(false);
    }
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session?.user) {
        loadPlan(session.user).finally(() => setLoading(false));
      } else {
        setUser(null);
        setLoading(false);
      }
    }).catch(() => {
      setSession(null);
      setUser(null);
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session?.user) {
        loadPlan(session.user);
        // Claim a pending referral (from a ?ref= link) once per account; no-ops otherwise.
        claimPendingReferral(session.user.id, session.user.user_metadata?.referral_code).catch(() => {});
      } else {
        setUser(null);
      }
    });

    return () => subscription.unsubscribe();
  }, [loadPlan]);

  const signUp = async (email: string, password: string, displayName?: string) => {
    try {
      const referralCode = getStoredReferralCode();
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            display_name: displayName,
            // Lets the referral trigger attribute this signup even if the
            // local capture was cleared before the first session starts.
            ...(referralCode ? { referral_code: referralCode } : {}),
          },
        },
      });
      return { error };
    } catch {
      return { error: { message: 'Unable to reach the authentication service. Please try again.' } as AuthError };
    }
  };

  const signIn = async (email: string, password: string) => {
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      return { error };
    } catch {
      return { error: { message: 'Unable to reach the authentication service. Please try again.' } as AuthError };
    }
  };

  const signOut = async () => {
    try {
      await supabase.auth.signOut();
    } catch {
      setSession(null);
      setUser(null);
    }
  };

  /**
   * Activate premium for a completed Paystack payment.
   *
   * Throws when the server does not confirm the payment — the caller must not
   * report success in that case. Premium state is taken from the verified
   * server response, never assumed locally.
   */
  const upgrade = async (paystackRef: string) => {
    if (!user) throw new Error('Not authenticated');
    if (!paystackRef) throw new Error('Missing payment reference');

    const result = await requestPlanActivation(paystackRef);

    setUser((u) => u ? {
      ...u,
      plan: result.plan,
      plan_expires_at: result.plan_expires_at,
    } : null);
  };

  const refreshPlan = async () => {
    if (!user) return;
    await loadPlan(user);
  };

  const updateProfile = async (data: { name?: string; country?: string; bio?: string; preferences?: Partial<UserPreferences> }) => {
    if (!user) throw new Error('Not authenticated');

    const updates: any = {};
    if (data.name !== undefined) updates.display_name = data.name;
    if (data.country !== undefined) updates.country = data.country;
    if (data.bio !== undefined) updates.bio = data.bio;

    if (Object.keys(updates).length > 0) {
      const { error } = await supabase.auth.updateUser({ data: updates });
      if (error) throw error;
    }

    if (data.preferences) {
      const prefsToUpdate = {
        user_id: user.id,
        ...(data.preferences.email_notifications !== undefined && { email_notifications: data.preferences.email_notifications }),
        ...(data.preferences.push_notifications !== undefined && { push_notifications: data.preferences.push_notifications }),
        ...(data.preferences.sms_notifications !== undefined && { sms_notifications: data.preferences.sms_notifications }),
        ...(data.preferences.favorite_teams !== undefined && { favorite_teams: data.preferences.favorite_teams }),
        ...(data.preferences.favorite_leagues !== undefined && { favorite_leagues: data.preferences.favorite_leagues }),
        ...(data.preferences.dark_mode !== undefined && { dark_mode: data.preferences.dark_mode }),
        ...(data.preferences.language !== undefined && { language: data.preferences.language }),
      };

      const { error } = await supabase
        .from('user_preferences')
        .upsert(prefsToUpdate, { onConflict: 'user_id' });
      if (error) throw error;
    }

    await loadPlan(user);
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, planLoading, signUp, signIn, signOut, upgrade, refreshPlan, updateProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
