import React, { useState, useEffect } from 'react';
import { X, Mail, Lock, User, Eye, EyeOff, TrendingUp, Loader2, CheckCircle, ArrowLeft } from 'lucide-react';
import { useAuth } from '@/app/context/AuthContext';

type Mode = 'signin' | 'signup' | 'forgot';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
}

function friendlyError(msg: string): string {
  if (msg.includes('Invalid login credentials')) return 'Incorrect email or password.';
  if (msg.includes('Email not confirmed')) return 'Please confirm your email before signing in. Check your inbox.';
  if (msg.includes('User already registered')) return 'An account with this email already exists. Try signing in.';
  if (msg.includes('Password should be')) return 'Password must be at least 6 characters.';
  if (msg.includes('Unable to validate email')) return 'Please enter a valid email address.';
  if (msg.includes('rate limit')) return 'Too many attempts. Please wait a moment and try again.';
  return msg;
}

export default function AuthModal({ open, onClose }: AuthModalProps) {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<Mode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!open) return null;

  const reset = (nextMode?: Mode) => {
    setError(null);
    setSuccess(null);
    setLoading(false);
    if (nextMode) setMode(nextMode);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    if (mode === 'signup') {
      const { error } = await signUp(email, password, displayName);
      setLoading(false);
      if (error) {
        setError(friendlyError(error.message));
      } else {
        setSuccess('signup');
      }
    } else if (mode === 'signin') {
      const { error } = await signIn(email, password);
      setLoading(false);
      if (error) {
        setError(friendlyError(error.message));
      } else {
        reset();
        onClose();
      }
    } else if (mode === 'forgot') {
      try {
        const { createClient } = await import('@supabase/supabase-js');
        const { projectId, publicAnonKey } = await import('/utils/supabase/info');
        const sb = createClient(`https://${projectId}.supabase.co`, publicAnonKey);
        const { error } = await sb.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin,
        });
        if (error) {
          setError(friendlyError(error.message));
        } else {
          setSuccess('forgot');
        }
      } catch {
        setError('Unable to reach the authentication service. Please try again.');
      } finally {
        setLoading(false);
      }
    }
  };

  // ── Success screens ──────────────────────────────────────────────────────────
  if (success === 'signup') {
    return (
      <ModalShell onClose={onClose}>
        <div className="text-center py-4">
          <div className="w-14 h-14 bg-emerald-500/10 border border-emerald-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <CheckCircle className="w-7 h-7 text-emerald-400" />
          </div>
          <h3 className="text-lg font-semibold text-white mb-2">Check your email</h3>
          <p className="text-sm text-white mb-6">
            We sent a confirmation link to{' '}
            <span className="text-accent">{email}</span>.<br />
            Click it to activate your account, then sign in.
          </p>
          <button
            onClick={() => { reset('signin'); }}
            className="w-full py-2.5 rounded-xl bg-accent/10 border border-accent/20 text-accent text-sm font-medium hover:bg-accent/20 transition-all"
          >
            Go to Sign In
          </button>
        </div>
      </ModalShell>
    );
  }

  if (success === 'forgot') {
    return (
      <ModalShell onClose={onClose}>
        <div className="text-center py-4">
          <div className="w-14 h-14 bg-blue-500/10 border border-blue-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <Mail className="w-7 h-7 text-blue-400" />
          </div>
          <h3 className="text-lg font-semibold text-white mb-2">Reset link sent</h3>
          <p className="text-sm text-white mb-6">
            Check <span className="text-accent">{email}</span> for a password reset link.
          </p>
          <button
            onClick={() => { reset('signin'); }}
            className="w-full py-2.5 rounded-xl bg-accent/10 border border-accent/20 text-accent text-sm font-medium hover:bg-accent/20 transition-all"
          >
            Back to Sign In
          </button>
        </div>
      </ModalShell>
    );
  }

  // ── Forms ────────────────────────────────────────────────────────────────────
  return (
    <ModalShell onClose={onClose}>
      {/* Mode toggle — only for signin / signup */}
      {mode !== 'forgot' && (
        <div className="flex gap-1 p-1 bg-white/5 rounded-xl mb-6">
          {(['signin', 'signup'] as const).map((m) => (
            <button
              key={m}
              onClick={() => reset(m)}
              className={`flex-1 py-2 rounded-lg text-sm font-medium transition-all ${
                mode === m ? 'bg-accent text-background' : 'text-white hover:text-white'
              }`}
            >
              {m === 'signin' ? 'Sign In' : 'Create Account'}
            </button>
          ))}
        </div>
      )}

      {mode === 'forgot' && (
        <div className="mb-6">
          <button
            onClick={() => reset('signin')}
            className="flex items-center gap-1.5 text-xs text-white hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
          </button>
          <h3 className="text-lg font-semibold text-white mt-3">Reset your password</h3>
          <p className="text-sm text-white mt-1">Enter your email and we'll send a reset link.</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === 'signup' && (
          <Field label="Display Name">
            <FieldIcon><User className="w-4 h-4 text-white" /></FieldIcon>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
              className={inputCls}
            />
          </Field>
        )}

        <Field label="Email">
          <FieldIcon><Mail className="w-4 h-4 text-white" /></FieldIcon>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            required
            className={inputCls}
          />
        </Field>

        {mode !== 'forgot' && (
          <Field label="Password">
            <FieldIcon><Lock className="w-4 h-4 text-white" /></FieldIcon>
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'signup' ? 'Min. 6 characters' : 'Your password'}
              required
              minLength={mode === 'signup' ? 6 : undefined}
              className={`${inputCls} pr-10`}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-white hover:text-white transition-colors"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </Field>
        )}

        {error && (
          <div className="px-3 py-2.5 bg-red-500/10 border border-red-500/20 rounded-xl text-xs text-red-400">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-accent to-accent-deep text-white text-sm font-semibold hover:opacity-90 active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-lg shadow-accent/20 mt-2"
        >
          {loading ? (
            <><Loader2 className="w-4 h-4 animate-spin" />
              {mode === 'signin' ? 'Signing in…' : mode === 'signup' ? 'Creating account…' : 'Sending link…'}
            </>
          ) : (
            mode === 'signin' ? 'Sign In' : mode === 'signup' ? 'Create Account' : 'Send Reset Link'
          )}
        </button>
      </form>

      {/* Footer links */}
      <div className="mt-5 space-y-2 text-center text-xs text-white">
        {mode === 'signin' && (
          <>
            <p>
              {"Don't have an account? "}
              <button onClick={() => reset('signup')} className="text-accent hover:underline font-medium">Sign up</button>
            </p>
            <p>
              <button onClick={() => reset('forgot')} className="text-white hover:text-white hover:underline transition-colors">
                Forgot password?
              </button>
            </p>
          </>
        )}
        {mode === 'signup' && (
          <p>
            {'Already have an account? '}
            <button onClick={() => reset('signin')} className="text-accent hover:underline font-medium">Sign in</button>
          </p>
        )}
      </div>
    </ModalShell>
  );
}

