import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/\/+$/, '');
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

export const supabaseConfigured = !!url && !!anonKey;
export const supabaseUrl = url ?? '';

/** Cliente público (clave anon/publishable). Toda la seguridad la imponen las políticas RLS de la base de datos. */
export const supabase: SupabaseClient = supabaseConfigured
  ? createClient(url!, anonKey!, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : (null as unknown as SupabaseClient);

/** Dirección pública de la app (formulario de comentarios, invitaciones). En desarrollo usa la del navegador. */
export function publicBaseUrl() {
  const env = (import.meta.env.VITE_PUBLIC_URL as string | undefined)?.trim();
  return (env || window.location.origin).replace(/\/+$/, '');
}

export function isLocalBaseUrl() {
  return /\/\/(localhost|127\.0\.0\.1|\[::1\]|192\.168\.|10\.)/.test(publicBaseUrl());
}

/**
 * URL permanente que llevan el QR y la etiqueta NFC. Es una Edge Function pública de Supabase:
 * registra la apertura y redirige al enlace oficial de Google. No depende de dónde se publique la app.
 */
export function trackedUrl(slug: string, source: 'qr' | 'nfc' | 'link' = 'qr') {
  const base = `${supabaseUrl}/functions/v1/go/${encodeURIComponent(slug)}`;
  return source === 'link' ? base : `${base}?s=${source}`;
}

/** Misma URL de seguimiento pero con otro origen de evento (p. ej. el cartel usa «qr» y la etiqueta NFC usa «nfc»). */
export function withSource(link: string, source: 'qr' | 'nfc') {
  try {
    const u = new URL(link);
    if (!u.pathname.includes('/functions/v1/go/')) return link;
    u.searchParams.set('s', source);
    return u.toString();
  } catch {
    return link;
  }
}

export const isTrackedUrl = (link: string) => {
  try {
    const u = new URL(link);
    return u.origin === new URL(supabaseUrl).origin && u.pathname.includes('/functions/v1/go/');
  } catch {
    return false;
  }
};

export function slugOfTracked(link: string): string | null {
  try {
    const u = new URL(link);
    const m = /\/functions\/v1\/go\/([a-z0-9-]+)/.exec(u.pathname);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

/** URL del formulario público de comentarios propios. */
export function feedbackFormUrl(slug: string) {
  return `${publicBaseUrl()}/?f=${encodeURIComponent(slug)}`;
}

/** Llama a una Edge Function enviando la sesión del usuario. */
export async function callFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let msg = error.message;
    try {
      const ctx = (error as { context?: Response }).context;
      const j = ctx ? await ctx.json() : null;
      if (j?.error) msg = j.error;
    } catch {
      /* respuesta sin JSON */
    }
    if (/failed to send a request|failed to fetch|fetch failed/i.test(msg)) {
      msg = 'No se pudo contactar con la función del servidor. Puede que aún no esté desplegada (ver README).';
    }
    throw new Error(msg);
  }
  return data as T;
}

export function errMsg(e: unknown) {
  const m = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  if (/failed to fetch|networkerror|load failed/i.test(m)) return 'No se pudo conectar con el servidor. Revisa tu conexión a internet e inténtalo de nuevo.';
  return m;
}
