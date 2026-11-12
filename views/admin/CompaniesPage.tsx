import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Bot, Building2, KeyRound, Loader2, MessageSquareText, Plus, QrCode, Save, Search, Settings2, Star, Trash2 } from 'lucide-react';
import Assistant from '../../components/Assistant';
import { Tabs } from '../../components/AppShell';
import FeedbackPanel from '../../components/FeedbackPanel';
import PosterGallery, { toPosterRows, type PosterRow } from '../../components/PosterGallery';
import { KpiRow, RatingCharts, StatsError, useCompanyStats } from '../../components/StatsView';
import UserAdmin from '../../components/UserAdmin';
import { BUSINESS_TYPES, getBusinessType } from '../../lib/catalog';
import { uploadCompanyLogo } from '../../lib/storage';
import { errMsg, supabase } from '../../lib/supabase';
import { readImageFile } from '../../lib/utils';
import type { Company } from '../../types';
import { Alert, Badge, Button, Card, ColorField, EmptyState, Field, FileDrop, PageHeader, Select, TextInput } from '../../components/ui';
import ReviewConfig from './ReviewConfig';

const urlOk = (v: string) => !v.trim() || /^https:\/\/\S+$/i.test(v.trim());
const emailOk = (v: string) => !v.trim() || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.trim());

