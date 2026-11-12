// Integración con Google Business Profile (OAuth 2.0). La empresa autoriza el acceso a SUS ubicaciones.
//
// Secretos: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, TOKEN_ENCRYPTION_KEY (32 bytes en base64), APP_URL (a dónde volver tras autorizar)
// URI de redirección autorizada en Google Cloud:  https://<PROYECTO>.supabase.co/functions/v1/google-oauth
//
// Acciones (POST, rol EMPRESA): config | start | status(admin también) | locations | link_location | sync | disconnect
// GET: callback de Google (code/state).
//
// Política de Google: el contenido se guarda como máximo 30 días (google_review_cache.expires_at) y no se agrega ni se envía a IA.
import { adminClient, audit, getCaller, handle, HttpError, isUuid, json, resolveCompany, userClient, corsHeaders } from '../_shared/common.ts';

const SCOPE = 'https://www.googleapis.com/auth/business.manage';
const REDIRECT_URI = `${Deno.env.get('SUPABASE_URL')}/functions/v1/google-oauth`;
const CACHE_DAYS = 30;
const MAX_PAGES = Number(Deno.env.get('GOOGLE_MAX_REVIEW_PAGES') || 6); // 50 reseñas por página

const configured = () => !!(Deno.env.get('GOOGLE_CLIENT_ID') && Deno.env.get('GOOGLE_CLIENT_SECRET') && Deno.env.get('TOKEN_ENCRYPTION_KEY'));

// ───────────── Cifrado de tokens (AES-GCM) y firma del estado OAuth (HMAC) ─────────────

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (u: Uint8Array) => b64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s: string) => unb64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));

function masterKey() {
  const raw = Deno.env.get('TOKEN_ENCRYPTION_KEY');
  if (!raw) throw new HttpError(503, 'Falta configurar TOKEN_ENCRYPTION_KEY.', 'config');
  const k = unb64(raw);
  if (k.length !== 32) throw new HttpError(503, 'TOKEN_ENCRYPTION_KEY debe ser de 32 bytes en base64.', 'config');
  return k;
}
async function aesKey() {
  return await crypto.subtle.importKey('raw', masterKey(), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function encrypt(plain: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(), new TextEncoder().encode(plain)));
  return b64(new Uint8Array([...iv, ...ct]));
}
async function decrypt(cipher: string) {
  const all = unb64(cipher);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, await aesKey(), all.slice(12));
  return new TextDecoder().decode(pt);
}
async function hmacKey() {
  const seed = new Uint8Array([...masterKey(), ...new TextEncoder().encode('oauth-state')]);
  const bytes = await crypto.subtle.digest('SHA-256', seed);
  return await crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function signState(payload: object) {
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(), new TextEncoder().encode(body)));
  return `${body}.${b64url(sig)}`;
}
async function verifyState(state: string): Promise<{ c: string; u: string; t: number; r: string } | null> {
  const [body, sig] = state.split('.');
  if (!body || !sig) return null;
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(), unb64url(sig), new TextEncoder().encode(body));
  if (!ok) return null;
  const p = JSON.parse(new TextDecoder().decode(unb64url(body)));
  return Date.now() - p.t < 10 * 60_000 ? p : null;
}

// ───────────── Llamadas a Google ─────────────

class GoogleError extends Error {
  constructor(public status: number, message: string, public kind: 'revoked' | 'forbidden' | 'quota' | 'notfound' | 'other') {
    super(message);
  }
}

async function tokenRequest(params: Record<string, string>) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: Deno.env.get('GOOGLE_CLIENT_ID')!, client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET')!, ...params }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const revoked = data.error === 'invalid_grant';
    throw new GoogleError(res.status, revoked ? 'Google revocó o venció la autorización. Vuelve a conectar la cuenta.' : `Google rechazó la solicitud de token (${data.error ?? res.status}).`, revoked ? 'revoked' : 'other');
  }
  return data as { access_token: string; refresh_token?: string; expires_in: number };
}

