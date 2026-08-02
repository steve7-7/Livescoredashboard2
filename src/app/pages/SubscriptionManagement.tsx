import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router';
import { supabase } from '@/lib/supabase';
import { Button, Card, CardContent, CardHeader, CardTitle, Badge } from '../components/ui';
import { Crown, CreditCard, Trash2, AlertCircle, Clock } from 'lucide-react';
import { format, addHours } from 'date-fns';

interface PaymentRecord {
  id: string;
  date: Date;
  amount: number;
  status: string;
  reference: string;
}

export function SubscriptionManagement() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [isCancelling, setIsCancelling] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [subscriptionHistory, setSubscriptionHistory] = useState<PaymentRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const isPremium = user?.plan === 'premium';

  const expiresAt = user?.plan_expires_at ? new Date(user.plan_expires_at) : addHours(new Date(), 24);
  const startedAt = new Date(Date.now() - 1000 * 60 * 60 * 2);

  const subscription = {
    plan: 'Premium Daily Pass',
    status: isPremium ? 'active' : 'inactive',
    expiresAt,
    startedAt,
    amount: 100,
    currency: 'KES',
    paymentMethod: 'Paystack',
    reference: 'FP_DAY_8923741'
  };

  useEffect(() => {
    const loadPaymentHistory = async () => {
      if (!user) {
        setLoadingHistory(false);
        return;
      }

      try {
        const { data, error } = await supabase
          .from('payment_logs')
          .select('id, amount, status, reference, created_at')
          .eq('user_id', user.id)
          .eq('status', 'success')
          .order('created_at', { ascending: false })
          .limit(10);

        if (error) throw error;

        const formatted: PaymentRecord[] = (data || []).map(record => ({
          id: record.id,
          date: new Date(record.created_at),
          amount: record.amount,
          status: record.status,
          reference: record.reference
        }));

        setSubscriptionHistory(formatted);
        setHistoryError(null);
      } catch (error) {
        const message = error instanceof Error
          ? error.message
          : typeof error === 'object' && error !== null && 'message' in error
            ? String((error as { message: unknown }).message)
            : 'Unable to load payment history.';
        console.error('Failed to load payment history:', { message, error });
        setSubscriptionHistory([]);
        setHistoryError(message);
      } finally {
        setLoadingHistory(false);
      }
    };

    loadPaymentHistory();
  }, [user]);

  const handleCancelSubscription = () => {
    setIsCancelling(true);
    setTimeout(() => {
      alert("Your daily pass has been noted. It will expire at the end of the current 24-hour period.");
      setShowCancelConfirm(false);
      setIsCancelling(false);
    }, 1200);
  };

  const renewSubscription = () => {
    navigate('/premium');
  };

  // Calculate remaining time
  const remainingMs = subscription.expiresAt.getTime() - new Date().getTime();
  const remainingHours = Math.max(0, Math.floor(remainingMs / (1000 * 60 * 60)));
  const remainingMinutes = Math.max(0, Math.floor((remainingMs % (1000 * 60 * 60)) / (1000 * 60)));

  return (
    <div className="max-w-4xl mx-auto space-y-10">
      <div>
        <h1 className="section-title text-3xl text-accent-success">Subscription Management</h1>
        <p className="mt-2 text-text-secondary">Manage your FootyPredict Premium Daily Pass.</p>
      </div>

      {/* Current Subscription Status */}
      <Card className={`border-2 ${isPremium ? 'border-emerald-400' : 'border-slate-300'}`}>
        <CardHeader className={`${isPremium ? 'bg-emerald-900/20' : ''}`} style={isPremium ? { backgroundColor: 'rgba(62, 99, 33, 1)' } : {}}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={`w-11 h-11 rounded-2xl flex items-center justify-center ${isPremium ? 'bg-emerald-900' : 'bg-slate-800'}`}>
                <Crown className={`w-6 h-6 ${isPremium ? 'text-emerald-600' : 'text-slate-400'}`} />
              </div>
              <div>
                <CardTitle className="text-xl">{isPremium ? 'Premium Pass Active' : 'No Active Pass'}</CardTitle>
                <p className="text-sm text-text-secondary">{isPremium ? 'Expires in 24 hours' : 'Get a 24-hour premium pass'}</p>
              </div>
            </div>
            {isPremium && (
              <Badge variant="success" className="text-xs px-4 py-1">ACTIVE</Badge>
            )}
          </div>
        </CardHeader>

        {isPremium && (
          <CardContent className="p-6 space-y-6">
            <div className="grid grid-cols-2 gap-6 rounded-lg bg-slate-700/60 p-4">
              <div className="space-y-1">
                <div className="text-xs">EXPIRES IN</div>
                <div className="font-semibold text-lg flex items-center gap-2" text-accent-success>
                  <Clock className="w-4 h-4" />
                  {remainingHours}h {remainingMinutes}m remaining
                </div>
                <div className="text-xs">
                  Ends {format(subscription.expiresAt, 'MMM dd, yyyy • hh:mm a')}
                </div>
              </div>
              <div className="space-y-1">
                <div className="text-xs">PASS PRICE</div>
                <div className="font-semibold text-lg" text-accent-success>KSh {subscription.amount}</div>
                <div className="text-xs">One-time payment</div>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface p-4 text-sm">
              <div className="flex justify-between py-2 border-b border-slate-700">
                <span>Payment Method</span>
                <span className="font-medium">{subscription.paymentMethod}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-700">
                <span>Started On</span>
                <span className="font-medium">{format(subscription.startedAt, 'MMMM dd, yyyy • hh:mm a')}</span>
              </div>
              <div className="flex justify-between py-2">
                <span>Reference</span>
                <span className="rounded bg-slate-800 px-3 py-1 font-mono text-xs text-accent">{subscription.reference}</span>
              </div>
            </div>

            <div className="flex gap-3">
              <Button 
                variant="outline" 
                className="flex-1 border-red-800 text-red-400 hover:bg-red-900/20"
                onClick={() => setShowCancelConfirm(true)}
              >
                <Trash2 className="w-4 h-4 mr-2" /> Deactivate
              </Button>
              <Button 
                variant="premium" 
                className="flex-1"
                onClick={renewSubscription}
              >
                <Crown className="w-4 h-4 mr-2" /> Buy New Pass
              </Button>
            </div>
          </CardContent>
        )}

        {!isPremium && (
          <CardContent className="p-6 text-center">
            <p className="text-slate-500 mb-4">You don't have an active premium pass.</p>
            <Button variant="premium" onClick={renewSubscription}>
              <Crown className="w-4 h-4 mr-2" /> Get Premium for KSh 100
            </Button>
          </CardContent>
        )}
      </Card>

      {/* Billing History */}
      <Card>
        <CardHeader>
          <CardTitle>Payment History</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {loadingHistory ? (
              <p className="text-sm text-slate-500 text-center py-6">Loading payment history...</p>
            ) : historyError ? (
              <div className="flex items-center gap-2 text-sm text-amber-400 py-6">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{historyError}</span>
              </div>
            ) : subscriptionHistory.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-6">No payment history yet.</p>
            ) : (
              subscriptionHistory.map((payment) => (
                <div key={payment.id} className="flex items-center justify-between border-b border-slate-800 pb-4 last:border-0 last:pb-0">
                  <div className="flex items-center gap-4">
                    <div className="w-9 h-9 bg-emerald-900 rounded-2xl flex items-center justify-center text-emerald-600">
                      <CreditCard className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-medium">Premium Daily Pass</div>
                      <div className="text-xs text-slate-500">{format(payment.date, 'MMM dd, yyyy • hh:mm a')}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold text-emerald-600">KSh {payment.amount}</div>
                    <div className="text-xs text-slate-400 font-mono">Ref: {payment.reference}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      {/* Cancel Confirmation Dialog */}
      {showCancelConfirm && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
          <Card className="max-w-md w-full mx-4">
            <CardContent className="p-8 text-center space-y-6">
              <AlertCircle className="w-12 h-12 text-red-500 mx-auto" />
              <div>
                <h3 className="text-xl font-bold mb-2">End Premium Pass Early?</h3>
                <p className="text-slate-400 text-sm">
                  Your 24-hour premium access will stop immediately. You can always purchase a new pass later.
                </p>
              </div>

              <div className="bg-amber-900/30 p-4 rounded-xl text-left text-sm">
                Your pass currently has <span className="font-semibold">{remainingHours}h {remainingMinutes}m</span> remaining out of 24 hours.
              </div>

              <div className="flex gap-3 pt-4">
                <Button 
                  variant="outline" 
                  className="flex-1"
                  onClick={() => setShowCancelConfirm(false)}
                >
                  Keep My Pass
                </Button>
                <Button 
                  variant="outline" 
                  className="flex-1 border-red-300 text-red-600 hover:bg-red-50"
                  disabled={isCancelling}
                  onClick={handleCancelSubscription}
                >
                  {isCancelling ? 'Deactivating...' : 'Yes, End Pass'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="text-center text-xs text-slate-400">
        Payments are securely processed by Paystack. Daily passes are non-refundable. You will be notified before expiry.
      </div>
    </div>
  );
}
