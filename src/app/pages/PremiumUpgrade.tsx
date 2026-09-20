import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router';
import { Button, Card, CardContent } from '../components/ui';
import { Check, Crown, ShieldCheck, CreditCard, ExternalLink, RefreshCw, Lock, Clock, Loader2, Star, Sparkles, TrendingUp, Gift, ArrowRight } from 'lucide-react';

declare global {
  interface Window {
    PaystackPop: any;
  }
}

const PAYSTACK_KEY = import.meta.env.VITE_PAYSTACK_PUBLIC_KEY || '';

type PlanCode = 'KES' | 'USD';

interface PlanDef {
  /** Stable id — matches what the edge function expects. */
  id: 'daily_kes' | 'daily_usd';
  /** Paystack currency code. */
  code: PlanCode;
  /** Currency symbol printed on the card. */
  symbol: string;
  /** Major-unit price (KSh 100, $0.99). */
  amount: number;
  /** Minor-unit amount passed to Paystack (kobo / cents). */
  amountInSubunit: number;
  /** Human-readable price label (with symbol). */
  priceLabel: string;
  /** Card eyebrow text. */
  eyebrow: string;
  /** Plan name sent in metadata for webhook/back-office. */
  planName: string;
  /** Badge shown on the card (if any). */
  badge?: string;
  /** Methods line printed in the checkout box. */
  methodsLine: string;
}

/** Kenya Shillings plan — unchanged (M-Pesa, cards, bank, mobile money). */
const PLAN_KES: PlanDef = {
  id: 'daily_kes',
  code: 'KES',
  symbol: 'KSh',
  amount: 100,
  amountInSubunit: 10000,
  priceLabel: 'KSh 100',
  eyebrow: 'Premium Daily Pass',
  planName: 'Premium Daily Pass (KES)',
  badge: '🔥 Best Value',
  methodsLine: 'M-Pesa · Card · Bank transfer · Mobile money',
};

/** US Dollar plan — same 24h access, priced for international users. */
const PLAN_USD: PlanDef = {
  id: 'daily_usd',
  code: 'USD',
  symbol: '$',
  amount: 0.99,
  amountInSubunit: 99, // $0.99 in cents (Paystack sub-unit for USD)
  priceLabel: '$0.99',
  eyebrow: 'Premium Global Pass',
  planName: 'Premium Daily Pass (USD)',
  methodsLine: 'Credit / debit card · Apple Pay · Google Pay',
};

