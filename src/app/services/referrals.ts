import { supabase } from '@/lib/supabase';

/**
 * Referral program client helpers.
 *
 * Capture:  a visitor landing on /?ref=CODE has the code stored locally.
 * Claim:    after they sign up/in, the code is claimed once — the database
 *           trigger resolves the referrer and rewards both accounts.
 * Sharing:  each user gets their own code from getOrCreateReferralCode()
 *           (falls back to a locally derived code if the DB migration has
 *           not been applied yet).
 */

const STORAGE_KEY = 'scorehub_referral_code';

export interface ReferralRow {
  id: string;
  status: 'pending' | 'completed' | 'rewarded';
  reward_hours: number;
  created_at: string;
  rewarded_at: string | null;
}

/** Deterministic client-side fallback, mirrors the SQL code generator. */
export function deriveLocalReferralCode(userId: string): string {
  return userId.replace(/-/g, '').slice(0, 8).toUpperCase();
}

export function buildReferralLink(code: string, origin?: string): string {
  const base = origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  return `${base}/?ref=${code}`;
}

/** Grab ?ref=CODE from the URL once, remember it, and clean the URL. */
export function captureReferralFromUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('ref');
    if (!code) return;

    const clean = code.replace(/[^a-zA-Z0-9]/g, '').slice(0, 16);
    if (clean) {
      localStorage.setItem(STORAGE_KEY, clean);
    }

    params.delete('ref');
    const next = params.toString();
    const url = `${window.location.pathname}${next ? `?${next}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', url);
  } catch {
    // storage/history unavailable — referrals are best-effort
  }
}

export function getStoredReferralCode(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/** The signed-in user's own referral code (creates it on first use). */
export async function getOrCreateReferralCode(userId: string): Promise<string> {
  try {
    const { data, error } = await supabase.rpc('get_or_create_referral_code');
    if (!error && typeof data === 'string' && data.length > 0) {
      return data.toUpperCase();
    }
  } catch {
    // fall through to the local derivation
  }
  return deriveLocalReferralCode(userId);
}

/**
 * Claim a captured referral for a freshly signed-in user. Idempotent: only
 * the first claim is stored (one referral per account, enforced in the DB).
 * Never throws — a failed claim must not break sign-in.
 */
export async function claimPendingReferral(userId: string, metadataCode?: unknown): Promise<void> {
  try {
    const code = getStoredReferralCode() || (typeof metadataCode === 'string' ? metadataCode : null);
    if (!code) return;

    const { data: existing } = await supabase
      .from('referrals')
      .select('id')
      .eq('referred_user_id', userId)
      .maybeSingle();

    if (existing) {
      localStorage.removeItem(STORAGE_KEY);
      return;
    }

    const { error } = await supabase
      .from('referrals')
      .insert({ referral_code: code, referred_user_id: userId });

    // Only clear the stored code when the claim definitively settled so a
    // transient failure can be retried on the next sign-in.
    if (!error) {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // best-effort — never block auth flows
  }
}

/** Referrals the signed-in user has sent (RLS also scopes rows server-side). */
export async function getMyReferrals(): Promise<ReferralRow[]> {
  try {
    const { data, error } = await supabase
      .from('referrals')
      .select('id, status, reward_hours, created_at, rewarded_at')
      .order('created_at', { ascending: false });
    if (error) return [];
    return (data as ReferralRow[]) ?? [];
  } catch {
    return [];
  }
}
