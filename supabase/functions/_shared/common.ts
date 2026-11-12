// Utilidades compartidas por las Edge Functions (Deno).
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

/** Cliente con privilegios de servidor (salta RLS). Nunca se expone al navegador. */
export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Cliente que actúa COMO el usuario que llama: la RLS de la base de datos decide qué puede leer. */
export function userClient(req: Request): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type AppRole = 'ADMINISTRADOR_GENERAL' | 'EMPRESA';

export interface Caller {
  userId: string;
  email: string | undefined;
  role: AppRole;
  /** Primera empresa a la que pertenece (rol EMPRESA). */
  companyId: string | null;
}

/** Valida la sesión del usuario y su cuenta (rol y estado) en el servidor. */
export async function getCaller(req: Request, db: SupabaseClient): Promise<Caller> {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'Falta la sesión.');
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'Sesión inválida o vencida. Vuelve a iniciar sesión.');
  const { data: prof } = await db.from('profiles').select('role, status').eq('user_id', data.user.id).maybeSingle();
  if (!prof) throw new HttpError(403, 'Tu usuario no tiene un rol asignado.');
  if (prof.status !== 'active') throw new HttpError(403, 'Tu cuenta está suspendida.');
  let companyId: string | null = null;
  if (prof.role === 'EMPRESA') {
    const { data: m } = await db.from('company_users').select('company_id').eq('user_id', data.user.id).order('created_at').limit(1).maybeSingle();
    companyId = m?.company_id ?? null;
  }
  return { userId: data.user.id, email: data.user.email, role: prof.role, companyId };
}

export function requireAdmin(c: Caller) {
  if (c.role !== 'ADMINISTRADOR_GENERAL') throw new HttpError(403, 'Solo el administrador general puede hacer esto.');
}

/**
 * Determina la empresa sobre la que se actúa. NUNCA confía en el company_id del navegador para el rol EMPRESA:
 * se usa su membresía, y además se verifica con la RLS de la base de datos (cliente del usuario).
 */
export async function resolveCompany(caller: Caller, userDb: SupabaseClient, requested?: string) {
  const id = caller.role === 'ADMINISTRADOR_GENERAL' ? requested : caller.companyId;
  if (!id) throw new HttpError(400, 'Falta la empresa.');
  const { data } = await userDb.from('companies').select('id, business_name, industry, status').eq('id', id).maybeSingle();
  if (!data) throw new HttpError(403, 'No tienes acceso a esta empresa o está suspendida.');
  return data as { id: string; business_name: string; industry: string; status: string };
}

export async function audit(db: SupabaseClient, e: { actor: string; company?: string | null; action: string; entity?: string; entityId?: string; details?: Record<string, unknown> }) {
  await db.from('audit_logs').insert({
    actor_user_id: e.actor, company_id: e.company ?? null, action: e.action, entity: e.entity ?? null, entity_id: e.entityId ?? null, details: e.details ?? {},
  });
}

export function handle(fn: (req: Request) => Promise<Response>) {
  return async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    try {
      return await fn(req);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
      console.error(e);
      return json({ error: 'Error interno del servidor.' }, 500);
    }
  };
}

export const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
