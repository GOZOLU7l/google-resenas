import React, { useCallback, useEffect, useState } from 'react';
import { CircleCheck, ChevronLeft, ChevronRight, Link2, Loader2, Plug, RefreshCw, Unplug } from 'lucide-react';
import { callFunction, errMsg, supabase } from '../lib/supabase';
import type { CompanyLocation, GoogleConnection, GoogleReview } from '../types';
import { Alert, Badge, Button, Card, EmptyState, Select, TextInput } from './ui';
import { Stars } from './FeedbackPanel';
import { GOOGLE_STATUS } from './StatsView';

const PAGE = 15;
interface Summary { location_id: string; average_rating: number | null; total_reviews: number | null; expires_at: string }
interface GLocation { google_location_id: string; title: string; account: string }
const fmtDate = (s?: string | null) => (s ? new Date(s).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

/** Estado de la conexión (sin contenido de reseñas). Lo ve también el administrador. */
export function GoogleStatusCard({ companyId }: { companyId: string }) {
  const [c, setC] = useState<GoogleConnection | null | undefined>(undefined);
  useEffect(() => {
    supabase.from('google_connections').select('company_id, google_account_reference, connection_status, last_sync_at, last_error').eq('company_id', companyId).maybeSingle().then(({ data }) => setC((data as GoogleConnection) ?? null));
  }, [companyId]);
  const st = GOOGLE_STATUS[c?.connection_status ?? 'not_configured'];
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="font-bold text-slate-900">Conexión con Google Business Profile</h3>
        {c === undefined ? <Loader2 className="h-4 w-4 animate-spin text-slate-400" /> : <Badge tone={st.tone}>{st.label}</Badge>}
      </div>
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        <div><dt className="text-xs text-slate-500">Última sincronización</dt><dd className="font-medium">{fmtDate(c?.last_sync_at)}</dd></div>
        <div><dt className="text-xs text-slate-500">Cuenta de Google</dt><dd className="truncate font-mono text-xs">{c?.google_account_reference ?? '—'}</dd></div>
      </dl>
      {c?.last_error && <div className="mt-3"><Alert tone="warning">{c.last_error}</Alert></div>}
      <p className="mt-3 text-xs text-slate-500">La empresa autoriza el acceso con su propia cuenta de Google. El administrador de la plataforma no puede ver el contenido de las reseñas de Google.</p>
    </Card>
  );
}