export function CompanyForm({ company, onSaved, onCancel }: { company?: Company; onSaved: (c: Company) => void; onCancel?: () => void }) {
  const [f, setF] = useState({
    business_name: company?.business_name ?? '', legal_name: company?.legal_name ?? '', tax_id: company?.tax_id ?? '', industry: company?.industry ?? 'restaurant',
    email: company?.email ?? '', phone: company?.phone ?? '', address: company?.address ?? '', city: company?.city ?? '', country: company?.country ?? '',
    maps_url: company?.maps_url ?? '', review_url: company?.review_url ?? '', google_location_id: company?.google_location_id ?? '',
    primary_color: company?.primary_color ?? '#4f46e5', secondary_color: company?.secondary_color ?? '#0f172a',
  });
  const [logo, setLogo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const problems: string[] = [];
  if (!f.business_name.trim()) problems.push('El nombre comercial es obligatorio.');
  if (!emailOk(f.email)) problems.push('El correo no es válido.');
  if (!urlOk(f.maps_url)) problems.push('El enlace de Google Maps debe comenzar con https://');
  if (!urlOk(f.review_url)) problems.push('El enlace de reseñas debe comenzar con https://');

  const save = async () => {
    setBusy(true);
    setError(null);
    const row = {
      business_name: f.business_name.trim(), legal_name: f.legal_name.trim() || null, tax_id: f.tax_id.trim() || null, industry: f.industry,
      email: f.email.trim() || null, phone: f.phone.trim() || null, address: f.address.trim() || null, city: f.city.trim() || null, country: f.country.trim() || null,
      maps_url: f.maps_url.trim() || null, review_url: f.review_url.trim() || null, google_location_id: f.google_location_id.trim() || null,
      primary_color: f.primary_color, secondary_color: f.secondary_color,
    };
    const res = company ? await supabase.from('companies').update(row).eq('id', company.id).select().single() : await supabase.from('companies').insert(row).select().single();
    if (res.error) { setBusy(false); return setError(errMsg(res.error)); }
    let saved = res.data as Company;
    if (logo) {
      try {
        const url = await uploadCompanyLogo(saved.id, logo);
        saved = { ...saved, logo_url: url };
      } catch (e) {
        setError(`La empresa se guardó, pero no se pudo subir el logotipo: ${errMsg(e)}`);
      }
    }
    setBusy(false);
    onSaved(saved);
  };

  return (
    <Card className="space-y-5 p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre comercial *"><TextInput value={f.business_name} onChange={set('business_name')} maxLength={120} placeholder="Ej.: Café La Esquina" /></Field>
        <Field label="Razón social"><TextInput value={f.legal_name} onChange={set('legal_name')} maxLength={160} /></Field>
        <Field label="RUC / identificación fiscal (opcional)"><TextInput value={f.tax_id} onChange={set('tax_id')} maxLength={40} /></Field>
        <Field label="Sector empresarial"><Select value={f.industry} onChange={(v) => setF({ ...f, industry: v })} options={BUSINESS_TYPES.map((b) => ({ value: b.id, label: b.label }))} /></Field>
        <Field label="Correo electrónico" hint={!emailOk(f.email) ? 'Formato de correo no válido.' : undefined}><TextInput type="email" value={f.email} onChange={set('email')} maxLength={160} /></Field>
        <Field label="Teléfono"><TextInput value={f.phone} onChange={set('phone')} maxLength={40} /></Field>
        <Field label="Dirección"><TextInput value={f.address} onChange={set('address')} maxLength={200} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Ciudad"><TextInput value={f.city} onChange={set('city')} maxLength={80} /></Field>
          <Field label="País"><TextInput value={f.country} onChange={set('country')} maxLength={80} /></Field>
        </div>
        <Field label="Enlace de Google Maps" hint={!urlOk(f.maps_url) ? 'Debe comenzar con https://' : undefined}><TextInput value={f.maps_url} onChange={set('maps_url')} placeholder="https://maps.app.goo.gl/…" className="font-mono text-xs" /></Field>
        <Field label="Enlace oficial para escribir una reseña" hint={company ? 'Para varias ubicaciones usa la pestaña «Reseñas de Google».' : 'Si lo indicas, se crea la ubicación principal y su enlace permanente.'}>
          <TextInput value={f.review_url} onChange={set('review_url')} placeholder="https://g.page/r/…/review" className="font-mono text-xs" disabled={!!company} />
        </Field>
        <Field label="Identificador de ubicación de Google"><TextInput value={f.google_location_id} onChange={set('google_location_id')} placeholder="accounts/…/locations/…" className="font-mono text-xs" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <ColorField label="Color principal" value={f.primary_color} onChange={(v) => setF({ ...f, primary_color: v })} swatches={false} />
          <ColorField label="Color secundario" value={f.secondary_color} onChange={(v) => setF({ ...f, secondary_color: v })} swatches={false} />
        </div>
      </div>
      <Field label="Logotipo"><FileDrop label="Subir logotipo" preview={logo ?? company?.logo_url ?? undefined} onClear={() => setLogo(null)} onFile={async (file) => { try { setLogo(await readImageFile(file, 900)); } catch (e) { setError(errMsg(e)); } }} /></Field>
      {problems.map((p) => <Alert key={p} tone="warning">{p}</Alert>)}
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex justify-end gap-2">
        {onCancel && <Button onClick={onCancel}>Cancelar</Button>}
        <Button variant="primary" disabled={busy || problems.length > 0} icon={busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} onClick={save}>{company ? 'Guardar cambios' : 'Registrar empresa'}</Button>
      </div>
    </Card>
  );
}

type Tab = 'info' | 'reviews' | 'posters' | 'users' | 'feedback' | 'assistant';

function CompanyDetail({ id, onBack, onWorkspace, onPreview3D, onChanged }: { id: string; onBack: () => void; onWorkspace: (c: Company, o?: { linkId?: string; view?: string; designId?: string }) => void; onPreview3D: (companyId: string, designId: string) => void; onChanged: () => void }) {
  const [company, setCompany] = useState<Company | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('info');
  const [posters, setPosters] = useState<PosterRow[] | null>(null);
  const { stats, error: statsErr, reload: reloadStats } = useCompanyStats(id);

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.from('companies').select('*').eq('id', id).single();
    if (e) setError(errMsg(e)); else setCompany(data as Company);
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (tab !== 'posters') return;
    supabase.from('qr_codes').select('id, name, status, updated_at, design_data').eq('company_id', id).order('updated_at', { ascending: false }).then(({ data }) => setPosters(toPosterRows((data as never[]) ?? [])));
  }, [tab, id]);

  if (error) return <Alert tone="error">{error}</Alert>;
  if (!company) return <div className="flex justify-center py-16 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando…</div>;
  const suspended = company.status === 'suspended';

  return (
    <div>
      <button onClick={onBack} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline"><ArrowLeft className="h-4 w-4" /> Empresas</button>
      <PageHeader
        title={company.business_name}
        subtitle={`${getBusinessType(company.industry as never).label}${company.city ? ` · ${company.city}` : ''} · registrada el ${new Date(company.created_at).toLocaleDateString('es', { dateStyle: 'medium' })}`}
        right={<><Badge tone={suspended ? 'red' : 'green'}>{suspended ? 'Suspendida' : 'Activa'}</Badge>
          <Button onClick={async () => { const { error: e } = await supabase.from('companies').update({ status: suspended ? 'active' : 'suspended' }).eq('id', id); if (e) setError(errMsg(e)); else { await load(); onChanged(); } }}>{suspended ? 'Reactivar' : 'Suspender'}</Button>
          <Button variant="primary" onClick={() => onWorkspace(company)} icon={<QrCode className="h-4 w-4" />}>Abrir editor de carteles</Button></>}
      />
      {suspended && <div className="mb-4"><Alert tone="warning">Empresa suspendida: sus enlaces QR/NFC dejan de redirigir, sus usuarios no pueden entrar y el formulario de comentarios está cerrado.</Alert></div>}
      <Tabs active={tab} onSelect={setTab} items={[
        { id: 'info', label: 'Información', Icon: Settings2 }, { id: 'reviews', label: 'Reseñas de Google', Icon: Star }, { id: 'posters', label: 'Carteles NFC + QR', Icon: QrCode },
        { id: 'users', label: 'Usuarios y accesos', Icon: KeyRound }, { id: 'feedback', label: 'Comentarios', Icon: MessageSquareText }, { id: 'assistant', label: 'Asistente IA', Icon: Bot },
      ]} />
      {tab === 'info' && (
        <div className="space-y-6">
          <CompanyForm company={company} onSaved={(c) => { setCompany(c); onChanged(); }} />
          <Card className="border-rose-200 p-5">
            <h3 className="font-bold text-rose-700">Zona de peligro</h3>
            <p className="mt-1 text-sm text-slate-600">Eliminar la empresa borra sus ubicaciones, enlaces, carteles, comentarios, vectores, conversaciones y la conexión con Google. Los QR ya impresos dejarán de funcionar. Los usuarios se eliminan desde «Usuarios y accesos».</p>
            <Button className="mt-3" variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={async () => {
              if (prompt(`Para confirmar, escribe el nombre de la empresa:\n${company.business_name}`) !== company.business_name) return;
              const { error: e } = await supabase.from('companies').delete().eq('id', id);
              if (e) setError(errMsg(e)); else { onChanged(); onBack(); }
            }}>Eliminar empresa</Button>
          </Card>
        </div>
      )}
      {tab === 'reviews' && <ReviewConfig company={company} onOpenWorkspace={(o) => onWorkspace(company, o)} />}
      {tab === 'posters' && (posters ? <PosterGallery rows={posters} onOpen={(r) => onWorkspace(company, { designId: r.id, view: 'editor' })} onPreview={(r) => onPreview3D(company.id, r.id)} emptyText="Esta empresa aún no tiene carteles. Configura su enlace de reseñas y abre el editor, o diséñalo en la Vista previa 3D." /> : <div className="flex justify-center py-12 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando…</div>)}
      {tab === 'users' && <UserAdmin companyId={id} />}
      {tab === 'feedback' && (
        <div className="space-y-6">
          <StatsError error={statsErr} />
          {stats && <><KpiRow stats={stats} /><RatingCharts stats={stats} /></>}
          <FeedbackPanel companyId={id} onChange={reloadStats} />
        </div>
      )}
      {tab === 'assistant' && <Assistant companyId={id} />}
    </div>
  );
}

export default function CompaniesPage({ openId, onOpenId, onWorkspace, onPreview3D }: { openId: string | null; onOpenId: (id: string | null) => void; onWorkspace: (c: Company, o?: { linkId?: string; view?: string; designId?: string }) => void; onPreview3D: (companyId: string, designId: string) => void }) {
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [meta, setMeta] = useState<Record<string, { links: number; posters: number; feedback: number }>>({});
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.from('companies').select('*').order('business_name');
    if (e) return setError(errMsg(e));
    setCompanies(data as Company[]);
    const [l, p, f] = await Promise.all([
      supabase.from('review_links').select('company_id').eq('is_active', true),
      supabase.from('qr_codes').select('company_id'),
      supabase.from('first_party_feedback').select('company_id').eq('consent_status', 'granted'),
    ]);
    const m: Record<string, { links: number; posters: number; feedback: number }> = {};
    const bump = (rows: { company_id: string }[] | null, k: 'links' | 'posters' | 'feedback') => { for (const r of rows ?? []) { m[r.company_id] ??= { links: 0, posters: 0, feedback: 0 }; m[r.company_id][k]++; } };
    bump(l.data, 'links'); bump(p.data, 'posters'); bump(f.data, 'feedback');
    setMeta(m);
  }, []);
  useEffect(() => { load(); }, [load]);

  const list = useMemo(() => (companies ?? []).filter((c) => (status === 'all' || c.status === status) && (!q || `${c.business_name} ${c.legal_name ?? ''} ${c.city ?? ''} ${c.email ?? ''}`.toLowerCase().includes(q.toLowerCase()))), [companies, q, status]);

  if (openId) return <CompanyDetail id={openId} onBack={() => onOpenId(null)} onWorkspace={onWorkspace} onPreview3D={onPreview3D} onChanged={load} />;

  return (
    <div>
      <PageHeader title="Gestión de empresas" subtitle="Registra empresas, configura sus enlaces de reseñas y carteles, y entrega sus accesos." right={!creating && <Button variant="primary" onClick={() => setCreating(true)} icon={<Plus className="h-4 w-4" />}>Nueva empresa</Button>} />
      {creating && <div className="mb-6"><CompanyForm onCancel={() => setCreating(false)} onSaved={(c) => { setCreating(false); load(); onOpenId(c.id); }} /></div>}
      {error && <div className="mb-4"><Alert tone="error" title="Error al cargar empresas">{error}</Alert></div>}
      {companies === null && !error ? (
        <div className="flex justify-center py-16 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando…</div>
      ) : !companies?.length ? (
        !creating && <EmptyState icon={<Building2 className="h-6 w-6" />} title="Todavía no hay empresas" text="Registra la primera empresa para configurar su enlace de reseñas, diseñar sus carteles y darle acceso a su panel." action={<Button variant="primary" onClick={() => setCreating(true)}>Registrar empresa</Button>} />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap gap-3">
            <div className="relative min-w-[220px] max-w-sm flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar empresa…" className="pl-9" /></div>
            <div className="w-48"><Select value={status} onChange={setStatus} options={[{ value: 'all', label: 'Todos los estados' }, { value: 'active', label: 'Activas' }, { value: 'suspended', label: 'Suspendidas' }]} /></div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((c) => {
              const m = meta[c.id] ?? { links: 0, posters: 0, feedback: 0 };
              return (
                <button key={c.id} onClick={() => onOpenId(c.id)} className="rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-soft transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-lg">
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100 text-lg font-extrabold text-slate-500">{c.logo_url ? <img src={c.logo_url} alt="" className="h-full w-full object-contain" /> : c.business_name[0]}</div>
                    <div className="min-w-0 flex-1"><div className="truncate font-bold text-slate-900">{c.business_name}</div><div className="truncate text-xs text-slate-500">{getBusinessType(c.industry as never).label}{c.city ? ` · ${c.city}` : ''}</div></div>
                    <Badge tone={c.status === 'active' ? 'green' : 'red'}>{c.status === 'active' ? 'Activa' : 'Suspendida'}</Badge>
                  </div>
                  <div className="mt-3 flex gap-4 text-xs text-slate-500"><span><b className="text-slate-800">{m.links}</b> enlace(s)</span><span><b className="text-slate-800">{m.posters}</b> cartel(es)</span><span><b className="text-slate-800">{m.feedback}</b> comentario(s)</span></div>
                </button>
              );
            })}
          </div>
          {!list.length && <p className="py-10 text-center text-sm text-slate-400">Ninguna empresa coincide con el filtro.</p>}
        </>
      )}
    </div>
  );
}