async function gget<T>(url: string, access: string): Promise<T> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${access}` } });
  if (res.ok) return await res.json();
  const body = await res.json().catch(() => ({}));
  const msg = body?.error?.message ?? '';
  if (res.status === 401) throw new GoogleError(401, 'Google rechazó el token de acceso.', 'revoked');
  if (res.status === 403) throw new GoogleError(403, `Google no permitió el acceso (${msg || 'sin detalle'}). Verifica que las APIs de Business Profile estén habilitadas y que el acceso a la API haya sido aprobado para el proyecto de Google Cloud.`, 'forbidden');
  if (res.status === 429) throw new GoogleError(429, 'Se alcanzó la cuota de la API de Google. Se reintentará más tarde.', 'quota');
  if (res.status === 404) throw new GoogleError(404, 'Google no encontró la ubicación indicada.', 'notfound');
  throw new GoogleError(res.status, `Error de Google (${res.status}): ${msg}`, 'other');
}

async function accessTokenFor(db: ReturnType<typeof adminClient>, companyId: string) {
  const { data: cipher } = await db.rpc('get_google_token', { p_company: companyId });
  if (!cipher) throw new GoogleError(0, 'La empresa no tiene una cuenta de Google conectada.', 'revoked');
  const refresh = await decrypt(cipher as string);
  return (await tokenRequest({ grant_type: 'refresh_token', refresh_token: refresh })).access_token;
}

const RATING: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

function parentOf(accountRef: string | null, locId: string) {
  if (locId.startsWith('accounts/')) return locId;
  if (!accountRef) throw new HttpError(400, 'Falta la cuenta de Google asociada; reconecta la cuenta.');
  return `${accountRef}/locations/${locId.replace(/^locations\//, '')}`;
}

// ───────────── Handler ─────────────

Deno.serve(async (req) => {
  // Callback de Google: GET ?code&state
  if (req.method === 'GET') return await callback(req);
  return await handle(post)(req);
});

async function callback(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const back = (base: string, params: Record<string, string>) => {
    const u = new URL(base);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    return new Response(null, { status: 302, headers: { Location: u.toString(), 'Cache-Control': 'no-store' } });
  };
  const fallbackBase = Deno.env.get('APP_URL') || 'http://localhost:3000';
  try {
    if (!configured()) throw new HttpError(503, 'Integración no configurada.');
    const st = await verifyState(url.searchParams.get('state') ?? '');
    if (!st) return back(fallbackBase, { google: 'error', reason: 'Solicitud vencida o no válida. Inténtalo de nuevo.' });
    const base = st.r || fallbackBase;
    if (url.searchParams.get('error')) return back(base, { google: 'error', reason: url.searchParams.get('error') === 'access_denied' ? 'No autorizaste el acceso.' : 'Google devolvió un error.' });
    const code = url.searchParams.get('code');
    if (!code) return back(base, { google: 'error', reason: 'Respuesta incompleta de Google.' });

    const tokens = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI });
    if (!tokens.refresh_token) return back(base, { google: 'error', reason: 'Google no entregó permiso permanente. Revoca el acceso en tu cuenta de Google e inténtalo de nuevo.' });

    const db = adminClient();
    // El usuario del estado debe seguir siendo miembro activo de la empresa.
    const { data: ok } = await db.from('company_users').select('company_id').eq('company_id', st.c).eq('user_id', st.u).maybeSingle();
    if (!ok) return back(base, { google: 'error', reason: 'Tu usuario ya no pertenece a la empresa.' });

    await db.rpc('store_google_token', { p_company: st.c, p_cipher: await encrypt(tokens.refresh_token) });
    let accountRef: string | null = null;
    let lastError: string | null = null;
    try {
      const accs = await gget<{ accounts?: { name: string }[] }>('https://mybusinessaccountmanagement.googleapis.com/v1/accounts', tokens.access_token);
      accountRef = accs.accounts?.[0]?.name ?? null;
    } catch (e) {
      lastError = (e as Error).message;
    }
    await db.from('google_connections').upsert({ company_id: st.c, google_account_reference: accountRef, connection_status: 'connected', last_error: lastError }, { onConflict: 'company_id' });
    await audit(db, { actor: st.u, company: st.c, action: 'google:connected', entity: 'google_connections' });
    return back(base, { google: 'connected' });
  } catch (e) {
    console.error(e);
    return back(fallbackBase, { google: 'error', reason: e instanceof HttpError || e instanceof GoogleError ? e.message : 'Error inesperado al conectar con Google.' });
  }
}