/** «Mis reseñas»: reseñas reales de Google Business Profile, solo con autorización de la empresa. */
export default function GoogleReviews({ companyId }: { companyId: string }) {
  const [cfg, setCfg] = useState<{ configured: boolean; redirect_uri: string } | null>(null);
  const [conn, setConn] = useState<GoogleConnection | null>(null);
  const [locs, setLocs] = useState<CompanyLocation[]>([]);
  const [summaries, setSummaries] = useState<Summary[]>([]);
  const [rows, setRows] = useState<GoogleReview[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [rating, setRating] = useState('all');
  const [replied, setReplied] = useState('all');
  const [location, setLocation] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState('recent');
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [picker, setPicker] = useState<{ locationId: string; options: GLocation[] } | null>(null);
  const [tick, setTick] = useState(0);

  // Resultado de volver desde Google (?google=connected|error&reason=…)
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const g = p.get('google');
    if (g) {
      setNotice(g === 'connected' ? { tone: 'success', text: 'Cuenta de Google conectada. Ahora asigna cada ubicación y sincroniza.' } : { tone: 'error', text: p.get('reason') || 'No se pudo conectar con Google.' });
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

  const loadMeta = useCallback(async () => {
    const [c, l, s] = await Promise.all([
      supabase.from('google_connections').select('company_id, google_account_reference, connection_status, last_sync_at, last_error').eq('company_id', companyId).maybeSingle(),
      supabase.from('company_locations').select('*').eq('company_id', companyId).order('created_at'),
      supabase.from('google_location_summary').select('location_id, average_rating, total_reviews, expires_at').eq('company_id', companyId),
    ]);
    setConn((c.data as GoogleConnection) ?? null);
    setLocs((l.data as CompanyLocation[]) ?? []);
    setSummaries((s.data as Summary[]) ?? []);
    try {
      setCfg(await callFunction('google-oauth', { action: 'config' }));
    } catch {
      setCfg({ configured: false, redirect_uri: '' });
    }
  }, [companyId]);
  useEffect(() => { loadMeta(); }, [loadMeta, tick]);

  const connected = conn?.connection_status === 'connected';
  const loadRows = useCallback(async () => {
    if (!connected) return setRows([]);
    let q = supabase.from('google_review_cache').select('id, location_id, google_review_id, rating, comment, reviewer_name, reply_comment, reply_at, published_at, fetched_at, expires_at', { count: 'exact' }).eq('company_id', companyId);
    if (rating !== 'all') q = q.eq('rating', Number(rating));
    if (location !== 'all') q = q.eq('location_id', location);
    if (replied === 'yes') q = q.not('reply_comment', 'is', null);
    if (replied === 'no') q = q.is('reply_comment', null);
    if (from) q = q.gte('published_at', new Date(`${from}T00:00:00`).toISOString());
    if (to) q = q.lte('published_at', new Date(`${to}T23:59:59`).toISOString());
    q = sort === 'old' ? q.order('published_at', { ascending: true }) : sort === 'high' ? q.order('rating', { ascending: false }) : sort === 'low' ? q.order('rating', { ascending: true }) : q.order('published_at', { ascending: false });
    const { data, count, error } = await q.range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) return setNotice({ tone: 'error', text: errMsg(error) });
    setRows((data as GoogleReview[]) ?? []);
    setTotal(count ?? 0);
  }, [companyId, connected, rating, replied, location, from, to, sort, page, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadRows(); }, [loadRows]);
  useEffect(() => setPage(0), [rating, replied, location, from, to, sort]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setNotice(null);
    try { await fn(); } catch (e) { setNotice({ tone: 'error', text: errMsg(e) }); }
    setBusy(null);
  };

  if (!cfg) return <div className="flex justify-center py-16 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando…</div>;
  const st = GOOGLE_STATUS[conn?.connection_status ?? 'not_configured'];
  const pages = Math.max(1, Math.ceil(total / PAGE));

  return (
    <div className="space-y-5">
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      {!cfg.configured && (
        <Alert tone="info" title="Integración con Google pendiente">
          El administrador todavía no configuró las credenciales de Google Cloud (OAuth). Mientras tanto no se muestran reseñas de Google — no se inventan ni se estiman. Puedes seguir usando
          «Historial y puntuaciones» con los comentarios propios que recojas de tus clientes.
        </Alert>
      )}

      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="font-bold text-slate-900">Google Business Profile</h3>
          <Badge tone={st.tone}>{st.label}</Badge>
          <div className="ml-auto flex flex-wrap gap-2">
            {connected ? (
              <>
                <Button size="sm" variant="primary" disabled={!!busy} icon={busy === 'sync' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  onClick={() => run('sync', async () => {
                    const r = await callFunction<{ results: { fetched: number }[] }>('google-oauth', { action: 'sync', company_id: companyId });
                    setNotice({ tone: 'success', text: `Sincronizado: ${r.results.reduce((a, x) => a + x.fetched, 0)} reseña(s) de ${r.results.length} ubicación(es).` });
                    setTick((t) => t + 1);
                  })}>Sincronizar</Button>
                <Button size="sm" variant="danger" disabled={!!busy} icon={<Unplug className="h-3.5 w-3.5" />}
                  onClick={() => { if (!confirm('¿Desconectar Google? Se revocará el acceso y se borrarán las reseñas guardadas temporalmente.')) return; run('disc', async () => { await callFunction('google-oauth', { action: 'disconnect', company_id: companyId }); setNotice({ tone: 'info', text: 'Cuenta desconectada y datos de Google eliminados.' }); setTick((t) => t + 1); }); }}>Desconectar</Button>
              </>
            ) : (
              <Button size="sm" variant="primary" disabled={!cfg.configured || !!busy} icon={busy === 'start' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plug className="h-3.5 w-3.5" />}
                onClick={() => run('start', async () => { const r = await callFunction<{ url: string }>('google-oauth', { action: 'start', company_id: companyId, return_to: window.location.origin + window.location.pathname }); window.location.href = r.url; })}>
                {conn?.connection_status === 'revoked' ? 'Reconectar con Google' : 'Conectar con Google'}
              </Button>
            )}
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Autorizas a ReseñaTap a <b>leer</b> las reseñas de las ubicaciones que administras. Google solo permite conservarlas temporalmente (máximo 30 días), por eso se muestran tal como las entrega Google, sin agregarlas ni enviarlas a la IA. Última sincronización: {fmtDate(conn?.last_sync_at)}.
        </p>
        {conn?.last_error && <div className="mt-3"><Alert tone="warning" title="Aviso de Google">{conn.last_error}</Alert></div>}
      </Card>

      {connected && (
        <Card className="p-5">
          <h3 className="mb-3 font-bold text-slate-900">Ubicaciones</h3>
          <div className="space-y-3">
            {locs.map((l) => {
              const sm = summaries.find((s) => s.location_id === l.id);
              return (
                <div key={l.id} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-800">{l.location_name}</div>
                      <div className="truncate font-mono text-xs text-slate-500">{l.google_location_id ?? 'Sin ubicación de Google asignada'}</div>
                    </div>
                    {sm?.average_rating != null && (
                      <div className="text-right text-xs text-slate-500">
                        <div className="flex items-center justify-end gap-1.5 text-sm font-bold text-slate-900"><Stars value={sm.average_rating} /> {Number(sm.average_rating).toFixed(1)}</div>
                        {sm.total_reviews} reseña(s) en Google · dato de Google hasta el {new Date(sm.expires_at).toLocaleDateString('es')}
                      </div>
                    )}
                    <Button size="sm" disabled={!!busy} icon={busy === `loc${l.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
                      onClick={() => run(`loc${l.id}`, async () => { const r = await callFunction<{ locations: GLocation[] }>('google-oauth', { action: 'locations', company_id: companyId }); setPicker({ locationId: l.id, options: r.locations }); })}>
                      {l.google_location_id ? 'Cambiar' : 'Asignar'}
                    </Button>
                  </div>
                  {picker?.locationId === l.id && (
                    <div className="mt-3 rounded-lg bg-slate-50 p-3">
                      {picker.options.length ? (
                        <div className="space-y-1.5">
                          <div className="text-xs font-semibold text-slate-600">Elige la ubicación de Google que corresponde a «{l.location_name}»:</div>
                          {picker.options.map((o) => (
                            <button key={o.google_location_id} className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-sm hover:border-brand-300"
                              onClick={() => run('link', async () => { await callFunction('google-oauth', { action: 'link_location', company_id: companyId, location_id: l.id, google_location_id: o.google_location_id }); setPicker(null); setTick((t) => t + 1); })}>
                              <span className="font-medium">{o.title}</span><span className="truncate font-mono text-[11px] text-slate-400">{o.google_location_id}</span>
                            </button>
                          ))}
                        </div>
                      ) : <p className="text-sm text-slate-500">Google no devolvió ubicaciones para esta cuenta.</p>}
                      <Button size="sm" className="mt-2" onClick={() => setPicker(null)}>Cerrar</Button>
                    </div>
                  )}
                </div>
              );
            })}
            {!locs.length && <p className="text-sm text-slate-500">Esta empresa aún no tiene ubicaciones. Pide al administrador que las configure.</p>}
          </div>
        </Card>
      )}

      {connected && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
            <Select value={location} onChange={setLocation} options={[{ value: 'all', label: 'Todas las ubicaciones' }, ...locs.map((l) => ({ value: l.id, label: l.location_name }))]} />
            <Select value={rating} onChange={setRating} options={[{ value: 'all', label: 'Todas las puntuaciones' }, ...[5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${n} ${n === 1 ? 'estrella' : 'estrellas'}` }))]} />
            <Select value={replied} onChange={setReplied} options={[{ value: 'all', label: 'Respondidas y pendientes' }, { value: 'yes', label: 'Respondidas' }, { value: 'no', label: 'Pendientes de respuesta' }]} />
            <TextInput type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label="Desde" title="Desde" />
            <TextInput type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="Hasta" title="Hasta" />
            <Select value={sort} onChange={setSort} options={[{ value: 'recent', label: 'Más recientes' }, { value: 'old', label: 'Más antiguas' }, { value: 'high', label: 'Mayor puntuación' }, { value: 'low', label: 'Menor puntuación' }]} />
          </div>
          {!rows.length ? (
            <EmptyState icon={<CircleCheck className="h-6 w-6" />} title={total || rating !== 'all' || from || to || replied !== 'all' ? 'Sin resultados' : 'Aún no hay reseñas sincronizadas'} text="Asigna la ubicación de Google y pulsa «Sincronizar» para traer las reseñas disponibles." />
          ) : (
            <>
              <div className="text-xs text-slate-500">{total} reseña(s) · se conservan como máximo hasta el {new Date(Math.min(...rows.map((r) => new Date(r.expires_at).getTime()))).toLocaleDateString('es')}</div>
              <div className="space-y-3">
                {rows.map((r) => (
                  <Card key={r.id} className="p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Stars value={r.rating} />
                      <span className="text-sm font-semibold text-slate-800">{r.reviewer_name || 'Usuario de Google'}</span>
                      <span className="text-xs text-slate-400">{fmtDate(r.published_at)}</span>
                      <Badge tone={r.reply_comment ? 'green' : 'amber'}>{r.reply_comment ? 'Respondida' : 'Pendiente de respuesta'}</Badge>
                      <span className="ml-auto truncate font-mono text-[10px] text-slate-300">{r.google_review_id.slice(0, 14)}</span>
                    </div>
                    {r.comment ? <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{r.comment}</p> : <p className="mt-2 text-sm italic text-slate-400">Sin comentario</p>}
                    {r.reply_comment && <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600"><div className="mb-0.5 text-xs font-semibold text-slate-500">Respuesta del propietario · {fmtDate(r.reply_at)}</div>{r.reply_comment}</div>}
                  </Card>
                ))}
              </div>
              {pages > 1 && (
                <div className="flex items-center justify-center gap-3 text-sm text-slate-600">
                  <Button size="sm" disabled={page === 0} onClick={() => setPage(page - 1)} icon={<ChevronLeft className="h-4 w-4" />}>Anterior</Button>
                  <span>Página {page + 1} de {pages}</span>
                  <Button size="sm" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Siguiente <ChevronRight className="ml-1 h-4 w-4" /></Button>
                </div>
              )}
            </>
          )}
        </>
      )}

      {!connected && cfg.configured && (
        <EmptyState icon={<Plug className="h-6 w-6" />} title="Aún no hay una cuenta de Google conectada" text="Conecta la cuenta que administra tu Perfil de Empresa para ver aquí tus reseñas reales. Abrir el QR o el NFC no significa que el cliente haya publicado una reseña." />
      )}
    </div>
  );
}
