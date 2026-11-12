import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Bot, Copy, ExternalLink, FileSpreadsheet, FileText, History, LayoutDashboard, Loader2, QrCode, Settings, Star } from 'lucide-react';
import { useAuth } from '../../auth';
import AppShell, { type NavItem } from '../../components/AppShell';
import Assistant from '../../components/Assistant';
import FeedbackPanel, { Stars } from '../../components/FeedbackPanel';
import GoogleReviews from '../../components/GoogleReviews';
import PosterGallery, { toPosterRows, type PosterRow } from '../../components/PosterGallery';
import { GOOGLE_STATUS, KpiRow, RatingCharts, ScansChart, StatsError, useCompanyStats } from '../../components/StatsView';
import { Alert, Badge, Button, Card, ColorField, Field, FileDrop, PageHeader, TextInput } from '../../components/ui';
import { callFunction, errMsg, feedbackFormUrl, isLocalBaseUrl, supabase } from '../../lib/supabase';
import { clearCompanyLogo, uploadCompanyLogo } from '../../lib/storage';
import { buildPdf, buildXlsx, reportSheets, type AiSummary } from '../../lib/reports';
import { copyText, downloadBlob, readImageFile, slugify } from '../../lib/utils';
import type { Company, Feedback, ReviewLink } from '../../types';

type Page = 'dashboard' | 'reviews' | 'history' | 'stats' | 'posters' | 'assistant' | 'reports' | 'settings';

const NAV: NavItem<Page>[] = [
  { id: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { id: 'reviews', label: 'Mis reseñas', short: 'Reseñas', Icon: Star },
  { id: 'history', label: 'Historial y puntuaciones', short: 'Historial', Icon: History },
  { id: 'stats', label: 'Estadísticas', Icon: BarChart3 },
  { id: 'posters', label: 'Mis carteles NFC + QR', short: 'Carteles', Icon: QrCode },
  { id: 'assistant', label: 'Asistente inteligente IA', short: 'Asistente', Icon: Bot },
  { id: 'reports', label: 'Reportes', Icon: FileText },
  { id: 'settings', label: 'Configuración', Icon: Settings },
];

function useCompany(companyId: string) {
  const [company, setCompany] = useState<Company | null>(null);
  const [links, setLinks] = useState<ReviewLink[]>([]);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    const [c, l] = await Promise.all([
      supabase.from('companies').select('*').eq('id', companyId).single(),
      supabase.from('review_links').select('*').eq('company_id', companyId).order('created_at'),
    ]);
    if (c.error) return setError(errMsg(c.error));
    setCompany(c.data as Company);
    setLinks((l.data as ReviewLink[]) ?? []);
  }, [companyId]);
  useEffect(() => { reload(); }, [reload]);
  return { company, links, error, reload };
}

export default function CompanyApp({ companyId }: { companyId: string }) {
  const [page, setPageState] = useState<Page>(() => {
    try { return (sessionStorage.getItem('rt-company-page') as Page) || 'dashboard'; } catch { return 'dashboard'; }
  });
  const setPage = (p: Page) => {
    setPageState(p);
    try { sessionStorage.setItem('rt-company-page', p); } catch { /* sin almacenamiento */ }
    window.scrollTo({ top: 0 });
  };
  const { company, links, error, reload } = useCompany(companyId);

  if (error) return <div className="mx-auto max-w-lg px-4 py-16"><Alert tone="error" title="No se pudo cargar tu empresa">{error}</Alert></div>;
  if (!company) return <div className="flex h-full items-center justify-center text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando…</div>;

  return (
    <AppShell items={NAV} active={page} onSelect={setPage} roleLabel="Empresa" headline={company.business_name}>
      {page === 'dashboard' && <Dashboard company={company} links={links} go={setPage} />}
      {page === 'reviews' && (<><PageHeader title="Mis reseñas" subtitle="Reseñas reales de Google Business Profile, disponibles únicamente con tu autorización." /><GoogleReviews companyId={company.id} /></>)}
      {page === 'history' && <HistoryPage company={company} links={links} />}
      {page === 'stats' && <StatsPage company={company} />}
      {page === 'posters' && <PostersPage company={company} />}
      {page === 'assistant' && (<><PageHeader title="Asistente inteligente de reputación" subtitle="Pregunta lo que quieras sobre las opiniones de tus clientes. Responde con IA usando solo tus datos autorizados." /><Assistant /></>)}
      {page === 'reports' && <ReportsPage company={company} />}
      {page === 'settings' && <SettingsPage company={company} onSaved={reload} />}
    </AppShell>
  );
}

