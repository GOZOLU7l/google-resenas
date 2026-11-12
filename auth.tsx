import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { errMsg, publicBaseUrl, supabase } from './lib/supabase';
import type { Role } from './types';

export interface AccountState {
  role: Role;
  status: 'active' | 'suspended';
  company_id: string | null;
  company_name: string | null;
  company_status: 'active' | 'suspended' | null;
}

interface AuthState {
  loading: boolean;
  session: Session | null;
  account: AccountState | null;
  /** Hay sesión pero el usuario no tiene rol asignado. */
  noAccount: boolean;
  /** El usuario llegó desde una invitación o un enlace de recuperación y debe definir su contraseña. */
  needsPassword: boolean;
  /** Mensaje de error recibido en la URL (enlace vencido, etc.). */
  linkError: string | null;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  forgotPassword: (email: string) => Promise<string | null>;
  setPassword: (password: string) => Promise<string | null>;
}

const Ctx = createContext<AuthState | null>(null);

// La URL se inspecciona una sola vez, antes de que supabase-js limpie el fragmento (#access_token=…&type=invite).
const initialHash = typeof window !== 'undefined' ? new URLSearchParams(window.location.hash.replace(/^#/, '')) : new URLSearchParams();
const initialNeedsPassword = ['invite', 'recovery'].includes(initialHash.get('type') ?? '');
const initialLinkError = initialHash.get('error_description') ? decodeURIComponent(initialHash.get('error_description')!.replace(/\+/g, ' ')) : null;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [account, setAccount] = useState<AccountState | null>(null);
  const [noAccount, setNoAccount] = useState(false);
  const [needsPassword, setNeedsPassword] = useState(initialNeedsPassword);
  const [linkError, setLinkError] = useState<string | null>(initialLinkError);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (!data.session) setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'PASSWORD_RECOVERY') setNeedsPassword(true);
      if (!s) {
        setAccount(null);
        setNoAccount(false);
        setLoading(false);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setLoading(true);
    supabase.rpc('my_account_state').then(({ data }) => {
      if (cancelled) return;
      const row = ((data as AccountState[] | null) ?? [])[0] ?? null;
      setAccount(row);
      setNoAccount(!row);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const signIn = useCallback(async (email: string, password: string) => {
    setLinkError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (!error) return null;
    if (/invalid login credentials/i.test(error.message)) return 'Correo o contraseña incorrectos.';
    if (/banned|suspended/i.test(error.message)) return 'Tu cuenta está suspendida. Contacta al administrador.';
    return errMsg(error);
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  const forgotPassword = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: publicBaseUrl() });
    return error ? errMsg(error) : null;
  }, []);

  const setPassword = useCallback(async (password: string) => {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return errMsg(error);
    setNeedsPassword(false);
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    return null;
  }, []);

  return (
    <Ctx.Provider value={{ loading, session, account, noAccount, needsPassword, linkError, signIn, signOut, forgotPassword, setPassword }}>{children}</Ctx.Provider>
  );
}

export function useAuth() {
  const a = useContext(Ctx);
  if (!a) throw new Error('useAuth fuera de AuthProvider');
  return a;
}
