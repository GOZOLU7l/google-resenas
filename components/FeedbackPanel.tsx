import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, MessageSquareText, Plus, RefreshCw, Search, Star, Trash2 } from 'lucide-react';
import { errMsg, supabase } from '../lib/supabase';
import type { Feedback } from '../types';
import { Alert, Badge, Button, Card, EmptyState, IconButton, Select, TextInput, cx } from './ui';

const PAGE = 15;

export function Stars({ value, size = 'h-4 w-4' }: { value: number; size?: string }) {
  return (
    <span className="inline-flex" role="img" aria-label={`${value} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((s) => (
        <Star key={s} className={cx(size, s <= Math.round(value) ? 'fill-amber-400 text-amber-400' : 'text-slate-300')} />
      ))}
    </span>
  );
}

function AddFeedback({ companyId, onAdded }: { companyId: string; onAdded: () => void }) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Card className="space-y-3 p-4">
      <div className="text-sm font-bold text-slate-900">Registrar un comentario propio</div>
      <p className="text-xs text-slate-500">Úsalo solo para comentarios que el cliente te dio directamente y aceptó que registres y analices.</p>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((s) => (
          <button key={s} type="button" onClick={() => setRating(s)} aria-label={`${s} estrellas`}>
            <Star className={cx('h-7 w-7', s <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300')} />
          </button>
        ))}
      </div>
      <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} maxLength={2000} placeholder="Comentario del cliente" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-100" />
      <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre del cliente (opcional)" maxLength={80} />
      {error && <Alert tone="error">{error}</Alert>}
      <Button
        variant="primary"
        disabled={busy}
        icon={busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
        onClick={async () => {
          setBusy(true);
          const { error: e } = await supabase.from('first_party_feedback').insert({ company_id: companyId, rating, comment: comment.trim(), customer_name: name.trim() || null, source: 'manual', consent_status: 'granted' });
          setBusy(false);
          if (e) return setError(errMsg(e));
          setError(null);
          setComment('');
          setName('');
          setRating(5);
          onAdded();
        }}
      >
        Guardar comentario
      </Button>
    </Card>
  );
}

/** Historial de comentarios propios (con consentimiento) con filtros, orden y paginación en el servidor. */
export default function FeedbackPanel({ companyId, onChange }: { companyId: string; onChange?: () => void }) {
  const [rows, setRows] = useState<Feedback[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [rating, setRating] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('recent');
  const [adding, setAdding] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const load = useCallback(async () => {
    let query = supabase
      .from('first_party_feedback')
      .select('id, company_id, review_link_id, rating, comment, customer_name, source, consent_status, created_at', { count: 'exact' })
      .eq('company_id', companyId)
      .eq('consent_status', 'granted');
    if (rating !== 'all') query = query.eq('rating', Number(rating));
    if (from) query = query.gte('created_at', new Date(`${from}T00:00:00`).toISOString());
    if (to) query = query.lte('created_at', new Date(`${to}T23:59:59`).toISOString());
    if (q.trim()) query = query.ilike('comment', `%${q.trim().replace(/[%_]/g, '\\$&')}%`);
    query =
      sort === 'old' ? query.order('created_at', { ascending: true })
      : sort === 'high' ? query.order('rating', { ascending: false }).order('created_at', { ascending: false })
      : sort === 'low' ? query.order('rating', { ascending: true }).order('created_at', { ascending: false })
      : query.order('created_at', { ascending: false });
    const { data, error: e, count } = await query.range(page * PAGE, page * PAGE + PAGE - 1);
    if (e) return setError(errMsg(e));
    setError(null);
    setRows(data as Feedback[]);
    setTotal(count ?? 0);
  }, [companyId, rating, from, to, q, sort, page, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, q]);
  useEffect(() => setPage(0), [rating, from, to, q, sort]);

  const pages = Math.max(1, Math.ceil(total / PAGE));
  const refresh = () => {
    setTick((t) => t + 1);
    onChange?.();
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-[1.4fr_1fr_1fr_1fr_1fr_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar en comentarios…" className="pl-9" aria-label="Buscar" />
        </div>
        <Select value={rating} onChange={setRating} options={[{ value: 'all', label: 'Todas las puntuaciones' }, ...[5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${n} ${n === 1 ? 'estrella' : 'estrellas'}` }))]} />
        <TextInput type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label="Desde" title="Desde" />
        <TextInput type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="Hasta" title="Hasta" />
        <Select value={sort} onChange={setSort} options={[{ value: 'recent', label: 'Más recientes' }, { value: 'old', label: 'Más antiguos' }, { value: 'high', label: 'Mayor puntuación' }, { value: 'low', label: 'Menor puntuación' }]} />
        <div className="flex gap-2">
          <IconButton title="Actualizar" onClick={refresh}>
            <RefreshCw className="h-4 w-4" />
          </IconButton>
          <Button variant={adding ? 'secondary' : 'primary'} onClick={() => setAdding(!adding)} icon={<Plus className="h-4 w-4" />}>
            {adding ? 'Cerrar' : 'Agregar'}
          </Button>
        </div>
      </div>

      {adding && (
        <AddFeedback
          companyId={companyId}
          onAdded={() => {
            setAdding(false);
            refresh();
          }}
        />
      )}

      {error ? (
        <Alert tone="error" title="No se pudieron cargar los comentarios">{error}</Alert>
      ) : !rows ? (
        <div className="flex items-center justify-center py-16 text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando…
        </div>
      ) : !rows.length ? (
        <EmptyState
          icon={<MessageSquareText className="h-6 w-6" />}
          title={rating !== 'all' || from || to || q ? 'Sin resultados' : 'Aún no hay comentarios'}
          text={rating !== 'all' || from || to || q ? 'Prueba con otros filtros.' : 'Los comentarios aparecerán aquí cuando los clientes los envíen desde el formulario de comentarios, o cuando los registres manualmente.'}
        />
      ) : (
        <>
          <div className="text-xs text-slate-500">{total} comentario(s)</div>
          <div className="space-y-3">
            {rows.map((r) => (
              <Card key={r.id} className="p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Stars value={r.rating} />
                  <span className="text-sm font-semibold text-slate-800">{r.customer_name || 'Anónimo'}</span>
                  <span className="text-xs text-slate-400">{new Date(r.created_at).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                  {r.source !== 'form' && <Badge>Registrado manualmente</Badge>}
                  {confirm === r.id ? (
                    <span className="ml-auto flex items-center gap-1 text-xs font-semibold text-rose-700">
                      ¿Eliminar?
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          const { error: e } = await supabase.from('first_party_feedback').delete().eq('id', r.id);
                          setConfirm(null);
                          if (e) setError(errMsg(e));
                          else refresh();
                        }}
                      >
                        Sí
                      </Button>
                      <Button size="sm" onClick={() => setConfirm(null)}>No</Button>
                    </span>
                  ) : (
                    <IconButton title="Eliminar comentario" className="ml-auto h-8 w-8 text-rose-500 hover:bg-rose-50" onClick={() => setConfirm(r.id)}>
                      <Trash2 className="h-4 w-4" />
                    </IconButton>
                  )}
                </div>
                {r.comment ? <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{r.comment}</p> : <p className="mt-2 text-sm italic text-slate-400">Sin comentario</p>}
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
    </div>
  );
}