export function PremiumUpgrade() {
  const { user, upgrade, planLoading } = useAuth();
  const navigate = useNavigate();
  const [selectedPlan, setSelectedPlan] = useState<PlanDef>(PLAN_KES);
  const [loadingPaystack, setLoadingPaystack] = useState(false);
  const [scriptLoaded, setScriptLoaded] = useState(false);
  const [scriptError, setScriptError] = useState<string | null>(null);
  const [paymentSuccess, setPaymentSuccess] = useState<any>(null);
  const [activationError, setActivationError] = useState<{ reference: string; message: string } | null>(null);
  const [activating, setActivating] = useState(false);
  const [customPhone, setCustomPhone] = useState('+254701234567');

  useEffect(() => {
    if (window.PaystackPop) {
      setScriptLoaded(true);
      console.log('✓ Paystack script already loaded');
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://js.paystack.co/v1/inline.js';
    script.async = true;
    script.type = 'text/javascript';

    script.onload = () => {
      if (window.PaystackPop) {
        setScriptLoaded(true);
        console.log('✓ Paystack script loaded successfully');
      } else {
        const error = 'PaystackPop not available after script load';
        setScriptError(error);
        console.error(error);
      }
    };

    script.onerror = () => {
      const error = 'Paystack script failed to load. This may be due to an ad blocker or network issue.';
      setScriptError(error);
      console.error(error);
    };

    document.head.appendChild(script);

    return () => {
      // Cleanup: Remove script if component unmounts
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
    };
  }, []);

  if (planLoading) {
    return (
      <div className="flex items-center justify-center py-24 gap-3 text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span className="text-sm">Checking your plan...</span>
      </div>
    );
  }

  if (user?.plan === 'premium') {
    return (
      <div className="max-w-3xl mx-auto text-center py-12 space-y-6">
        <div className="w-20 h-20 bg-amber-900/30 rounded-full flex items-center justify-center mx-auto mb-2">
          <Crown className="w-10 h-10 text-amber-500" />
        </div>
        <h1 className="section-title text-3xl text-foreground">Premium Active! 🎉</h1>
        <p className="text-lg text-slate-400 max-w-xl mx-auto">
          Your daily pass is live for the next 24 hours. Enjoy unlimited access to all premium predictions, live API feeds, expert picks, and global leagues.
        </p>

        {paymentSuccess && (
          <Card className="bg-emerald-900/20 border-emerald-800 text-left max-w-lg mx-auto">
            <CardContent className="p-5 space-y-3">
              <div className="flex items-center gap-2 text-emerald-400 font-bold text-base">
                <ShieldCheck className="w-5 h-5" />
                <span>Paystack Payment Verified Successfully</span>
              </div>
              <div className="text-xs text-slate-300 space-y-1 font-mono bg-white bg-slate-900 p-3 rounded-lg border border-emerald-900/50">
                <div><span className="font-semibold text-slate-500">Reference:</span> {paymentSuccess.reference}</div>
                <div><span className="font-semibold text-slate-500">Status:</span> {paymentSuccess.status || 'success'}</div>
                <div><span className="font-semibold text-slate-500">Amount Paid:</span> {selectedPlan.priceLabel}</div>
                <div><span className="font-semibold text-slate-500">Access:</span> 24 Hours</div>
                <div><span className="font-semibold text-slate-500">Account:</span> {user?.email}</div>
              </div>
              <p className="text-xs text-emerald-400 font-medium">
                A receipt has been sent to your email. Your premium access expires in 24 hours.
              </p>
            </CardContent>
          </Card>
        )}

        <div className="flex gap-3 justify-center">
          <Button onClick={() => navigate('/predictions')} size="lg" className="shadow-lg">
            View Live Premium Picks
          </Button>
        </div>
      </div>
    );
  }

  const handlePaystackCheckout = () => {
    // Require a signed-in user: entitlement is attached to an account, so
    // taking payment from a signed-out visitor would take money without being
    // able to deliver the pass.
    if (!user) {
      alert('Please sign in first — your pass is linked to your account.');
      return;
    }

    if (!window.PaystackPop) {
      console.error('PaystackPop not available. Script may be blocked or not loaded.');
      if (scriptError) {
        alert(`Payment gateway unavailable: ${scriptError}\n\nPlease disable ad blockers and try again, or use the test button below.`);
      } else {
        alert('Paystack gateway is not loaded. Please wait a moment and try again.');
      }
      return;
    }

    if (!PAYSTACK_KEY || (PAYSTACK_KEY.includes('pk_test') === false && PAYSTACK_KEY.includes('pk_live') === false)) {
      console.error('Invalid Paystack key:', PAYSTACK_KEY);
      alert('Payment gateway is not properly configured. Please contact support.');
      return;
    }

    setLoadingPaystack(true);

    try {
      const handler = window.PaystackPop.setup({
        key: PAYSTACK_KEY,
        email: user?.email || 'customer@scorehub.app',
        amount: selectedPlan.amountInSubunit,
        currency: selectedPlan.code,
        ref: 'FP_DAY_' + Math.floor(Math.random() * 1000000000 + 1),
        metadata: {
          // Read by verify-payment and the Paystack webhook to attribute the
          // charge to an account.
          user_id: user?.id,
          plan_name: 'Premium Daily Pass',
          custom_fields: [
            { display_name: 'Member Name', variable_name: 'member_name', value: user?.name || 'ScoreHub Member' },
            { display_name: 'Mobile Number', variable_name: 'mobile_number', value: customPhone },
            { display_name: 'Plan', variable_name: 'plan', value: selectedPlan.planName },
            { display_name: 'Plan ID', variable_name: 'plan_id', value: selectedPlan.id },
          ],
        },
        callback: async (response: any) => {
          const reference: string = response?.reference || response?.ref || '';
          setLoadingPaystack(false);
          setActivationError(null);
          // The server round-trip takes a moment; without this the user sees
          // nothing happen right after paying, which reads as a failed payment.
          setActivating(true);

          // Premium is granted by the server, which re-verifies the payment with
          // Paystack. Only report success once that confirmation comes back.
          try {
            await upgrade(reference);
            setPaymentSuccess({ ...response, reference });
          } catch (err) {
            const message = err instanceof Error
              ? err.message
              : 'We could not activate your pass.';
            setActivationError({ reference, message });
          } finally {
            setActivating(false);
          }
        },
        onClose: () => {
          console.log('Payment popup closed by user');
          setLoadingPaystack(false);
        },
      });

      if (!handler || !handler.openIframe) {
        throw new Error('Paystack handler initialization failed');
      }

      console.log('Opening Paystack iframe...');
      handler.openIframe();
    } catch (err) {
      console.error('Paystack initialization error:', err);
      setLoadingPaystack(false);
      const errorMsg = err instanceof Error ? err.message : 'Unknown error';
      alert(`Payment error: ${errorMsg}\n\nPlease try again or contact support.`);
    }
  };

  /**
   * Dev-only probe for the activation path: send a reference Paystack cannot
   * verify. The server must refuse it — a success here means payment
   * verification is broken and premium can be obtained for free.
   */
  const probeRejectionPath = async () => {
    const fakeReference = 'FP_DAY_FAKE_' + Math.floor(Math.random() * 1000000000 + 1);
    setActivationError(null);
    setPaymentSuccess(null);

    try {
      await upgrade(fakeReference);
      setActivationError({
        reference: fakeReference,
        message: 'SECURITY PROBLEM: the server accepted an unverifiable reference. Payment verification is not working.',
      });
    } catch (err) {
      setActivationError({
        reference: fakeReference,
        message: `Correctly rejected: ${err instanceof Error ? err.message : 'unknown error'}`,
      });
    }
  };

  return (
    <div className="max-w-5xl mx-auto py-6 space-y-8">
      <div className="text-center space-y-4">
        <div className="inline-flex items-center gap-2 bg-gradient-to-r from-emerald-500/10 to-teal-500/10 border border-emerald-500/20 text-emerald-400 px-4 py-1.5 rounded-full text-sm font-semibold">
          <ShieldCheck className="w-4 h-4" /> Official Paystack Gateway — KES &amp; USD
        </div>
        <div className="space-y-3">
          <h1 className="text-4xl sm:text-5xl font-extrabold bg-gradient-to-r from-emerald-400 to-teal-400 bg-clip-text text-transparent">
            Unlock Premium Access
          </h1>
          <p className="text-xl text-white max-w-2xl mx-auto leading-relaxed">
            Get instant access to unlimited expert predictions, premium picks, and advanced features — pay in Kenyan Shillings or US Dollars.
          </p>
        </div>

        {/* Trust Signals */}
        <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
            <Star className="w-4 h-4 text-amber-300 fill-amber-300" />
            <span className="text-amber-300">Trusted by 500+ users</span>
          </div>
          <div className="w-px h-4 bg-slate-700" />
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
            <TrendingUp className="w-4 h-4 text-lime-400" />
            <span className="text-lime-400">24-hour access</span>
          </div>
          <div className="w-px h-4 bg-slate-700" />
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
            <Lock className="w-4 h-4 text-cyan-400" />
            <span className="text-white">100% Secure</span>
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5 max-w-6xl mx-auto">
        {/* Free Plan */}
        <Card className="flex flex-col opacity-80 hover:opacity-100 transition-opacity">
          <div className="p-5 border-b border-border">
            <h3 className="text-lg font-bold text-slate-200">Free Tier</h3>
            <div className="mt-4">
              <span className="text-4xl font-extrabold text-white">KSh 0</span>
            </div>
            <p className="mt-2 text-sm text-text-secondary">Limited daily picks.</p>
          </div>
          <CardContent className="flex-1 flex flex-col justify-between pt-5">
            <ul className="space-y-2.5 mb-6">
              {['2 Basic Predictions daily', 'Standard Leagues only', 'Basic odds display'].map((feature, i) => (
                <li key={i} className="flex items-start text-sm">
                  <Check className="w-4 h-4 text-slate-400 shrink-0 mr-3 mt-0.5" />
                  <span className="text-slate-300">{feature}</span>
                </li>
              ))}
            </ul>
            <Button variant="outline" className="w-full h-11 font-semibold" disabled>
              Your Current Plan
            </Button>
          </CardContent>
        </Card>

        {/* Premium Daily Pass — KES */}
        <Card className={`flex flex-col relative overflow-hidden transition-all cursor-pointer ${selectedPlan.id === PLAN_KES.id ? 'border-emerald-500/60 shadow-xl shadow-emerald-500/10 ring-2 ring-emerald-500/40' : 'border-border hover:border-emerald-500/30'}`}
              onClick={() => setSelectedPlan(PLAN_KES)}>
          {PLAN_KES.badge && (
            <div className="absolute top-0 right-0 bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-xs font-black px-4 py-1 rounded-bl-lg uppercase tracking-wider shadow">
              {PLAN_KES.badge}
            </div>
          )}
          <div className="p-5 bg-gradient-to-br from-emerald-900/10 to-teal-900/10 border-b border-emerald-500/20">
            <div className="flex items-center gap-2 text-emerald-500 mb-1">
              <Crown className="w-5 h-5" />
              <h3 className="text-lg font-bold text-emerald-400">{PLAN_KES.eyebrow}</h3>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-4xl font-black text-white">{PLAN_KES.priceLabel}</span>
              <span className="text-slate-400 font-medium flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> / 24 hours
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">One-time payment · Kenya Shillings · expires in 24 hours</p>
          </div>

          <CardContent className="flex-1 flex flex-col pt-5 space-y-4">
            <ul className="flex-1 space-y-2">
              {[
                'Unlimited live feed picks',
                'All global leagues',
                'Advanced market filters (BTTS, Over/Under)',
                'Expert rationale on every pick',
              ].map((feature) => (
                <li key={feature} className="flex items-start gap-2.5 text-sm">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span className="text-slate-200">{feature}</span>
                </li>
              ))}
            </ul>

            {/* Checkout Settings */}
            <div className="space-y-3 bg-slate-900/50 p-3.5 rounded-xl border border-slate-800 text-xs">
              <div className="flex items-center justify-between font-semibold text-slate-300 border-b border-slate-800 pb-2">
                <span className="flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-emerald-500" /> Paystack Checkout
                </span>
                <span className="text-emerald-400 flex items-center gap-1">
                  <Lock className="w-3 h-3" /> Secure 256-bit SSL
                </span>
              </div>

              <div className="space-y-2.5 pt-0.5">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider mb-1">Mobile Phone (For Alerts)</label>
                  <input
                    type="text"
                    value={customPhone}
                    onChange={(e) => setCustomPhone(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-white bg-slate-800 px-3 py-1.5 text-slate-200 focus:ring-2 focus:ring-emerald-500 outline-none text-xs"
                    placeholder="+254 701 234 567"
                  />
                </div>
              </div>

              <p className="pt-1 text-[11px] text-slate-400">
                {selectedPlan.methodsLine}
              </p>
            </div>

            <div className="space-y-2.5 pt-1">
              {activating && (
                <div
                  role="status"
                  aria-live="polite"
                  className="p-3 bg-slate-800/60 border border-slate-700 rounded-lg flex items-center gap-2"
                >
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                  <p className="text-xs text-slate-300">
                    Confirming your payment… please don&apos;t close this page.
                  </p>
                </div>
              )}

              {activationError && (
                <div
                  role="alert"
                  className="p-3 bg-red-900/20 border border-red-800 rounded-lg space-y-1"
                >
                  <p className="text-xs text-red-200 font-semibold">
                    We could not activate your pass
                  </p>
                  <p className="text-xs text-red-200/90">{activationError.message}</p>
                  {activationError.reference && (
                    <p className="text-[11px] font-mono text-red-200/80 break-all">
                      Reference: {activationError.reference}
                    </p>
                  )}
                  <p className="text-[11px] text-red-200/70">
                    Keep this reference and contact support — if you were charged, your
                    payment can still be credited.
                  </p>
                </div>
              )}

              {!user && (
                <div className="p-3 bg-slate-800/60 border border-slate-700 rounded-lg">
                  <p className="text-xs text-slate-300">
                    <span className="font-semibold">Sign in to continue.</span> Your pass is
                    linked to your account so it follows you across devices.
                  </p>
                </div>
              )}

              {scriptError && (
                <div className="p-3 bg-amber-900/20 border border-amber-800 rounded-lg">
                  <p className="text-xs text-amber-200">
                    <span className="font-semibold">⚠️ Gateway Issue:</span> {scriptError}
                  </p>
                  <p className="text-xs text-amber-300 mt-1">
                    Try disabling ad blockers or use the test button below.
                  </p>
                </div>
              )}
              <Button
                variant="premium"
                className="w-full text-base h-12 flex items-center justify-center gap-2 shadow-lg hover:shadow-xl hover:shadow-emerald-500/20 transition-all font-bold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 disabled:opacity-50 disabled:cursor-not-allowed"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedPlan(PLAN_KES);
                  requestAnimationFrame(() => handlePaystackCheckout());
                }}
                disabled={loadingPaystack || activating || !user}
              >
                {activating && selectedPlan.id === PLAN_KES.id ? (
                  <><RefreshCw className="w-5 h-5 animate-spin" /> Confirming payment...</>
                ) : loadingPaystack && selectedPlan.id === PLAN_KES.id ? (
                  <><RefreshCw className="w-5 h-5 animate-spin" /> Processing...</>
                ) : !scriptLoaded && !scriptError ? (
                  <><RefreshCw className="w-5 h-5 animate-spin" /> Loading Gateway...</>
                ) : (
                  <><Sparkles className="w-5 h-5" /> Unlock with KSh {PLAN_KES.amount} <ExternalLink className="w-4 h-4 ml-1 opacity-80" /></>
                )}
              </Button>

              {/* Dev-only. There is deliberately no user-facing way to grant a
                  pass: entitlement is written by the server after Paystack
                  verification (see supabase/functions/verify-payment). */}
              {import.meta.env.DEV && (
                <button
                  type="button"
                  onClick={probeRejectionPath}
                  className="w-full text-center text-[11px] text-slate-500 underline-offset-2 hover:text-amber-400 hover:underline"
                >
                  Dev only: send an unverifiable reference (must be rejected)
                </button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Premium Global Pass — USD */}
        <Card
          className={`flex flex-col relative overflow-hidden transition-all cursor-pointer ${selectedPlan.id === PLAN_USD.id ? 'border-sky-500/60 shadow-xl shadow-sky-500/10 ring-2 ring-sky-500/40' : 'border-border hover:border-sky-500/30'}`}
          onClick={() => setSelectedPlan(PLAN_USD)}
        >
          <div className="absolute top-0 right-0 bg-gradient-to-r from-sky-500 to-blue-600 text-white text-xs font-black px-4 py-1 rounded-bl-lg uppercase tracking-wider shadow">
            🌍 Global
          </div>
          <div className="p-5 bg-gradient-to-br from-sky-900/10 to-blue-900/10 border-b border-sky-500/20">
            <div className="flex items-center gap-2 text-sky-400 mb-1">
              <Crown className="w-5 h-5" />
              <h3 className="text-lg font-bold text-sky-300">{PLAN_USD.eyebrow}</h3>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-4xl font-black text-white">{PLAN_USD.priceLabel}</span>
              <span className="text-slate-400 font-medium flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> / 24 hours
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">One-time payment · US Dollars · expires in 24 hours</p>
          </div>

          <CardContent className="flex-1 flex flex-col pt-5 space-y-4">
            <ul className="flex-1 space-y-2">
              {[
                'Everything in the Kenya pass',
                'All global leagues and markets',
                'International cards · Apple Pay · Google Pay',
                'Instant activation after checkout',
              ].map((feature) => (
                <li key={feature} className="flex items-start gap-2.5 text-sm">
                  <Check className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                  <span className="text-slate-200">{feature}</span>
                </li>
              ))}
            </ul>

            <div className="space-y-3 bg-slate-900/50 p-3.5 rounded-xl border border-slate-800 text-xs">
              <div className="flex items-center justify-between font-semibold text-slate-300 border-b border-slate-800 pb-2">
                <span className="flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-sky-500" /> International Checkout
                </span>
                <span className="text-sky-400 flex items-center gap-1">
                  <Lock className="w-3 h-3" /> Secure 256-bit SSL
                </span>
              </div>
              <p className="pt-1 text-[11px] text-slate-400">{PLAN_USD.methodsLine}</p>
            </div>

            <Button
              variant="premium"
              className="w-full text-base h-12 flex items-center justify-center gap-2 shadow-lg font-bold bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-700 hover:to-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedPlan(PLAN_USD);
                // Defer to next tick so state commits before opening.
                requestAnimationFrame(() => handlePaystackCheckout());
              }}
              disabled={loadingPaystack || activating || !user}
            >
              {activating && selectedPlan.id === PLAN_USD.id ? (
                <><RefreshCw className="w-5 h-5 animate-spin" /> Confirming payment...</>
              ) : loadingPaystack && selectedPlan.id === PLAN_USD.id ? (
                <><RefreshCw className="w-5 h-5 animate-spin" /> Processing...</>
              ) : (
                <><Sparkles className="w-5 h-5" /> Unlock with ${PLAN_USD.amount} <ExternalLink className="w-4 h-4 ml-1 opacity-80" /></>
              )}
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Paystack Info Banner */}
      <Card className="bg-slate-900 text-slate-300 border-none overflow-hidden max-w-4xl mx-auto">
        <CardContent className="p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-5">
          <div className="space-y-2 text-center sm:text-left">
            <div className="flex items-center justify-center sm:justify-start gap-2 text-white font-bold text-lg">
              <ShieldCheck className="w-6 h-6 text-emerald-400" />
              <span>Enterprise Grade Security by Paystack</span>
            </div>
            <p className="text-slate-400 text-sm leading-relaxed max-w-xl">
              Paystack is a PCI-DSS Level 1 compliant payment provider. Your card details are never stored on ScoreHub servers. Pay in Kenyan Shillings (M-Pesa, cards, bank transfers, mobile money) or US Dollars (international cards, Apple Pay, Google Pay).
            </p>
          </div>
          <div className="flex flex-col items-center gap-2 shrink-0 bg-white/5 p-4 rounded-xl border border-white/10 w-full sm:w-auto text-center">
            <span className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Secured &amp; Verified</span>
            <div className="flex items-center gap-2 text-white font-black text-xl tracking-tight">
              <span className="bg-blue-600 text-white px-2 py-0.5 rounded text-base font-bold">P</span>
              <span>paystack</span>
            </div>
            <span className="text-[11px] text-emerald-400 font-medium">SSL / PCI-DSS Level 1</span>
          </div>
        </CardContent>
      </Card>

      {/* FAQ / Benefits */}
      <div className="max-w-4xl mx-auto">
        <div className="text-center mb-6">
          <h2 className="text-2xl font-bold text-white mb-2">Common Questions</h2>
          <p className="text-slate-400">Everything you need to know about Premium access</p>
        </div>
        <div className="grid md:grid-cols-2 gap-4">
          {[
            {
              q: 'Is this a subscription?',
              a: 'No. Premium is a one-time 24-hour pass. No auto-renewal or hidden charges.'
            },
            {
              q: 'What payment methods do you accept?',
              a: 'We accept M-Pesa, credit/debit cards, bank transfers, and mobile money in KES via Paystack. International users can pay in USD with Visa/Mastercard, Apple Pay or Google Pay.'
            },
            {
              q: 'Can I pay in US Dollars?',
              a: 'Yes. Pick the Premium Global Pass ($0.99) at checkout — Paystack handles the currency conversion and your pass activates immediately after payment.'
            },
            {
              q: 'When does my access expire?',
              a: 'Your premium access expires exactly 24 hours after successful payment.'
            },
            {
              q: 'Can I get a refund?',
              a: 'Contact our support team within 24 hours for issues with payment or access.'
            },
            {
              q: 'Is my payment secure?',
              a: 'Yes. Paystack uses PCI-DSS Level 1 compliance. Your card data never touches our servers.'
            },
            {
              q: 'Do I get support?',
              a: 'Premium members get priority support via email and Discord community access.'
            },
          ].map((faq, i) => (
            <Card key={i} className="bg-slate-800 border-slate-700">
              <CardContent className="p-3.5">
                <h3 className="font-semibold text-white text-sm mb-2">{faq.q}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">{faq.a}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>

      {/* Refer & earn promo */}
      <div className="mt-2 rounded-2xl border border-emerald-500/25 bg-gradient-to-r from-emerald-500/10 via-slate-800/60 to-accent/10 p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
              <Gift className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white sm:text-base">Want Premium for free?</h3>
              <p className="text-sm text-slate-400">
                Refer a friend — when they sign up with your link, <span className="text-slate-200">you both get 24h of Premium</span>. Rewards stack.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/settings')}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition-transform hover:scale-[1.02] active:scale-[0.98]"
          >
            Get my referral link
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