// ── Shared layout helpers ─────────────────────────────────────────────────────

const inputCls =
  'w-full pl-10 pr-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm text-white placeholder-white/80 focus:outline-none focus:border-accent/50 focus:bg-white/8 transition-all';

function ModalShell({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  // Escape closes the modal; lock body scroll while open
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Sign in to ScoreHub"
    >
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md bg-surface border border-white/10 rounded-2xl shadow-2xl max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain">
        <div className="h-1 w-full bg-gradient-to-r from-accent via-accent-deep to-accent-success" />
        <button
          onClick={onClose}
          aria-label="Close sign in"
          className="absolute top-2 right-2 min-h-11 min-w-11 flex items-center justify-center p-2.5 rounded-lg text-white hover:text-white hover:bg-white/10 transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <X className="w-4 h-4" />
        </button>
        <div className="p-5 sm:p-8">
          {/* Logo */}
          <div className="flex items-center gap-3 mb-8">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-accent to-accent-deep flex items-center justify-center shadow-lg shadow-accent/20">
              <TrendingUp className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white tracking-tight">
                Score<span className="text-accent">Hub</span>
              </h1>
              <p className="text-[10px] text-white -mt-0.5 tracking-widest uppercase">Live Sports</p>
            </div>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-white mb-1.5">{label}</label>
      <div className="relative">{children}</div>
    </div>
  );
}

function FieldIcon({ children }: { children: React.ReactNode }) {
  return <span className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">{children}</span>;
}
