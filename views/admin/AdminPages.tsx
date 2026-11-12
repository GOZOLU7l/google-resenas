import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Copy, ExternalLink, Link2, Loader2, Power, QrCode, ScrollText, Search } from 'lucide-react';
import PosterGallery, { toPosterRows, type PosterRow } from '../../components/PosterGallery';
import { GOOGLE_STATUS } from '../../components/StatsView';
import UserAdmin from '../../components/UserAdmin';
import { HBars, SCAN_SERIES, SeriesChart, StatTile, VIZ, fmtNum } from '../../components/charts';
import { callFunction, errMsg, supabase, trackedUrl } from '../../lib/supabase';
import { copyText } from '../../lib/utils';
import type { Company, ReviewLink } from '../../types';
import { Alert, Badge, Button, Card, EmptyState, IconButton, PageHeader, Select, TextInput } from '../../components/ui';

interface AdminStats {
  companies_total: number; companies_active: number; companies_suspended: number; posters: number; review_links: number; nfc_tags: number; users: number; feedback_total: number;
  scans_total: number; scans_30d: number; scans_qr: number; scans_nfc: number; google_by_status: Record<string, number>;
  scans_by_day: { day: string; qr: number; nfc: number; link: number }[]; companies_by_month: { month: string; n: number }[]; top_companies: { company_id: string; name: string; scans: number }[];
}

function useAdminStats() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    supabase.rpc('admin_dashboard_stats').then(({ data, error: e }) => (e ? setError(errMsg(e)) : setStats(data as AdminStats)));
  }, []);
  return { stats, error };
}

interface AuditRow { id: number; actor_user_id: string | null; company_id: string | null; action: string; entity: string | null; entity_id: string | null; details: Record<string, unknown>; created_at: string }

const ACTIONS: Record<string, string> = {
  'insert': 'creó', 'update': 'modificó', 'delete': 'eliminó', 'invite': 'invitó', 'reset': 'restableció acceso de', 'remove': 'eliminó', 'user': 'cambió el estado de', 'google': 'integración Google:',
};
const ENTITIES: Record<string, string> = {
  companies: 'una empresa', company_locations: 'una ubicación', review_links: 'un enlace de reseñas', nfc_tags: 'una etiqueta NFC', qr_codes: 'un cartel', company_documents: 'un documento', profiles: 'un usuario', google_connections: 'la conexión con Google', google_review_cache: 'la caché de Google',
};
function describe(a: AuditRow) {
  const [verb, rest] = a.action.split(':');
  const v = ACTIONS[verb] ?? verb;
  if (verb === 'google') return `${v} ${rest}`;
  if (verb === 'user') return `${v} un usuario (${rest === 'suspended' ? 'suspendido' : 'reactivado'})`;
  return `${v} ${ENTITIES[a.entity ?? ''] ?? ENTITIES[rest ?? ''] ?? a.entity ?? rest ?? ''}`.trim();
}