function SourceBadge({ kind }: { kind: 'own' | 'google' | 'app' }) {
  return kind === 'own' ? <Badge tone="brand">Datos propios</Badge> : kind === 'google' ? <Badge tone="blue">Google</Badge> : <Badge>Actividad de la app</Badge>;
}

function Dashboard({ company, links, go }: { company: Company; links: ReviewLink[]; go: (p: Page) => void }) {
  const { stats, error } = useCompanyStats(company.id);
  const [recent, setRecent] = useState<Feedback[]>([]);
  const [negWeek, setNegWeek] = useState(0);
  useEffect(() => {
    supabase.from('first_party_feedback').select('id, company_id, review_link_id, rating, comment, customer_name, source, consent_status, created_at').eq('company_id', company.id).eq('consent_status', 'granted').order('created_at', { ascending: false }).limit(5).then(({ data }) => setRecent((data as Feedback[]) ?? []));
    supabase.from('first_party_feedback').select('id', { count: 'exact', head: true }).eq('company_id', company.id).eq('consent_status', 'granted').lte('rating', 2).gte('created_at', new Date(Date.now() - 7 * 864e5).toISOString()).then(({ count }) => setNegWeek(count ?? 0));
  }, [company.id]);
  const gs = GOOGLE_STATUS[stats?.google.status ?? 'not_configured'];
  const alerts: { tone: 'warning' | 'info'; text: string }[] = [];
  if (!links.some((l) => l.is_active)) alerts.push({ tone: 'warning', text: 'Aún no tienes un enlace de reseñas activo. Contacta al administrador para configurarlo.' });
  if (negWeek > 0) alerts.push({ tone: 'warning', text: `${negWeek} comentario(s) con 1-2 estrellas en los últimos 7 días. Pregúntale al asistente por las causas.` });
  if (stats?.google.last_error) alerts.push({ tone: 'warning', text: `Google: ${stats.google.last_error}` });
  if (stats && stats.google.status !== 'connected') alerts.push({ tone: 'info', text: 'Tu cuenta de Google no está conectada: aún no se muestran reseñas de Google. Puedes conectarla en «Mis reseñas».' });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        {company.logo_url ? <img src={company.logo_url} alt="" className="h-14 w-14 rounded-2xl bg-white object-contain p-1 shadow-soft" /> : <div className="flex h-14 w-14 items-center justify-center rounded-2xl text-2xl font-extrabold text-white" style={{ background: company.primary_color }}>{company.business_name[0]}</div>}
        <div className="min-w-[11rem] flex-1">
          <h1 className="break-words text-2xl font-extrabold leading-tight tracking-tight text-slate-900">{company.business_name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">Conexión con Google: <Badge tone={gs.tone}>{gs.label}</Badge></div>
        </div>
        <Button variant="primary" onClick={() => go('assistant')} icon={<Bot className="h-4 w-4" />}>Abrir asistente IA</Button>
      </div>

      <StatsError error={error} />
      {alerts.map((a, i) => <Alert key={i} tone={a.tone}>{a.text}</Alert>)}

      {!stats ? (
        !error && <div className="flex justify-center py-12 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando…</div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">Estos indicadores provienen de: <SourceBadge kind="own" /> <SourceBadge kind="app" /> Las reseñas de Google están en «Mis reseñas».</div>
          <KpiRow stats={stats} />
          <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
            <ScansChart stats={stats} />
            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between"><h3 className="font-bold text-slate-900">Comentarios recientes</h3><button className="text-xs font-semibold text-brand-700 hover:underline" onClick={() => go('history')}>Ver todos</button></div>
              {recent.length ? (
                <ul className="space-y-3">
                  {recent.map((r) => (
                    <li key={r.id} className="text-sm">
                      <div className="flex items-center gap-2"><Stars value={r.rating} size="h-3.5 w-3.5" /><span className="text-xs text-slate-400">{new Date(r.created_at).toLocaleDateString('es', { dateStyle: 'medium' })}</span></div>
                      <p className="mt-0.5 line-clamp-2 text-slate-600">{r.comment || <em className="text-slate-400">Sin comentario</em>}</p>
                    </li>
                  ))}
                </ul>
              ) : <p className="py-8 text-center text-sm text-slate-400">Aún no hay comentarios.</p>}
            </Card>
          </div>
          <RatingCharts stats={stats} />
        </>
      )}
    </div>
  );
}

