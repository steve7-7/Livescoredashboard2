import { useState } from 'react';
import { Check, Copy, Gift, Loader2, Share2, Users, MessageCircle, Twitter } from 'lucide-react';
import { formatCommission } from '../services/referrals';
import { useReferrals } from '../hooks/useReferrals';

/**
 * "Refer & Earn" card for Settings: personal referral link with copy/share
 * controls, pending cash commissions, and a purchase-based explainer.
 */
export function ReferralsSection() {
  const { code, link, referrals, stats, loading, commissions, balances } = useReferrals();
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  const copy = async (text: string, which: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // clipboard unavailable — no-op
    }
  };

  const shareText = link
    ? `Join me on ScoreHub — sign up with my link. I earn 15% cash commission on every Premium pass you buy: ${link}`
    : '';

  const nativeShare = async () => {
    if (!link || !('share' in navigator)) return;
    try {
      await navigator.share({ title: 'ScoreHub referral', text: shareText, url: link });
    } catch {
      // user dismissed or share unsupported — ignore
    }
  };

  return (
    <div className="bg-card rounded-lg p-6 border border-border">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
          <Gift className="w-5 h-5 text-accent" /> Refer &amp; Earn
        </h3>

      </div>

      <p className="text-xs text-foreground mb-4">
        Invite friends to ScoreHub. When they sign up with your link and buy a Premium pass, <span className="text-foreground">you earn 15% cash commission on every Premium pass they buy</span>. Signup alone does not earn a reward.
      </p>

      {loading ? (
        <div className="flex items-center gap-2 text-foreground text-sm py-4">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading your referral code...
        </div>
      ) : (
        <>
          {/* Code + link */}
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <span className="px-3 py-2 rounded-lg bg-surface border border-border font-mono text-lg tracking-[0.2em] text-accent select-all">
                {code}
              </span>
              <button
                type="button"
                onClick={() => code && copy(code, 'code')}
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-surface-raised text-foreground text-sm font-medium hover:bg-muted transition-colors"
                aria-label="Copy referral code"
              >
                {copied === 'code' ? <Check className="w-4 h-4 text-accent" /> : <Copy className="w-4 h-4" />}
                {copied === 'code' ? 'Copied' : 'Copy'}
              </button>
            </div>
            {link && (
              <button
                type="button"
                onClick={() => copy(link, 'link')}
                className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-accent text-accent-foreground text-sm font-medium hover:bg-accent/90 transition-colors"
              >
                {copied === 'link' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied === 'link' ? 'Link copied!' : 'Copy invite link'}
              </button>
            )}
          </div>

          {/* Share buttons */}
          {link && (
            <div className="flex flex-wrap items-center gap-2 mb-5">
              {'share' in navigator && (
                <button
                  type="button"
                  onClick={nativeShare}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-raised border border-border text-foreground text-xs font-medium hover:text-foreground hover:border-accent/40 transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" /> Share
                </button>
              )}
              <a
                href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent/10 border border-accent/30 text-accent text-xs font-medium hover:bg-accent/20 transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
              </a>
              <a
                href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-sky-600/15 border border-sky-500/30 text-sky-300 text-xs font-medium hover:bg-sky-600/25 transition-colors"
              >
                <Twitter className="w-3.5 h-3.5" /> Post on X
              </a>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 mb-4">
            <div className="rounded-lg bg-surface border border-border p-3 text-center">
              <p className="text-xl font-black text-foreground">{stats.total}</p>
              <p className="text-xs text-muted-foreground">Friends joined</p>
            </div>
            <div className="rounded-lg bg-surface border border-border p-3 text-center">
              <p className="text-xl font-black text-accent">15%</p>
              <p className="text-xs text-muted-foreground">Per verified pass purchase</p>
            </div>
          </div>
          <section aria-label="Cash commissions" className="space-y-2">
            <h4 className="text-sm font-semibold text-foreground">Cash commissions</h4>
            {commissions === null ? <p role="status" className="text-sm text-muted-foreground">Commission tracking is unavailable. Earnings cannot be confirmed yet.</p>
              : Object.keys(balances).length === 0 ? <p className="text-sm text-muted-foreground">No cash commissions recorded yet.</p>
              : Object.entries(balances).map(([currency, amounts]) => <div key={currency} className="rounded-lg border border-border bg-surface p-3 text-sm text-foreground">
                <p>Pending: {formatCommission(amounts.pending, currency)}</p>
                <p>Paid: {formatCommission(amounts.paid, currency)}</p>
              </div>)}
            <p className="text-xs text-muted-foreground">Amounts are kept in the purchase currency, rounded down to the nearest minor unit. Pending commissions are not paid out automatically. Add M-Pesa or bank transfer details at KSh 300. Minimum payout request: KSh 3,000, subject to review. Transfers are not automatic; a USD minimum has not been set. Recorded refunds reverse the related commission.</p>
          </section>

          {referrals.length > 0 && (
            <div className="mt-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-foreground mb-2 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" /> Recent referrals
              </p>
              <ul className="divide-y divide-border">
                {referrals.slice(0, 5).map((r) => (
                  <li key={r.id} className="py-2 flex items-center justify-between text-sm">
                    <span className="text-foreground">
                      {new Date(r.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                    </span>
                    <span
                      className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${
                        r.status === 'rewarded'
                          ? 'bg-accent/10 border-accent/30 text-accent'
                          : 'bg-surface-raised border-border text-foreground'
                      }`}
                    >
                      {r.status === 'rewarded' ? 'Legacy premium reward' : 'Referral linked'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default ReferralsSection;