export function AdminDashboard({ go }: { go: (p: string) => void }) {
  const { stats, error } = useAdminStats();
  const [recent, setRecent] = useState<(AuditRow & { company?: string })[]>([]);
  useEffect(() => {
    (async () => {
      const [a, c] = await Promise.all([
        supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(8),
        supabase.from('companies').select('id, business_name'),
      ]);
      const names = new Map((c.data ?? []).map((x) => [x.id, x.business_name]));
      setRecent(((a.data as AuditRow[]) ?? []).map((r) => ({ ...r, company: r.company_id ? names.get(r.company_id) : undefined })));
    })();
  }, []);
  const g = stats?.google_by_status ?? {};
  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard general" subtitle="Vista de toda la plataforma. Los indicadores se leen en vivo de Supabase." />
      {error && <Alert tone="error" title="No se pudieron cargar las estadísticas">{error}</Alert>}
      {!stats ? (!error && <div className="flex justify-center py-12 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando…</div>) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="Empresas registradas" value={fmtNum(stats.companies_total)} sub={`${stats.companies_active} activas · ${stats.companies_suspended} suspendidas`} />
            <StatTile label="Carteles creados" value={fmtNum(stats.posters)} sub={`${stats.review_links} enlace(s) activo(s)`} />
            <StatTile label="Aperturas QR / NFC" value={`${fmtNum(stats.scans_qr)} / ${fmtNum(stats.scans_nfc)}`} sub={`${fmtNum(stats.scans_30d)} en 30 días`} />
            <StatTile label="Etiquetas NFC · usuarios" value={`${fmtNum(stats.nfc_tags)} · ${fmtNum(stats.users)}`} sub={`${fmtNum(stats.feedback_total)} comentarios propios`} />
          </div>
          <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
            <Card className="p-5">
              <h3 className="font-bold text-slate-900">Aperturas de enlaces · últimos 30 días</h3>
              <p className="mb-3 text-xs text-slate-500">Todas las empresas. Una apertura no equivale a una reseña publicada.</p>
              <SeriesChart type="column" stacked series={SCAN_SERIES} points={stats.scans_by_day.map((d) => ({ x: d.day, v: { qr: d.qr + d.link, nfc: d.nfc } }))} emptyText="Aún no hay aperturas registradas." />
            </Card>
            <Card className="p-5">
              <h3 className="font-bold text-slate-900">Conexiones con Google</h3>
              <p className="mb-4 text-xs text-slate-500">Estado de sincronización de las {stats.companies_total} empresas.</p>
              <HBars labelWidth="w-24" items={[['connected', 'Conectado'], ['pending', 'Pendiente'], ['error', 'Con errores'], ['revoked', 'Revocado']].map(([k, name]) => ({ label: <span className="text-xs">{name}</span>, value: g[k] ?? 0, sub: GOOGLE_STATUS[k].label }))} />
              <p className="mt-3 text-xs text-slate-500">{Math.max(stats.companies_total - Object.values(g).reduce((a, b) => a + b, 0), 0)} empresa(s) sin conectar.</p>
            </Card>
          </div>
          <Card className="p-5">
            <div className="mb-3 flex items-center justify-between"><h3 className="font-bold text-slate-900">Actividad reciente</h3><button className="text-xs font-semibold text-brand-700 hover:underline" onClick={() => go('audit')}>Ver auditoría</button></div>
            {recent.length ? (
              <ul className="divide-y divide-slate-100 text-sm">
                {recent.map((r) => <li key={r.id} className="flex flex-wrap items-center gap-2 py-2"><span className="text-slate-700">{describe(r)}</span>{r.company && <Badge>{r.company}</Badge>}<span className="ml-auto text-xs text-slate-400">{new Date(r.created_at).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}</span></li>)}
              </ul>
            ) : <p className="py-4 text-center text-sm text-slate-400">Sin actividad registrada todavía.</p>}
          </Card>
        </>
      )}
    </div>
  );
}

