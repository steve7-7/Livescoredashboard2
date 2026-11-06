import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  buildReferralLink,
  getMyCommissions, commissionTotals, type ReferralCommission,
  getMyReferrals,
  getOrCreateReferralCode,
  type ReferralRow,
} from '../services/referrals';

export interface ReferralStats {
  total: number;
  rewarded: number;
  hoursEarned: number;
}

/**
 * Referral code, share link and stats for the signed-in user.
 * Works without a session (returns nulls) and degrades gracefully when the
 * referrals migration has not been applied yet.
 */
export function useReferrals() {
  const { user } = useAuth();
  const [code, setCode] = useState<string | null>(null);
  const [referrals, setReferrals] = useState<ReferralRow[]>([]);
  const [commissions, setCommissions] = useState<ReferralCommission[] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    if (!user) {
      setCode(null);
      setReferrals([]);
      setCommissions(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setCode(null); setReferrals([]); setCommissions(null);
    (async () => {
      const [c, rows, earnings] = await Promise.all([getOrCreateReferralCode(user.id), getMyReferrals(user.id), getMyCommissions(user.id)]);
      if (cancelled) return;
      setCommissions(earnings);
      setCode(c);
      setReferrals(rows);
      setLoading(false);
    })().catch(() => {
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const link = useMemo(() => (code ? buildReferralLink(code) : null), [code]);

  const stats: ReferralStats = useMemo(() => {
    const rewarded = referrals.filter((r) => r.status === 'rewarded');
    return {
      total: referrals.length,
      rewarded: rewarded.length,
      hoursEarned: rewarded.reduce((sum, r) => sum + (r.reward_hours ?? 24), 0),
    };
  }, [referrals]);

  const balances = useMemo(() => commissionTotals(commissions ?? []), [commissions]);
  return { code, link, referrals, stats, loading, commissions, balances };
}
