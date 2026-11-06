import {ReferralDashboard} from '../components/ReferralDashboard';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { format } from 'date-fns';
import { AlertCircle, Clock, CreditCard, Crown } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '../components/ui';

interface PaymentRecord {
  id: string;
  date: Date;
  amount: number; // Paystack minor units (cents for USD/KES)
  currency: string;
  reference: string;
}

function formatPaymentAmount(amount: number, currency: string): string {
  // payment_logs stores the Paystack transaction amount in minor units.
  // Both supported pass currencies (KES and USD) have 100 subunits per unit.
  if (currency === 'KES') return `KSh ${new Intl.NumberFormat('en-KE', { maximumFractionDigits: 2 }).format(amount / 100)}`;
  if (currency === 'USD') return `$${(amount / 100).toFixed(2)}`;
  return `${currency} ${(amount / 100).toFixed(2)}`;
}

/** A daily pass is a one-time purchase, not a recurring subscription. */
export function SubscriptionManagement() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [paymentHistory, setPaymentHistory] = useState<PaymentRecord[]>([]);
  const [historyOwnerId, setHistoryOwnerId] = useState<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // The remaining-time label should not freeze if someone leaves the page open.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const expiry = user?.plan_expires_at ? new Date(user.plan_expires_at) : null;
  const validExpiry = expiry && !Number.isNaN(expiry.getTime()) ? expiry : null;
  const isPremium = user?.plan === 'premium' && (!validExpiry || validExpiry.getTime() > now);
  const remainingMs = validExpiry ? Math.max(0, validExpiry.getTime() - now) : null;
  const remainingHours = remainingMs === null ? null : Math.floor(remainingMs / 3_600_000);
  const remainingMinutes = remainingMs === null ? null : Math.floor((remainingMs % 3_600_000) / 60_000);

  useEffect(() => {
    let cancelled = false;
    if (!user?.id) {
      setPaymentHistory([]);
      setHistoryOwnerId(null);
      setLoadingHistory(false);
      return;
    }

    setLoadingHistory(true);
    setHistoryError(null);
    const loadPaymentHistory = async () => {
      try {
        const { data, error } = await supabase
          .from('payment_logs')
          .select('id, amount, currency, reference, created_at')
          .eq('user_id', user.id)
          .eq('status', 'success')
          .order('created_at', { ascending: false })
          .limit(10);

        if (error) throw error;
        if (cancelled) return;
        setHistoryOwnerId(user.id);
        setPaymentHistory((data || []).map((record) => ({
          id: record.id,
          date: new Date(record.created_at),
          amount: record.amount,
          currency: record.currency,
          reference: record.reference,
        })));
      } catch (error) {
        if (cancelled) return;
        console.error('Failed to load payment history:', error);
        setHistoryOwnerId(user.id);
        setPaymentHistory([]);
        setHistoryError('Unable to load payment history. Please try again later.');
      } finally {
        if (!cancelled) setLoadingHistory(false);
      }
    };

    void loadPaymentHistory();
    return () => { cancelled = true; };
  }, [user?.id]);

  return (
    <div className="mx-auto max-w-4xl space-y-10">
      <div>
        <h1 className="section-title text-3xl text-accent-success">Your Premium Pass</h1>
        <p className="mt-2 text-text-secondary">View your pass and payment history.</p>
      </div>

      <Card className={`border-2 ${isPremium ? 'border-emerald-400' : 'border-border'}`}>
        <CardHeader className={isPremium ? 'bg-emerald-900/20' : undefined}>
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-surface-raised">
                <Crown className="h-6 w-6 text-accent" />
              </div>
              <div>
                <CardTitle className="text-xl">{isPremium ? 'Premium Pass Active' : 'No Active Pass'}</CardTitle>
                <p className="text-sm text-text-secondary">One-time daily pass · no recurring charges</p>
              </div>
            </div>
            {isPremium && <Badge variant="success">ACTIVE</Badge>}
          </div>
        </CardHeader>

        {isPremium ? (
          <CardContent className="space-y-6 p-6">
            <div className="grid gap-6 rounded-lg bg-surface-raised p-4 sm:grid-cols-2">
              <div className="space-y-1">
                <div className="text-xs text-text-secondary">TIME REMAINING</div>
                <div className="flex items-center gap-2 text-lg font-semibold text-foreground">
                  <Clock className="h-4 w-4" />
                  {validExpiry ? `${remainingHours}h ${remainingMinutes}m remaining` : 'Expiry time unavailable'}
                </div>
                {validExpiry && (
                  <div className="text-xs text-text-secondary">Ends {format(validExpiry, 'MMM dd, yyyy • hh:mm a')}</div>
                )}
              </div>
              <div className="space-y-1">
                <div className="text-xs text-text-secondary">DAILY PASS OPTIONS</div>
                <div className="text-lg font-semibold text-foreground">KSh 100 or $0.99</div>
                <div className="text-xs text-text-secondary">One-time payment; paid amount below</div>
              </div>
            </div>
            <p className="text-sm text-text-secondary">
              Your pass expires automatically. There is no recurring subscription to cancel.
              Payment dates and references appear in your payment history below.
            </p>
            <Button variant="premium" onClick={() => navigate('/premium')}>
              <Crown className="mr-2 h-4 w-4" /> View Premium Benefits
            </Button>
          </CardContent>
        ) : (
          <CardContent className="p-6 text-center">
            <p className="mb-4 text-text-secondary">You don&apos;t have an active premium pass.</p>
            <Button variant="premium" onClick={() => navigate('/premium')}>
              <Crown className="mr-2 h-4 w-4" /> Explore Premium Passes
            </Button>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader><CardTitle>Payment History</CardTitle></CardHeader>
        <CardContent>
          {loadingHistory || (user?.id && historyOwnerId !== user.id) ? (
            <p className="py-6 text-center text-sm text-text-secondary">Loading payment history...</p>
          ) : historyError ? (
            <div role="alert" className="flex items-center gap-2 py-6 text-sm text-amber-400">
              <AlertCircle className="h-4 w-4 shrink-0" /> {historyError}
            </div>
          ) : paymentHistory.length === 0 ? (
            <p className="py-6 text-center text-sm text-text-secondary">No payment history yet.</p>
          ) : (
            <div className="space-y-3">
              {paymentHistory.map((payment) => (
                <div key={payment.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4 last:border-0 last:pb-0">
                  <div className="flex items-center gap-4">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-raised">
                      <CreditCard className="h-4 w-4 text-accent" />
                    </div>
                    <div>
                      <div className="font-medium">Premium Daily Pass</div>
                      <div className="text-xs text-text-secondary">{format(payment.date, 'MMM dd, yyyy • hh:mm a')}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold">{formatPaymentAmount(payment.amount, payment.currency)}</div>
                    <div className="font-mono text-xs text-text-secondary">Ref: {payment.reference}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <ReferralDashboard />

      <p className="text-center text-xs text-text-secondary">
        Payments are processed by Paystack. Daily passes expire automatically and do not renew.
      </p>
    </div>
  );
}
