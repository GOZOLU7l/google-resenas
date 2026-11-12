// Gestión de cuentas de empresa. Solo el administrador general.
// Nunca se guardan ni muestran contraseñas: la empresa recibe una invitación (enlace) y define la suya.
// Acciones: list | invite | reset_link | set_status | remove
import { adminClient, audit, getCaller, handle, HttpError, isUuid, json, requireAdmin } from '../_shared/common.ts';

const emailRe = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function redirectOf(body: { redirect_to?: unknown }) {
  const r = typeof body.redirect_to === 'string' ? body.redirect_to : Deno.env.get('APP_URL') ?? '';
  return /^https?:\/\//i.test(r) ? r.replace(/\/+$/, '') : undefined;
}

Deno.serve(
  handle(async (req) => {
    const db = adminClient();
    const caller = await getCaller(req, db);
    requireAdmin(caller);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '');
    const redirectTo = redirectOf(body);

    if (action === 'list') {
      let q = db.from('company_users').select('user_id, company_id, created_at, companies(business_name)');
      if (body.company_id !== undefined) {
        if (!isUuid(body.company_id)) throw new HttpError(400, 'Empresa no válida.');
        q = q.eq('company_id', body.company_id);
      }
      const { data: members, error } = await q.order('created_at');
      if (error) throw new HttpError(400, error.message);
      const ids = (members ?? []).map((m) => m.user_id);
      const { data: profs } = ids.length ? await db.from('profiles').select('user_id, email, status').in('user_id', ids) : { data: [] };
      const { data: authUsers } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
      const seen = new Map((authUsers?.users ?? []).map((u) => [u.id, { last: u.last_sign_in_at ?? null, confirmed: !!u.email_confirmed_at || !!u.confirmed_at }]));
      const users = (members ?? []).map((m) => {
        const p = (profs ?? []).find((x) => x.user_id === m.user_id);
        // deno-lint-ignore no-explicit-any
        return { user_id: m.user_id, company_id: m.company_id, company_name: (m as any).companies?.business_name ?? null, email: p?.email ?? null, status: p?.status ?? 'active', last_sign_in_at: seen.get(m.user_id)?.last ?? null, accepted: !!seen.get(m.user_id)?.last, created_at: m.created_at };
      });
      return json({ users });
    }

    if (action === 'invite') {
      const companyId = body.company_id;
      const email = String(body.email || '').trim().toLowerCase();
      if (!isUuid(companyId)) throw new HttpError(400, 'Empresa no válida.');
      if (!emailRe.test(email)) throw new HttpError(400, 'Correo inválido.');
      const { data: company } = await db.from('companies').select('id, business_name').eq('id', companyId).maybeSingle();
      if (!company) throw new HttpError(404, 'Empresa no encontrada.');

      let userId: string | undefined;
      let actionLink: string | undefined;
      if (body.send_email === true) {
        const { data, error } = await db.auth.admin.inviteUserByEmail(email, { redirectTo });
        if (error || !data.user) throw new HttpError(400, /already|registered/i.test(error?.message ?? '') ? 'Ese correo ya está registrado.' : `No se pudo enviar la invitación: ${error?.message}`);
        userId = data.user.id;
      } else {
        const { data, error } = await db.auth.admin.generateLink({ type: 'invite', email, options: { redirectTo } });
        if (error || !data.user) throw new HttpError(400, /already|registered/i.test(error?.message ?? '') ? 'Ese correo ya está registrado.' : `No se pudo crear la invitación: ${error?.message}`);
        userId = data.user.id;
        actionLink = data.properties?.action_link;
      }
      const { error: pErr } = await db.from('profiles').insert({ user_id: userId, role: 'EMPRESA', status: 'active', email });
      const { error: mErr } = pErr ? { error: pErr } : await db.from('company_users').insert({ company_id: companyId, user_id: userId });
      if (pErr || mErr) {
        await db.auth.admin.deleteUser(userId!);
        throw new HttpError(400, (pErr ?? mErr)!.message);
      }
      await audit(db, { actor: caller.userId, company: companyId, action: 'invite:user', entity: 'profiles', entityId: userId, details: { email, sent_email: body.send_email === true } });
      return json({ user_id: userId, email, action_link: actionLink ?? null, email_sent: body.send_email === true });
    }

    // Las acciones siguientes solo actúan sobre cuentas de rol EMPRESA (nunca sobre otro administrador).
    if (!isUuid(body.user_id)) throw new HttpError(400, 'Usuario no válido.');
    const { data: target } = await db.from('profiles').select('user_id, role, email').eq('user_id', body.user_id).maybeSingle();
    if (!target || target.role !== 'EMPRESA') throw new HttpError(404, 'Cuenta de empresa no encontrada.');
    const { data: member } = await db.from('company_users').select('company_id').eq('user_id', target.user_id).limit(1).maybeSingle();
    const companyId = member?.company_id ?? null;

    if (action === 'reset_link') {
      if (!target.email) throw new HttpError(400, 'La cuenta no tiene correo.');
      if (body.send_email === true) {
        const { error } = await createAnon().auth.resetPasswordForEmail(target.email, { redirectTo });
        if (error) throw new HttpError(400, `No se pudo enviar el correo: ${error.message}`);
        await audit(db, { actor: caller.userId, company: companyId, action: 'reset:send_email', entity: 'profiles', entityId: target.user_id });
        return json({ email_sent: true, action_link: null });
      }
      const { data, error } = await db.auth.admin.generateLink({ type: 'recovery', email: target.email, options: { redirectTo } });
      if (error) throw new HttpError(400, error.message);
      await audit(db, { actor: caller.userId, company: companyId, action: 'reset:generate_link', entity: 'profiles', entityId: target.user_id });
      return json({ email_sent: false, action_link: data.properties?.action_link ?? null });
    }

    if (action === 'set_status') {
      const status = body.status === 'suspended' ? 'suspended' : 'active';
      const { error } = await db.from('profiles').update({ status }).eq('user_id', target.user_id);
      if (error) throw new HttpError(400, error.message);
      // Además de la RLS, un usuario suspendido no puede iniciar sesión.
      await db.auth.admin.updateUserById(target.user_id, { ban_duration: status === 'suspended' ? '876000h' : 'none' });
      await audit(db, { actor: caller.userId, company: companyId, action: `user:${status}`, entity: 'profiles', entityId: target.user_id });
      return json({ ok: true, status });
    }

    if (action === 'remove') {
      const { error } = await db.auth.admin.deleteUser(target.user_id);
      if (error) throw new HttpError(400, error.message);
      await audit(db, { actor: caller.userId, company: companyId, action: 'remove:user', entity: 'profiles', entityId: target.user_id, details: { email: target.email } });
      return json({ ok: true });
    }

    throw new HttpError(400, 'Acción desconocida.');
  }),
);

import { createClient } from 'jsr:@supabase/supabase-js@2';
function createAnon() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
}
