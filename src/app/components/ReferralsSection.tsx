import { useState } from 'react';
import { Check, Copy, Gift, Loader2, Share2, Users, Clock, MessageCircle, Twitter } from 'lucide-react';
import { useReferrals } from '../hooks/useReferrals';

/**
 * "Refer & Earn" card for Settings: personal referral link with copy/share
 * controls, reward stats, and a short explainer. Both the inviter and the
 * friend get +24h premium per successful referral.
 */
export function ReferralsSection() {
  const { code, link, referrals, stats, loading } = useReferrals();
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
    ? `Join me on ScoreHub — sign up with my link and we both get 24h of Premium for free: ${link}`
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
    <div className="bg-slate-800 rounded-lg p-6 border border-slate-700">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-bold text-white flex items-center gap-2">
          <Gift className="w-5 h-5 text-emerald-400" /> Refer &amp; Earn
        </h3>
        {stats.rewarded > 0 && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
            <Clock className="w-3 h-3" /> +{stats.hoursEarned}h premium earned
          </span>
        )}
      </div>

      <p className="text-xs text-slate-400 mb-4">
        Invite friends to ScoreHub. When they sign up with your link, <span className="text-slate-200">you both get 24 hours of Premium</span> — free. Rewards stack with every friend who joins.
      </p>

      {loading ? (
        <div className="flex items-center gap-2 text-slate-400 text-sm py-4">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading your referral code...
        </div>
      ) : (
        <>
          {/* Code + link */}
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <span className="px-3 py-2 rounded-lg bg-slate-900/60 border border-slate-600 font-mono text-lg tracking-[0.2em] text-emerald-300 select-all">
                {code}
              </span>
              <button
                type="button"
                onClick={() => code && copy(code, 'code')}
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-700 text-white text-sm font-medium hover:bg-slate-600 transition-colors"
                aria-label="Copy referral code"
              >
                {copied === 'code' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                {copied === 'code' ? 'Copied' : 'Copy'}
              </button>
            </div>
            {link && (
              <button
                type="button"
                onClick={() => copy(link, 'link')}
                className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors"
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-700/60 border border-slate-600 text-slate-200 text-xs font-medium hover:text-white hover:border-slate-500 transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" /> Share
                </button>
              )}
              <a
                href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-600/15 border border-emerald-500/30 text-emerald-300 text-xs font-medium hover:bg-emerald-600/25 transition-colors"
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

          {/* Stats */}
          <div className="grid grid-cols-3 gap-3 mb-2">
            <div className="rounded-lg bg-slate-900/50 border border-slate-700 p-3 text-center">
              <p className="text-xl font-black text-white">{stats.total}</p>
              <p className="text-[11px] uppercase tracking-wider text-slate-500">Friends joined</p>
            </div>
            <div className="rounded-lg bg-slate-900/50 border border-slate-700 p-3 text-center">
              <p className="text-xl font-black text-emerald-300">{stats.rewarded}</p>
              <p className="text-[11px] uppercase tracking-wider text-slate-500">Rewards earned</p>
            </div>
            <div className="rounded-lg bg-slate-900/50 border border-slate-700 p-3 text-center">
              <p className="text-xl font-black text-blue-300">{stats.hoursEarned}h</p>
              <p className="text-[11px] uppercase tracking-wider text-slate-500">Premium time</p>
            </div>
          </div>

          {referrals.length > 0 && (
            <div className="mt-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" /> Recent referrals
              </p>
              <ul className="divide-y divide-slate-700/60">
                {referrals.slice(0, 5).map((r) => (
                  <li key={r.id} className="py-2 flex items-center justify-between text-sm">
                    <span className="text-slate-400">
                      {new Date(r.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                    </span>
                    <span
                      className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${
                        r.status === 'rewarded'
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          : 'bg-slate-700/60 border-slate-600 text-slate-300'
                      }`}
                    >
                      {r.status === 'rewarded' ? `+${r.reward_hours}h premium` : r.status}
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