function FormLinks({ links }: { links: ReviewLink[] }) {
  const [copied, setCopied] = useState<string | null>(null);
  const active = links.filter((l) => l.is_active);
  if (!active.length) return null;
  return (
    <Card className="p-5">
      <h3 className="font-bold text-slate-900">Formulario para recoger comentarios propios</h3>
      <p className="mb-3 text-xs text-slate-500">Compártelo por WhatsApp, correo o un segundo QR. Pide el consentimiento del cliente y no publica nada en Google.</p>
      {isLocalBaseUrl() && <div className="mb-3"><Alert tone="warning">La app corre en una dirección local. Para compartir el formulario con clientes, publica la app y define VITE_PUBLIC_URL (ver README).</Alert></div>}
      <div className="space-y-2">
        {active.map((l, i) => (
          <div key={l.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-2.5">
            <span className="text-xs font-semibold text-slate-500">Enlace {i + 1}</span>
            <code className="min-w-0 flex-1 truncate font-mono text-xs text-slate-700">{feedbackFormUrl(l.slug)}</code>
            <Button size="sm" icon={<Copy className="h-3.5 w-3.5" />} onClick={async () => { await copyText(feedbackFormUrl(l.slug)); setCopied(l.id); setTimeout(() => setCopied(null), 1500); }}>{copied === l.id ? 'Copiado' : 'Copiar'}</Button>
            <Button size="sm" icon={<ExternalLink className="h-3.5 w-3.5" />} onClick={() => window.open(feedbackFormUrl(l.slug), '_blank', 'noopener')}>Abrir</Button>
          </div>
        ))}
      </div>
    </Card>
  );
}

function HistoryPage({ company, links }: { company: Company; links: ReviewLink[] }) {
  const { stats, error, reload } = useCompanyStats(company.id);
  return (
    <div className="space-y-6">
      <PageHeader title="Historial y puntuaciones" subtitle="Comentarios propios enviados por tus clientes con su consentimiento (formulario o registro manual)." />
      <StatsError error={error} />
      {stats && <RatingCharts stats={stats} />}
      <FormLinks links={links} />
      <FeedbackPanel companyId={company.id} onChange={reload} />
    </div>
  );
}

function StatsPage({ company }: { company: Company }) {
  const { stats, error } = useCompanyStats(company.id);
  return (
    <div className="space-y-6">
      <PageHeader title="Estadísticas" subtitle="Actividad de tus enlaces QR y NFC y evolución de tus comentarios propios." />
      <StatsError error={error} />
      {stats ? <><KpiRow stats={stats} /><ScansChart stats={stats} /><RatingCharts stats={stats} /></> : !error && <div className="flex justify-center py-12 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando…</div>}
    </div>
  );
}

function PostersPage({ company }: { company: Company }) {
  const [rows, setRows] = useState<PosterRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    supabase.from('qr_codes').select('id, name, status, updated_at, design_data').eq('company_id', company.id).order('updated_at', { ascending: false }).then(({ data, error: e }) => {
      if (e) setError(errMsg(e));
      else setRows(toPosterRows(data as never[]));
    });
  }, [company.id]);
  return (
    <div className="space-y-6">
      <PageHeader title="Mis carteles NFC + QR" subtitle="Descarga tus carteles en PNG, SVG o PDF listo para imprimir. Los diseña y actualiza el administrador." />
      {error ? <Alert tone="error">{error}</Alert> : rows ? <PosterGallery rows={rows} /> : <div className="flex justify-center py-12 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando…</div>}
    </div>
  );
}

function ReportsPage({ company }: { company: Company }) {
  const { stats, error } = useCompanyStats(company.id);
  const [withAi, setWithAi] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);

  const gather = async () => {
    if (!stats) throw new Error('Las estadísticas aún no cargaron.');
    const [fb, qr] = await Promise.all([
      supabase.from('first_party_feedback').select('id, company_id, review_link_id, rating, comment, customer_name, source, consent_status, created_at').eq('company_id', company.id).eq('consent_status', 'granted').order('created_at', { ascending: false }).limit(300),
      supabase.from('qr_codes').select('name, status, updated_at').eq('company_id', company.id).order('updated_at', { ascending: false }),
    ]);
    let ai: AiSummary | null = null;
    if (withAi && stats.feedback_total >= 3) {
      try {
        const r = await callFunction<AiSummary & { insufficient?: boolean }>('chat', { action: 'analysis', period_days: 90 });
        if (!r.insufficient) ai = { ...r, period_days: 90 };
      } catch (e) {
        setMsg({ tone: 'info', text: `El reporte se generó sin el análisis de IA: ${errMsg(e)}` });
      }
    }
    return {
      companyName: company.business_name, generatedAt: new Date(), stats, ai,
      feedback: (fb.data as Feedback[]) ?? [],
      posters: ((qr.data as { name: string; status: string; updated_at: string }[]) ?? []).map((p) => ({ name: p.name, status: p.status, updated: new Date(p.updated_at).toLocaleDateString('es') })),
    };
  };
  const make = async (kind: 'pdf' | 'xlsx') => {
    setBusy(kind);
    setMsg(null);
    try {
      const data = await gather();
      const base = `reporte-${slugify(company.business_name)}-${new Date().toISOString().slice(0, 10)}`;
      if (kind === 'pdf') downloadBlob(await buildPdf(data), `${base}.pdf`);
      else downloadBlob(buildXlsx(reportSheets(data)), `${base}.xlsx`);
      setMsg((m) => m ?? { tone: 'success', text: 'Reporte generado.' });
    } catch (e) {
      setMsg({ tone: 'error', text: errMsg(e) });
    }
    setBusy(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Reportes" subtitle="Descarga un resumen de tu reputación en PDF o Excel." />
      <StatsError error={error} />
      <Card className="space-y-4 p-5">
        <h3 className="font-bold text-slate-900">Contenido del reporte</h3>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>Puntuación media, distribución de estrellas y sentimiento orientativo de tus comentarios propios.</li>
          <li>Comentarios recientes y evolución semanal.</li>
          <li>Aperturas del enlace por QR y NFC, y actividad de tus carteles.</li>
          <li>Opcional: resumen y recomendaciones del asistente de IA (interpretación, no dato verificado).</li>
        </ul>
        <Alert tone="info">Las reseñas de Google no se incluyen en los reportes: la política de Google Business Profile limita su almacenamiento y redistribución.</Alert>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700"><input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={withAi} onChange={(e) => setWithAi(e.target.checked)} /> Incluir análisis y recomendaciones de la IA (últimos 90 días)</label>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" disabled={!stats || !!busy} onClick={() => make('pdf')} icon={busy === 'pdf' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}>Descargar PDF</Button>
          <Button disabled={!stats || !!busy} onClick={() => make('xlsx')} icon={busy === 'xlsx' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}>Descargar Excel</Button>
        </div>
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      </Card>
    </div>
  );
}

function SettingsPage({ company, onSaved }: { company: Company; onSaved: () => void }) {
  const { session, signOut } = useAuth();
  const [f, setF] = useState({ business_name: company.business_name, email: company.email ?? '', phone: company.phone ?? '', address: company.address ?? '', city: company.city ?? '', country: company.country ?? '', primary_color: company.primary_color, secondary_color: company.secondary_color });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [pw, setPw] = useState('');
  const [pwMsg, setPwMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <div className="space-y-6">
      <PageHeader title="Configuración de mi empresa" subtitle="Datos de contacto y marca. Los datos fiscales y los enlaces los gestiona el administrador." />
      <Card className="space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre comercial"><TextInput value={f.business_name} onChange={set('business_name')} maxLength={120} /></Field>
          <Field label="Correo de contacto"><TextInput type="email" value={f.email} onChange={set('email')} maxLength={160} /></Field>
          <Field label="Teléfono"><TextInput value={f.phone} onChange={set('phone')} maxLength={40} /></Field>
          <Field label="Dirección"><TextInput value={f.address} onChange={set('address')} maxLength={200} /></Field>
          <Field label="Ciudad"><TextInput value={f.city} onChange={set('city')} maxLength={80} /></Field>
          <Field label="País"><TextInput value={f.country} onChange={set('country')} maxLength={80} /></Field>
          <Field label="Razón social"><TextInput value={company.legal_name ?? ''} readOnly className="bg-slate-50 text-slate-500" /></Field>
          <Field label="RUC / identificación fiscal"><TextInput value={company.tax_id ?? ''} readOnly className="bg-slate-50 text-slate-500" /></Field>
          <ColorField label="Color principal" value={f.primary_color} onChange={(v) => setF({ ...f, primary_color: v })} swatches={false} />
          <ColorField label="Color secundario" value={f.secondary_color} onChange={(v) => setF({ ...f, secondary_color: v })} swatches={false} />
        </div>
        <Field label="Logotipo">
          <FileDrop label="Subir logotipo" preview={company.logo_url ?? undefined}
            onClear={async () => { try { await clearCompanyLogo(company.id); onSaved(); } catch (e) { setMsg({ tone: 'error', text: errMsg(e) }); } }}
            onFile={async (file) => { try { await uploadCompanyLogo(company.id, await readImageFile(file, 900)); onSaved(); setMsg({ tone: 'success', text: 'Logotipo actualizado.' }); } catch (e) { setMsg({ tone: 'error', text: errMsg(e) }); } }} />
        </Field>
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <Button variant="primary" disabled={busy || !f.business_name.trim()} icon={busy ? <Loader2 className="h-4 w-4 animate-spin" /> : undefined}
          onClick={async () => {
            setBusy(true);
            const { error: e } = await supabase.from('companies').update({ business_name: f.business_name.trim(), email: f.email.trim() || null, phone: f.phone.trim() || null, address: f.address.trim() || null, city: f.city.trim() || null, country: f.country.trim() || null, primary_color: f.primary_color, secondary_color: f.secondary_color }).eq('id', company.id);
            setBusy(false);
            setMsg(e ? { tone: 'error', text: errMsg(e) } : { tone: 'success', text: 'Cambios guardados.' });
            if (!e) onSaved();
          }}>Guardar cambios</Button>
      </Card>

      <Card className="space-y-3 p-5">
        <h3 className="font-bold text-slate-900">Mi cuenta</h3>
        <p className="text-sm text-slate-600">Sesión iniciada como <b>{session?.user.email}</b>.</p>
        <div className="flex max-w-md flex-wrap items-end gap-2">
          <div className="min-w-[200px] flex-1"><Field label="Nueva contraseña (mín. 8)"><TextInput type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field></div>
          <Button disabled={pw.length < 8} onClick={async () => { const { error: e } = await supabase.auth.updateUser({ password: pw }); setPwMsg(e ? { tone: 'error', text: errMsg(e) } : { tone: 'success', text: 'Contraseña actualizada.' }); if (!e) setPw(''); }}>Cambiar</Button>
        </div>
        {pwMsg && <Alert tone={pwMsg.tone}>{pwMsg.text}</Alert>}
        <Button variant="danger" onClick={signOut}>Cerrar sesión</Button>
      </Card>
    </div>
  );
}
