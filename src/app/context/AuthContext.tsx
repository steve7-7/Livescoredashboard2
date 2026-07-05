import React, { createContext, useContext, useEffect, useState } from 'react';
import { User, Session, AuthError } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

interface AuthUser extends User {
  plan?: 'free' | 'premium';
  name?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  session: Session | null;
  loading: boolean;
  signUp: (email: string, password: string, displayName?: string) => Promise<{ error: AuthError | null }>;
  signIn: (email: string, password: string) => Promise<{ error: AuthError | null }>;
  signOut: () => Promise<void>;
  upgrade: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  const enrichUser = (u: User | null): AuthUser | null => {
    if (!u) return null;
    const plan = (localStorage.getItem(`plan_${u.id}`) as 'premium' | null) || 'free';
    return {
      ...u,
      plan,
      name: u.user_metadata?.display_name || u.email?.split('@')[0],
    };
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(enrichUser(session?.user ?? null));
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setUser(enrichUser(session?.user ?? null));
    });

    return () => subscription.unsubscribe();
  }, []);

  const signUp = async (email: string, password: string, displayName?: string) => {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName } },
    });
    return { error };
  };

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  const upgrade = () => {
    if (!user) return;
    localStorage.setItem(`plan_${user.id}`, 'premium');
    // 24-hour expiry
    setTimeout(() => {
      localStorage.removeItem(`plan_${user.id}`);
      setUser((u) => u ? { ...u, plan: 'free' } : null);
    }, 24 * 60 * 60 * 1000);
    setUser((u) => u ? { ...u, plan: 'premium' } : null);
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, signUp, signIn, signOut, upgrade }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