async function post(req: Request): Promise<Response> {
  const db = adminClient();
  const caller = await getCaller(req, db);
  const userDb = userClient(req);
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || '');
  if (body.company_id !== undefined && !isUuid(body.company_id)) throw new HttpError(400, 'Empresa no válida.');
  const company = await resolveCompany(caller, userDb, body.company_id);

  if (action === 'config') return json({ configured: configured(), redirect_uri: REDIRECT_URI, scope: SCOPE });

  // Solo el titular de la cuenta de la empresa autoriza o consulta Google.
  if (caller.role !== 'EMPRESA') throw new HttpError(403, 'Solo la empresa puede autorizar y sincronizar su cuenta de Google.');
  if (!configured()) throw new HttpError(503, 'La integración con Google aún no está configurada por el administrador.', 'config');

  if (action === 'start') {
    const rawReturn = typeof body.return_to === 'string' ? body.return_to : '';
    const returnTo = /^https?:\/\//i.test(rawReturn) ? rawReturn.split('#')[0].split('?')[0] : '';
    const state = await signState({ c: company.id, u: caller.userId, t: Date.now(), r: returnTo, n: crypto.randomUUID() });
    const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    u.search = new URLSearchParams({
      client_id: Deno.env.get('GOOGLE_CLIENT_ID')!, redirect_uri: REDIRECT_URI, response_type: 'code', scope: SCOPE,
      access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state,
    }).toString();
    return json({ url: u.toString() });
  }

  if (action === 'disconnect') {
    try {
      const { data: cipher } = await db.rpc('get_google_token', { p_company: company.id });
      if (cipher) await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: await decrypt(cipher as string) }) });
    } catch (e) {
      console.error('revoke', e);
    }
    await db.rpc('delete_google_token', { p_company: company.id });
    await db.from('google_review_cache').delete().eq('company_id', company.id);
    await db.from('google_location_summary').delete().eq('company_id', company.id);
    await db.from('google_connections').upsert({ company_id: company.id, connection_status: 'revoked', last_error: null, google_account_reference: null }, { onConflict: 'company_id' });
    await audit(db, { actor: caller.userId, company: company.id, action: 'google:disconnected', entity: 'google_connections' });
    return json({ ok: true });
  }

  const { data: conn } = await db.from('google_connections').select('google_account_reference, connection_status').eq('company_id', company.id).maybeSingle();
  if (!conn || conn.connection_status !== 'connected') throw new HttpError(409, 'Primero conecta tu cuenta de Google.', 'not_connected');

  const fail = async (e: unknown) => {
    if (e instanceof GoogleError) {
      await db.from('google_connections').update({ connection_status: e.kind === 'revoked' ? 'revoked' : conn.connection_status, last_error: e.message }).eq('company_id', company.id);
      return json({ error: e.message, code: `google_${e.kind}` }, e.kind === 'quota' ? 429 : e.kind === 'revoked' ? 401 : 502);
    }
    throw e;
  };

  if (action === 'locations') {
    try {
      const access = await accessTokenFor(db, company.id);
      const accs = await gget<{ accounts?: { name: string; accountName?: string }[] }>('https://mybusinessaccountmanagement.googleapis.com/v1/accounts', access);
      const out: { google_location_id: string; title: string; account: string }[] = [];
      for (const a of accs.accounts ?? []) {
        const locs = await gget<{ locations?: { name: string; title?: string }[] }>(`https://mybusinessbusinessinformation.googleapis.com/v1/${a.name}/locations?readMask=name,title&pageSize=100`, access);
        for (const l of locs.locations ?? []) out.push({ google_location_id: `${a.name}/${l.name}`, title: l.title ?? l.name, account: a.accountName ?? a.name });
      }
      return json({ locations: out });
    } catch (e) {
      return await fail(e);
    }
  }

  if (action === 'link_location') {
    if (!isUuid(body.location_id)) throw new HttpError(400, 'Ubicación no válida.');
    const gid = String(body.google_location_id || '');
    if (!/^(accounts\/\d+\/)?locations\/\d+$/.test(gid)) throw new HttpError(400, 'Identificador de ubicación de Google no válido.');
    const { data: loc } = await db.from('company_locations').select('id').eq('id', body.location_id).eq('company_id', company.id).maybeSingle();
    if (!loc) throw new HttpError(404, 'Ubicación no encontrada.');
    await db.from('company_locations').update({ google_location_id: gid }).eq('id', loc.id);
    await audit(db, { actor: caller.userId, company: company.id, action: 'google:link_location', entity: 'company_locations', entityId: loc.id });
    return json({ ok: true });
  }

  if (action === 'sync') {
    const { data: locs } = await db.from('company_locations').select('id, google_location_id').eq('company_id', company.id).not('google_location_id', 'is', null);
    if (!locs?.length) throw new HttpError(409, 'Ninguna ubicación tiene un identificador de Google asignado todavía.', 'no_locations');
    await db.rpc('purge_expired_google_cache');
    const results: { location_id: string; fetched: number; total_reviews: number | null; truncated: boolean }[] = [];
    try {
      const access = await accessTokenFor(db, company.id);
      for (const loc of locs) {
        const parent = parentOf(conn.google_account_reference, loc.google_location_id!);
        const seen = new Set<string>();
        let pageToken = '';
        let pages = 0;
        let summary: { averageRating?: number; totalReviewCount?: number } = {};
        const fetchedAt = new Date();
        const expires = new Date(fetchedAt.getTime() + CACHE_DAYS * 864e5);
        do {
          const q = new URLSearchParams({ pageSize: '50', orderBy: 'updateTime desc' });
          if (pageToken) q.set('pageToken', pageToken);
          // deno-lint-ignore no-explicit-any
          const page = await gget<any>(`https://mybusiness.googleapis.com/v4/${parent}/reviews?${q}`, access);
          summary = { averageRating: page.averageRating, totalReviewCount: page.totalReviewCount };
          const rows = (page.reviews ?? []).filter((r: { starRating?: string }) => RATING[r.starRating ?? '']).map((r: Record<string, any>) => {
            seen.add(r.reviewId);
            return {
              company_id: company.id, location_id: loc.id, google_review_id: r.reviewId, rating: RATING[r.starRating],
              comment: r.comment ?? null, reviewer_name: r.reviewer?.isAnonymous ? null : r.reviewer?.displayName ?? null,
              reply_comment: r.reviewReply?.comment ?? null, reply_at: r.reviewReply?.updateTime ?? null,
              published_at: r.createTime ?? null, google_updated_at: r.updateTime ?? null,
              fetched_at: fetchedAt.toISOString(), expires_at: expires.toISOString(),
            };
          });
          if (rows.length) {
            const { error } = await db.from('google_review_cache').upsert(rows, { onConflict: 'location_id,google_review_id' });
            if (error) throw new HttpError(500, error.message);
          }
          pageToken = page.nextPageToken ?? '';
          pages++;
        } while (pageToken && pages < MAX_PAGES);
        const truncated = !!pageToken;
        // Si se recorrieron todas las páginas, se eliminan las reseñas que ya no existen en Google.
        if (!truncated) {
          const { data: existing } = await db.from('google_review_cache').select('id, google_review_id').eq('location_id', loc.id);
          const gone = (existing ?? []).filter((e) => !seen.has(e.google_review_id)).map((e) => e.id);
          if (gone.length) await db.from('google_review_cache').delete().in('id', gone);
        }
        await db.from('google_location_summary').upsert(
          { location_id: loc.id, company_id: company.id, average_rating: summary.averageRating ?? null, total_reviews: summary.totalReviewCount ?? null, fetched_at: fetchedAt.toISOString(), expires_at: expires.toISOString() },
          { onConflict: 'location_id' },
        );
        results.push({ location_id: loc.id, fetched: seen.size, total_reviews: summary.totalReviewCount ?? null, truncated });
      }
    } catch (e) {
      return await fail(e);
    }
    await db.from('google_connections').update({ last_sync_at: new Date().toISOString(), last_error: null }).eq('company_id', company.id);
    await audit(db, { actor: caller.userId, company: company.id, action: 'google:sync', entity: 'google_review_cache', details: { locations: results.length } });
    return json({ results, retention_days: CACHE_DAYS });
  }

  throw new HttpError(400, 'Acción desconocida.');
}

void corsHeaders;