export function LinksPage({ onOpenCompany }: { onOpenCompany: (id: string) => void }) {
  const [rows, setRows] = useState<(ReviewLink & { companies: { business_name: string } | null; opens: number })[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [company, setCompany] = useState('all');
  const [active, setActive] = useState('all');
  const [copied, setCopied] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error: e } = await supabase.from('review_links').select('*, companies(business_name)').order('created_at', { ascending: false });
    if (e) return setError(errMsg(e));
    const links = data as (ReviewLink & { companies: { business_name: string } | null })[];
    const opens = await Promise.all(links.map(async (l) => (await supabase.from('scan_events').select('id', { count: 'exact', head: true }).eq('review_link_id', l.id)).count ?? 0));
    setRows(links.map((l, i) => ({ ...l, opens: opens[i] })));
  }, []);
  useEffect(() => { load(); }, [load]);
  const companies = useMemo(() => [...new Map((rows ?? []).map((r) => [r.company_id, r.companies?.business_name ?? r.company_id])).entries()], [rows]);
  const list = (rows ?? []).filter((r) => (company === 'all' || r.company_id === company) && (active === 'all' || String(r.is_active) === (active === 'yes' ? 'true' : 'false')));
  return (
    <div>
      <PageHeader title="Gestión de enlaces de reseñas" subtitle="Todos los enlaces permanentes de redirección. Los crea y edita cada empresa desde su pestaña «Reseñas de Google»." />
      {error && <Alert tone="error">{error}</Alert>}
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="w-60"><Select value={company} onChange={setCompany} options={[{ value: 'all', label: 'Todas las empresas' }, ...companies.map(([id, n]) => ({ value: id, label: n }))]} /></div>
        <div className="w-44"><Select value={active} onChange={setActive} options={[{ value: 'all', label: 'Activos e inactivos' }, { value: 'yes', label: 'Solo activos' }, { value: 'no', label: 'Solo inactivos' }]} /></div>
      </div>
      {!rows ? (!error && <div className="flex justify-center py-12 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando…</div>) : !list.length ? (
        <EmptyState icon={<Link2 className="h-6 w-6" />} title="No hay enlaces" text="Crea una empresa con su enlace oficial de reseñas, o genera el enlace desde su ficha." />
      ) : (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {list.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <button className="truncate text-sm font-bold text-slate-900 hover:text-brand-700 hover:underline" onClick={() => onOpenCompany(l.company_id)}>{l.companies?.business_name ?? 'Empresa'}</button>
                <div className="truncate font-mono text-[11px] text-slate-500" title={l.destination_url}>→ {l.destination_url}</div>
                <div className="truncate font-mono text-[11px] text-slate-400">{trackedUrl(l.slug, 'qr')}</div>
              </div>
              <span className="text-xs text-slate-500"><b className="text-slate-800">{l.opens}</b> apertura(s)</span>
              <Badge tone={l.is_active ? 'green' : 'red'}>{l.is_active ? 'Activo' : 'Inactivo'}</Badge>
              <IconButton title="Copiar URL del QR" onClick={async () => { await copyText(trackedUrl(l.slug, 'qr')); setCopied(l.id); setTimeout(() => setCopied(null), 1200); }}>{copied === l.id ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}</IconButton>
              <IconButton title="Probar" onClick={() => window.open(trackedUrl(l.slug, 'link'), '_blank', 'noopener')}><ExternalLink className="h-4 w-4" /></IconButton>
              <IconButton title={l.is_active ? 'Desactivar' : 'Activar'} onClick={async () => { await supabase.from('review_links').update({ is_active: !l.is_active }).eq('id', l.id); load(); }}><Power className="h-4 w-4" /></IconButton>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function PostersPage({ onOpen, onPreview }: { onOpen: (c: Company, o: { designId: string; view: string }) => void; onPreview: (companyId: string, designId: string) => void }) {
  const [rows, setRows] = useState<(PosterRow & { companyId: string })[] | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [company, setCompany] = useState('all');
  useEffect(() => {
    (async () => {
      const [q, c] = await Promise.all([
        supabase.from('qr_codes').select('id, company_id, name, status, updated_at, design_data, companies(business_name)').order('updated_at', { ascending: false }),
        supabase.from('companies').select('*'),
      ]);
      if (q.error) return setError(errMsg(q.error));
      setCompanies((c.data as Company[]) ?? []);
      const raw = q.data as unknown as { id: string; company_id: string; name: string; status: string; updated_at: string; design_data: unknown; companies: { business_name: string } | null }[];
      const mapped = toPosterRows(raw);
      setRows(mapped.map((r) => ({ ...r, companyId: raw.find((x) => x.id === r.id)!.company_id })));
    })();
  }, []);
  const list = (rows ?? []).filter((r) => company === 'all' || r.companyId === company);
  return (
    <div>
      <PageHeader title="Gestión de carteles NFC + QR" subtitle="Todos los carteles de la plataforma. Edítalos con el editor visual o descárgalos para imprimir." />
      {error && <Alert tone="error">{error}</Alert>}
      <div className="mb-4 w-60"><Select value={company} onChange={setCompany} options={[{ value: 'all', label: 'Todas las empresas' }, ...companies.map((c) => ({ value: c.id, label: c.business_name }))]} /></div>
      {!rows ? (!error && <div className="flex justify-center py-12 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando…</div>) : (
        <PosterGallery rows={list} emptyText="Aún no hay carteles. Crea uno desde la ficha de una empresa o desde «Vista previa 3D»." onPreview={(r) => onPreview((r as PosterRow & { companyId: string }).companyId, r.id)} onOpen={(r) => { const c = companies.find((x) => x.id === (r as PosterRow & { companyId: string }).companyId); if (c) onOpen(c, { designId: r.id, view: 'editor' }); }} />
      )}
    </div>
  );
}

export function UsersPage() {
  return (
    <div>
      <PageHeader title="Gestión de usuarios" subtitle="Cuentas de acceso de todas las empresas. Para invitar a un usuario nuevo, abre la ficha de la empresa → «Usuarios y accesos»." />
      <UserAdmin allowInvite={false} />
    </div>
  );
}

export function StatsPage() {
  const { stats, error } = useAdminStats();
  return (
    <div className="space-y-6">
      <PageHeader title="Estadísticas de la plataforma" subtitle="Actividad agregada de todas las empresas." />
      {error && <Alert tone="error">{error}</Alert>}
      {!stats ? (!error && <div className="flex justify-center py-12 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando…</div>) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="Aperturas totales" value={fmtNum(stats.scans_total)} sub={`${fmtNum(stats.scans_30d)} en 30 días`} />
            <StatTile label="Por QR" value={fmtNum(stats.scans_qr)} />
            <StatTile label="Por NFC" value={fmtNum(stats.scans_nfc)} />
            <StatTile label="Comentarios propios" value={fmtNum(stats.feedback_total)} sub="con consentimiento" />
          </div>
          <Card className="p-5">
            <h3 className="font-bold text-slate-900">Aperturas por día</h3>
            <p className="mb-3 text-xs text-slate-500">Últimos 30 días, QR y NFC.</p>
            <SeriesChart type="column" stacked series={SCAN_SERIES} points={stats.scans_by_day.map((d) => ({ x: d.day, v: { qr: d.qr + d.link, nfc: d.nfc } }))} emptyText="Aún no hay aperturas registradas." />
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <h3 className="font-bold text-slate-900">Empresas con más aperturas</h3>
              <p className="mb-4 text-xs text-slate-500">Últimos 30 días.</p>
              {stats.top_companies.length ? <HBars labelWidth="w-28" items={stats.top_companies.map((c) => ({ label: <span className="block w-24 truncate text-xs" title={c.name}>{c.name}</span>, value: c.scans, sub: `${c.name}: ${c.scans} apertura(s)` }))} /> : <div className="rounded-xl bg-slate-50 py-10 text-center text-sm text-slate-400">Sin datos todavía.</div>}
            </Card>
            <Card className="p-5">
              <h3 className="font-bold text-slate-900">Empresas nuevas por mes</h3>
              <p className="mb-3 text-xs text-slate-500">Últimos 12 meses.</p>
              <SeriesChart type="column" series={[{ key: 'n', name: 'Empresas', color: VIZ.s1 }]} points={stats.companies_by_month.map((m) => ({ x: m.month, v: { n: m.n } }))} height={200} emptyText="Aún no hay empresas." />
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

interface Status {
  supabase_url: string; app_url: string | null;
  deepseek: { configured: boolean; model: string };
  embeddings: { configured: boolean; provider: string; model: string; dimensions: number; dimensions_ok: boolean };
  google: { configured: boolean; client_id: boolean; client_secret: boolean; token_key: boolean; redirect_uri: string };
}

function Row({ ok, title, children }: { ok: boolean; title: string; children: React.ReactNode }) {
  return (
    <Card className="flex gap-3 p-4">
      {ok ? <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" /> : <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />}
      <div className="min-w-0 flex-1 text-sm"><div className="font-bold text-slate-900">{title} <Badge tone={ok ? 'green' : 'amber'}>{ok ? 'Configurado' : 'Pendiente'}</Badge></div><div className="mt-1 text-slate-600">{children}</div></div>
    </Card>
  );
}

export function IntegrationsPage() {
  const [s, setS] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { callFunction<Status>('admin-status', {}).then(setS).catch((e) => setError(errMsg(e))); }, []);
  const code = (t: string) => <code className="rounded bg-slate-100 px-1 font-mono text-xs">{t}</code>;
  return (
    <div className="space-y-4">
      <PageHeader title="Configuración de integraciones" subtitle="Estado de los servicios externos. Los secretos viven en el servidor (Supabase) y nunca se muestran aquí." />
      {error && <Alert tone="warning" title="No se pudo leer el estado de las integraciones">{error}</Alert>}
      <Row ok title="Supabase (base de datos, autenticación, RLS, Storage)">Conectado a {code(import.meta.env.VITE_SUPABASE_URL ?? '')}. El frontend solo usa la clave pública; el aislamiento por empresa lo impone la base de datos.</Row>
      <Row ok={!!s?.deepseek.configured} title="DeepSeek (modelo del asistente)">
        {s ? <>Modelo {code(s.deepseek.model)}. {!s.deepseek.configured && <>Define el secreto {code('DEEPSEEK_API_KEY')}.</>}</> : 'Requiere la función admin-status desplegada.'}
        <div className="mt-1 text-xs text-slate-500">Secreto opcional {code('DEEPSEEK_MODEL')} para cambiar de modelo sin tocar código.</div>
      </Row>
      <Row ok={!!s?.embeddings.configured && !!s?.embeddings.dimensions_ok} title="Embeddings (búsqueda semántica con pgvector)">
        {s ? <>Proveedor {s.embeddings.provider}, modelo {code(s.embeddings.model)}, {s.embeddings.dimensions} dimensiones{!s.embeddings.dimensions_ok && <b className="text-rose-600"> (la columna de la base usa 768: ajusta EMBEDDING_DIMENSIONS)</b>}. {!s.embeddings.configured && <>Define el secreto {code('GEMINI_API_KEY')}.</>}</> : 'Requiere la función admin-status desplegada.'}
        <div className="mt-1 text-xs text-slate-500">DeepSeek no ofrece embeddings, por eso se usa un proveedor aparte. Configurable con {code('EMBEDDING_MODEL')} y {code('EMBEDDING_DIMENSIONS')}.</div>
      </Row>
      <Row ok={!!s?.google.configured} title="Google Business Profile (OAuth 2.0)">
        {s ? (
          <>
            <ul className="space-y-0.5 text-xs">
              <li>{s.google.client_id ? '✔' : '✘'} {code('GOOGLE_CLIENT_ID')}</li><li>{s.google.client_secret ? '✔' : '✘'} {code('GOOGLE_CLIENT_SECRET')}</li><li>{s.google.token_key ? '✔' : '✘'} {code('TOKEN_ENCRYPTION_KEY')} (cifra los tokens en reposo)</li>
            </ul>
            <div className="mt-2 text-xs">URI de redirección autorizada en Google Cloud: <code className="break-all rounded bg-slate-100 px-1 font-mono">{s.google.redirect_uri}</code></div>
          </>
        ) : 'Requiere la función admin-status desplegada.'}
        <div className="mt-2 text-xs text-slate-500">Requiere habilitar las APIs de Business Profile y que Google apruebe el acceso al proyecto. Hasta entonces las empresas verán «Integración pendiente»; no se muestran datos inventados. La pantalla de consentimiento en modo «Prueba» solo admite usuarios de prueba.</div>
      </Row>
      <Row ok={!!s?.app_url} title="Dirección pública de la app (APP_URL)">
        {s?.app_url ? <>{code(s.app_url)} — destino tras autorizar con Google e invitaciones.</> : <>Secreto {code('APP_URL')} aún sin definir (se usará la dirección de origen de cada petición). Configura también <b>Authentication → URL Configuration</b> en Supabase con esta dirección.</>}
      </Row>
      <Alert tone="info" title="Correos de invitación y recuperación">Supabase envía correos con un servicio de prueba muy limitado. Para producción configura un SMTP propio en <b>Authentication → SMTP</b>. Mientras tanto, las invitaciones y los restablecimientos se entregan copiando un enlace de un solo uso.</Alert>
    </div>
  );
}

export function AuditPage() {
  const PAGE = 25;
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [company, setCompany] = useState('all');
  const [q, setQ] = useState('');
  const [companies, setCompanies] = useState<{ id: string; business_name: string }[]>([]);
  const [actors, setActors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    supabase.from('companies').select('id, business_name').order('business_name').then(({ data }) => setCompanies(data ?? []));
    supabase.from('profiles').select('user_id, email').then(({ data }) => setActors(Object.fromEntries((data ?? []).map((p) => [p.user_id, p.email ?? '']))));
  }, []);
  useEffect(() => {
    let query = supabase.from('audit_logs').select('*', { count: 'exact' }).order('created_at', { ascending: false });
    if (company !== 'all') query = query.eq('company_id', company);
    if (q.trim()) query = query.ilike('action', `%${q.trim().replace(/[%_]/g, '\\$&')}%`);
    query.range(page * PAGE, page * PAGE + PAGE - 1).then(({ data, count, error: e }) => { if (e) setError(errMsg(e)); else { setRows(data as AuditRow[]); setTotal(count ?? 0); } });
  }, [page, company, q]);
  useEffect(() => setPage(0), [company, q]);
  const names = useMemo(() => new Map(companies.map((c) => [c.id, c.business_name])), [companies]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  return (
    <div>
      <PageHeader title="Auditoría del sistema" subtitle="Registro de cambios hechos por administradores y empresas." />
      {error && <Alert tone="error">{error}</Alert>}
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative min-w-[200px] max-w-xs flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar por acción (ej.: delete)…" className="pl-9" /></div>
        <div className="w-60"><Select value={company} onChange={setCompany} options={[{ value: 'all', label: 'Todas las empresas' }, ...companies.map((c) => ({ value: c.id, label: c.business_name }))]} /></div>
      </div>
      {!rows ? (!error && <div className="flex justify-center py-12 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando…</div>) : !rows.length ? (
        <EmptyState icon={<ScrollText className="h-6 w-6" />} title="Sin registros" text="Los cambios de empresas, enlaces, carteles y accesos aparecerán aquí." />
      ) : (
        <>
          <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {rows.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                <span className="w-36 shrink-0 text-xs text-slate-400">{new Date(r.created_at).toLocaleString('es', { dateStyle: 'short', timeStyle: 'medium' })}</span>
                <span className="min-w-0 flex-1 text-slate-700"><b>{r.actor_user_id ? actors[r.actor_user_id] || 'usuario' : 'sistema'}</b> {describe(r)}{typeof r.details?.name === 'string' && <> «{r.details.name}»</>}{typeof r.details?.email === 'string' && <> ({r.details.email})</>}</span>
                {r.company_id && <Badge>{names.get(r.company_id) ?? 'empresa eliminada'}</Badge>}
                <code className="font-mono text-[10px] text-slate-300">{r.action}</code>
              </div>
            ))}
          </div>
          {pages > 1 && <div className="mt-4 flex items-center justify-center gap-3 text-sm text-slate-600"><Button size="sm" disabled={page === 0} onClick={() => setPage(page - 1)} icon={<ChevronLeft className="h-4 w-4" />}>Anterior</Button><span>Página {page + 1} de {pages}</span><Button size="sm" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Siguiente <ChevronRight className="ml-1 h-4 w-4" /></Button></div>}
        </>
      )}
    </div>
  );
}
