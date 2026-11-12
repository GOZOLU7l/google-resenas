import React, { useCallback, useEffect, useState } from 'react';
import { Ban, CheckCircle2, Copy, KeyRound, Loader2, Mail, RefreshCw, Trash2, UserPlus } from 'lucide-react';
import { callFunction, errMsg, publicBaseUrl } from '../lib/supabase';
import { copyText } from '../lib/utils';
import { Alert, Badge, Button, Card, EmptyState, Field, IconButton, TextInput } from './ui';

export interface CompanyUser {
  user_id: string;
  company_id: string;
  company_name: string | null;
  email: string | null;
  status: 'active' | 'suspended';
  last_sign_in_at: string | null;
  accepted: boolean;
  created_at: string;
}

const fmt = (s: string | null) => (s ? new Date(s).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

function LinkBox({ title, link, note }: { title: string; link: string; note: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Alert tone="success" title={title}>
      <div className="mt-1 break-all rounded-lg bg-white/70 p-2 font-mono text-[11px]">{link}</div>
      <p className="mt-1.5 text-xs">{note}</p>
      <Button size="sm" className="mt-2" icon={<Copy className="h-3.5 w-3.5" />} onClick={async () => { await copyText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? 'Copiado' : 'Copiar enlace'}</Button>
    </Alert>
  );
}

/** Cuentas de acceso de las empresas. Nunca se guardan ni se muestran contraseñas: la empresa define la suya desde un enlace de invitación. */
export default function UserAdmin({ companyId, allowInvite = true }: { companyId?: string; allowInvite?: boolean }) {
  const [users, setUsers] = useState<CompanyUser[] | null>(null);
  const [email, setEmail] = useState('');
  const [sendEmail, setSendEmail] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<{ title: string; link: string; note: string } | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await callFunction<{ users: CompanyUser[] }>('admin-users', { action: 'list', ...(companyId ? { company_id: companyId } : {}) });
      setUsers(r.users);
      setError(null);
    } catch (e) {
      setError(errMsg(e));
      setUsers([]);
    }
  }, [companyId]);
  useEffect(() => { load(); }, [load]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    setInfo(null);
    try { await fn(); } catch (e) { setError(errMsg(e)); }
    setBusy(null);
  };

  return (
    <div className="space-y-4">
      {allowInvite && companyId && (
        <Card className="space-y-3 p-5">
          <h3 className="flex items-center gap-2 font-bold text-slate-900"><UserPlus className="h-4 w-4 text-brand-600" /> Invitar a un usuario de la empresa</h3>
          <p className="text-xs text-slate-500">La persona recibe un enlace de invitación y define su propia contraseña. Nadie —ni tú— llega a ver la contraseña.</p>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <Field label="Correo del usuario"><TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="gerente@empresa.com" /></Field>
            <Button variant="primary" disabled={!!busy || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)} icon={busy === 'invite' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
              onClick={() => run('invite', async () => {
                const r = await callFunction<{ action_link: string | null; email_sent: boolean }>('admin-users', { action: 'invite', company_id: companyId, email, send_email: sendEmail, redirect_to: publicBaseUrl() });
                if (r.action_link) setLink({ title: `Invitación creada para ${email.trim().toLowerCase()}`, link: r.action_link, note: 'Envíale este enlace por un canal seguro. Es de un solo uso y vence en 24 horas.' });
                else setInfo(`Invitación enviada por correo a ${email.trim().toLowerCase()}.`);
                setEmail('');
                await load();
              })}>
              Crear invitación
            </Button>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600"><input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} /> Enviar por correo desde Supabase (requiere un SMTP configurado; si no, copia el enlace)</label>
        </Card>
      )}

      {link && <LinkBox {...link} />}
      {info && <Alert tone="success">{info}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}

      {users === null ? (
        <div className="flex items-center justify-center py-10 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando usuarios…</div>
      ) : !users.length ? (
        !error && <EmptyState icon={<KeyRound className="h-6 w-6" />} title="Sin usuarios" text="Invita al primer usuario para que la empresa pueda entrar a su panel." />
      ) : (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {users.map((u) => (
            <div key={u.user_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-slate-800">{u.email ?? u.user_id}</div>
                <div className="text-xs text-slate-500">{!companyId && u.company_name ? `${u.company_name} · ` : ''}Último acceso: {fmt(u.last_sign_in_at)}</div>
              </div>
              <Badge tone={u.status === 'suspended' ? 'red' : u.accepted ? 'green' : 'amber'}>{u.status === 'suspended' ? 'Suspendido' : u.accepted ? 'Activo' : 'Invitación pendiente'}</Badge>
              <Button size="sm" disabled={!!busy} icon={busy === `r${u.user_id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                onClick={() => run(`r${u.user_id}`, async () => {
                  const r = await callFunction<{ action_link: string | null }>('admin-users', { action: 'reset_link', user_id: u.user_id, send_email: false, redirect_to: publicBaseUrl() });
                  if (r.action_link) setLink({ title: `Enlace para restablecer el acceso de ${u.email}`, link: r.action_link, note: 'Permite definir una contraseña nueva. Es de un solo uso.' });
                })}>
                {u.accepted ? 'Restablecer acceso' : 'Nueva invitación'}
              </Button>
              <Button size="sm" disabled={!!busy} icon={u.status === 'suspended' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
                onClick={() => run(`s${u.user_id}`, async () => { await callFunction('admin-users', { action: 'set_status', user_id: u.user_id, status: u.status === 'suspended' ? 'active' : 'suspended' }); await load(); })}>
                {u.status === 'suspended' ? 'Reactivar' : 'Suspender'}
              </Button>
              <IconButton title="Eliminar usuario" className="text-rose-500 hover:bg-rose-50" disabled={!!busy}
                onClick={() => { if (!confirm(`¿Eliminar definitivamente el acceso de ${u.email}?`)) return; run(`d${u.user_id}`, async () => { await callFunction('admin-users', { action: 'remove', user_id: u.user_id }); await load(); }); }}>
                <Trash2 className="h-4 w-4" />
              </IconButton>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
