import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Bot, Database, FileText, Loader2, MessageSquarePlus, Plus, RefreshCw, Send, Sparkles, Trash2, User } from 'lucide-react';
import { callFunction, errMsg, supabase } from '../lib/supabase';
import { Alert, Badge, Button, Card, EmptyState, Field, IconButton, Select, TextInput, cx } from './ui';
import { Tabs } from './AppShell';
import { SegmentedBar, VIZ } from './charts';

interface Source { n: number; source: string; source_id: string; snippet: string; similarity: number; created_at: string }
interface Msg { id?: string; role: 'user' | 'assistant'; content: string; sources?: Source[] | null }
interface Session { id: string; title: string; created_at: string }
interface Scope { feedback: number; documents: number; google_reviews_included: boolean; embedding_model: string; chat_model: string }

const SUGGESTIONS = [
  '¿Qué opinan mis clientes sobre mi negocio?',
  '¿Cuáles son las principales quejas?',
  '¿Qué aspectos positivos se repiten?',
  '¿Qué problemas debería solucionar primero?',
  '¿Qué recomendaciones das para mejorar la atención?',
  '¿Qué tendencias aparecen en los comentarios?',
];

/** Texto con **negritas**, listas y citas [n] (sin HTML crudo, seguro frente a contenido inyectado). */
function RichText({ text, onCite }: { text: string; onCite?: (n: number) => void }) {
  const inline = (s: string, key: string) =>
    s.split(/(\*\*[^*]+\*\*|\[\d+\])/g).map((part, i) => {
      if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={`${key}${i}`}>{part.slice(2, -2)}</strong>;
      const m = /^\[(\d+)\]$/.exec(part);
      if (m) return <button key={`${key}${i}`} type="button" onClick={() => onCite?.(Number(m[1]))} className="mx-0.5 rounded bg-brand-100 px-1 text-[10px] font-bold text-brand-700 hover:bg-brand-200">{m[1]}</button>;
      return <React.Fragment key={`${key}${i}`}>{part}</React.Fragment>;
    });
  return (
    <div className="space-y-1.5">
      {text.split('\n').map((line, i) => {
        if (!line.trim()) return null;
        const bullet = /^\s*(?:[-*•]|\d+\.)\s+(.*)$/.exec(line);
        if (bullet) return <div key={i} className="flex gap-2 pl-1"><span className="text-slate-400">•</span><span>{inline(bullet[1], `l${i}`)}</span></div>;
        const heading = /^\s*(?:#{1,4}\s*)?\*\*([^*]+)\*\*\s*:?\s*$/.exec(line) || /^\s*#{1,4}\s+(.*)$/.exec(line);
        if (heading) return <div key={i} className="pt-1.5 text-[13px] font-extrabold text-slate-900">{heading[1]}</div>;
        return <div key={i}>{inline(line, `l${i}`)}</div>;
      })}
    </div>
  );
}

function ConfigHint({ message }: { message: string }) {
  return /configurar|desplegada|DEEPSEEK|GEMINI/i.test(message) ? (
    <Alert tone="warning" title="Falta configurar la inteligencia artificial">
      {message} Revisa la sección «Integraciones» del administrador o el README (secretos de Supabase).
    </Alert>
  ) : (
    <Alert tone="error">{message}</Alert>
  );
}

function Chat({ companyId }: { companyId?: string }) {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [scope, setScope] = useState<Scope | null>(null);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openSource, setOpenSource] = useState<{ msg: number; n: number } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const loadSessions = useCallback(async () => {
    let q = supabase.from('chat_sessions').select('id, title, created_at').order('created_at', { ascending: false }).limit(30);
    if (companyId) q = q.eq('company_id', companyId);
    const { data } = await q;
    setSessions((data as Session[]) ?? []);
  }, [companyId]);

  useEffect(() => {
    loadSessions();
    setSessionId(null);
    setMsgs([]);
  }, [loadSessions]);

  const openSession = async (id: string) => {
    setSessionId(id);
    setError(null);
    const { data } = await supabase.from('chat_messages').select('id, role, content, sources').eq('session_id', id).order('created_at');
    setMsgs((data as Msg[]) ?? []);
  };

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [msgs, busy]);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setMsgs((m) => [...m, { role: 'user', content: q }]);
    setInput('');
    setBusy(true);
    setError(null);
    try {
      const res = await callFunction<{ session_id: string; reply: string; sources: Source[]; scope: Scope }>('chat', { action: 'chat', company_id: companyId, session_id: sessionId ?? undefined, message: q });
      setMsgs((m) => [...m, { role: 'assistant', content: res.reply, sources: res.sources }]);
      setScope(res.scope);
      if (!sessionId) {
        setSessionId(res.session_id);
        loadSessions();
      }
    } catch (e) {
      setError(errMsg(e));
    }
    setBusy(false);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
      <Card className="hidden max-h-[calc(100vh-16rem)] flex-col overflow-hidden lg:flex">
        <div className="border-b border-slate-100 p-3">
          <Button className="w-full" size="sm" onClick={() => { setSessionId(null); setMsgs([]); setError(null); }} icon={<MessageSquarePlus className="h-4 w-4" />}>Nueva conversación</Button>
        </div>
        <div className="flex-1 space-y-0.5 overflow-y-auto p-2 scroll-thin">
          {sessions.map((s) => (
            <div key={s.id} className={cx('group flex items-center rounded-lg', s.id === sessionId ? 'bg-brand-50' : 'hover:bg-slate-50')}>
              <button onClick={() => openSession(s.id)} className="min-w-0 flex-1 px-2.5 py-2 text-left">
                <div className="truncate text-xs font-semibold text-slate-700">{s.title}</div>
                <div className="text-[10px] text-slate-400">{new Date(s.created_at).toLocaleDateString('es', { dateStyle: 'medium' })}</div>
              </button>
              <IconButton title="Eliminar conversación" className="h-7 w-7 opacity-0 group-hover:opacity-100" onClick={async () => {
                await supabase.from('chat_sessions').delete().eq('id', s.id);
                if (s.id === sessionId) { setSessionId(null); setMsgs([]); }
                loadSessions();
              }}><Trash2 className="h-3.5 w-3.5" /></IconButton>
            </div>
          ))}
          {!sessions.length && <p className="p-3 text-xs text-slate-400">Tus conversaciones aparecerán aquí.</p>}
        </div>
      </Card>

      <Card className="flex h-[calc(100vh-16rem)] min-h-[440px] flex-col overflow-hidden">
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 scroll-thin">
          {!msgs.length && (
            <div className="mx-auto max-w-lg py-6 text-center">
              <Bot className="mx-auto h-10 w-10 text-brand-500" />
              <p className="mt-2 text-sm text-slate-600">Pregunta sobre las opiniones de tus clientes. Busco los comentarios y documentos más relacionados con tu pregunta y respondo solo con esa evidencia.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => send(s)} className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-brand-300 hover:bg-brand-50">{s}</button>
                ))}
              </div>
            </div>
          )}
          {msgs.map((m, i) => (
            <div key={m.id ?? i} className={cx('flex gap-2.5', m.role === 'user' && 'flex-row-reverse')}>
              <div className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-full', m.role === 'user' ? 'bg-slate-900 text-white' : 'bg-brand-100 text-brand-700')}>
                {m.role === 'user' ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
              </div>
              <div className={cx('max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm', m.role === 'user' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-800')}>
                {m.role === 'user' ? <div className="whitespace-pre-line">{m.content}</div> : <RichText text={m.content} onCite={(n) => setOpenSource(openSource?.msg === i && openSource.n === n ? null : { msg: i, n })} />}
                {!!m.sources?.length && (
                  <details className="mt-2 text-xs text-slate-500" open={openSource?.msg === i}>
                    <summary className="cursor-pointer font-semibold">Fuentes internas consultadas ({m.sources.length})</summary>
                    <ul className="mt-1 space-y-1.5">
                      {m.sources.map((s) => (
                        <li key={s.n} className={cx('rounded-lg bg-white/70 p-2', openSource?.msg === i && openSource.n === s.n && 'ring-2 ring-brand-400')}>
                          <b>[{s.n}]</b> <Badge>{s.source === 'feedback' ? 'comentario' : 'documento'}</Badge> <span className="text-slate-400">similitud {Math.round(s.similarity * 100)}%</span>
                          <div className="mt-0.5 text-slate-700">{s.snippet}</div>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </div>
          ))}
          {busy && <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Buscando en tus comentarios y generando la respuesta…</div>}
          {error && <ConfigHint message={error} />}
          <div ref={endRef} />
        </div>
        {scope && (
          <div className="border-t border-slate-100 bg-slate-50 px-4 py-1.5 text-[11px] text-slate-500">
            Alcance: {scope.feedback} comentario(s) · {scope.documents} documento(s) · reseñas de Google no incluidas · embeddings {scope.embedding_model} · chat {scope.chat_model}
          </div>
        )}
        <form className="flex gap-2 border-t border-slate-100 p-3" onSubmit={(e) => { e.preventDefault(); send(input); }}>
          <input value={input} onChange={(e) => setInput(e.target.value)} maxLength={2000} placeholder="Escribe tu pregunta…" aria-label="Pregunta" className="h-11 flex-1 rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-100" />
          <Button type="submit" variant="primary" size="lg" disabled={busy || !input.trim()} icon={<Send className="h-4 w-4" />}><span className="hidden sm:inline">Enviar</span></Button>
        </form>
      </Card>
    </div>
  );
}

interface Analysis {
  insufficient?: boolean; message?: string; summary?: string;
  themes?: { name: string; sentiment: string; mentions: number; evidence: string[] }[];
  complaints?: { text: string; evidence: string[] }[];
  strengths?: { text: string; evidence: string[] }[];
  suggestions?: string[];
  sentiment: { positive: number; neutral: number; negative: number };
  scope: { period_days: number; feedback_in_period: number; comments_analyzed: number; sentiment_basis: string };
}

function Evidence({ ids }: { ids: string[] }) {
  return ids?.length ? <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">{ids.map((e) => <code key={e} className="rounded bg-slate-100 px-1 text-[10px] text-slate-500">#{e}</code>)}</span> : null;
}

function AnalysisTab({ companyId }: { companyId?: string }) {
  const [days, setDays] = useState('90');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<Analysis | null>(null);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setRes(await callFunction<Analysis>('chat', { action: 'analysis', company_id: companyId, period_days: Number(days) }));
    } catch (e) {
      setError(errMsg(e));
    }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <div className="w-48"><Field label="Periodo"><Select value={days} onChange={setDays} options={[{ value: '7', label: 'Últimos 7 días' }, { value: '30', label: 'Últimos 30 días' }, { value: '90', label: 'Últimos 90 días' }, { value: '365', label: 'Último año' }]} /></Field></div>
        <Button variant="primary" onClick={run} disabled={busy} icon={busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}>Generar análisis con IA</Button>
        <p className="min-w-[220px] flex-1 text-xs text-slate-500">Analiza solo los comentarios propios con consentimiento. El sentimiento es orientativo (se calcula con la puntuación); los temas y quejas los interpreta la IA.</p>
      </Card>
      {error && <ConfigHint message={error} />}
      {res?.insufficient && <Alert tone="info" title="Datos insuficientes">{res.message}</Alert>}
      {res && !res.insufficient && (
        <div className="space-y-4">
          <Card className="p-5">
            <div className="mb-2 flex items-center gap-2"><Badge tone="blue">Interpretación de la IA</Badge></div>
            <p className="text-sm text-slate-700">{res.summary}</p>
            <div className="mt-4"><SegmentedBar parts={[{ key: 'p', name: 'Positivo', value: res.sentiment.positive, color: VIZ.s1 }, { key: 'n', name: 'Neutro', value: res.sentiment.neutral, color: VIZ.neutral }, { key: 'x', name: 'Negativo', value: res.sentiment.negative, color: VIZ.negative }]} /></div>
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <h3 className="mb-3 font-bold text-slate-900">Temas frecuentes</h3>
              <ul className="space-y-2 text-sm">{res.themes?.map((t, i) => <li key={i}><b>{t.name}</b> <Badge tone={t.sentiment === 'positivo' ? 'green' : t.sentiment === 'negativo' ? 'red' : 'slate'}>{t.sentiment}</Badge> <span className="text-slate-500">· {t.mentions} mención(es)</span><Evidence ids={t.evidence} /></li>)}{!res.themes?.length && <li className="text-slate-400">Sin temas destacados.</li>}</ul>
            </Card>
            <Card className="p-5">
              <h3 className="mb-3 font-bold text-slate-900">Quejas recurrentes</h3>
              <ul className="space-y-2 text-sm">{res.complaints?.map((c, i) => <li key={i} className="flex gap-2"><span className="text-rose-500">•</span><span>{c.text}<Evidence ids={c.evidence} /></span></li>)}{!res.complaints?.length && <li className="text-slate-400">No se detectaron quejas recurrentes.</li>}</ul>
            </Card>
            <Card className="p-5">
              <h3 className="mb-3 font-bold text-slate-900">Fortalezas</h3>
              <ul className="space-y-2 text-sm">{res.strengths?.map((c, i) => <li key={i} className="flex gap-2"><span className="text-emerald-500">•</span><span>{c.text}<Evidence ids={c.evidence} /></span></li>)}{!res.strengths?.length && <li className="text-slate-400">Sin fortalezas destacadas.</li>}</ul>
            </Card>
            <Card className="p-5">
              <h3 className="mb-3 font-bold text-slate-900">Sugerencias de mejora <Badge>propuestas</Badge></h3>
              <ul className="space-y-2 text-sm">{res.suggestions?.map((c, i) => <li key={i} className="flex gap-2"><span className="text-brand-500">•</span><span>{c}</span></li>)}{!res.suggestions?.length && <li className="text-slate-400">Sin sugerencias.</li>}</ul>
            </Card>
          </div>
          <p className="text-xs text-slate-400">Alcance: {res.scope.comments_analyzed} comentario(s) con texto de {res.scope.feedback_in_period} en los últimos {res.scope.period_days} días · sentimiento según {res.scope.sentiment_basis} · reseñas de Google no incluidas. Los códigos #… identifican los comentarios que respaldan cada punto.</p>
        </div>
      )}
    </div>
  );
}

interface VectorStatus { feedback: number; feedback_pending: number; documents: number; documents_pending: number; vectors: number; model: string; chat_model: string; embeddings_configured: boolean; chat_configured: boolean }
interface Doc { id: string; title: string; content: string; indexed_at: string | null; created_at: string }

function KnowledgeTab({ companyId }: { companyId?: string }) {
  const [status, setStatus] = useState<VectorStatus | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    let q = supabase.from('company_documents').select('id, title, content, indexed_at, created_at').order('created_at', { ascending: false });
    if (companyId) q = q.eq('company_id', companyId);
    const { data } = await q;
    setDocs((data as Doc[]) ?? []);
    try {
      setStatus(await callFunction<VectorStatus>('chat', { action: 'status', company_id: companyId }));
      setError(null);
    } catch (e) {
      setError(errMsg(e));
    }
  }, [companyId]);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    setBusy(true);
    setMsg(null);
    let cid = companyId;
    if (!cid) cid = (await supabase.rpc('my_account_state')).data?.[0]?.company_id;
    const { error: e } = editing
      ? await supabase.from('company_documents').update({ title: title.trim(), content: content.trim() }).eq('id', editing)
      : await supabase.from('company_documents').insert({ company_id: cid, title: title.trim(), content: content.trim() });
    setBusy(false);
    if (e) return setMsg({ tone: 'error', text: errMsg(e) });
    setTitle(''); setContent(''); setEditing(null);
    setMsg({ tone: 'success', text: 'Documento guardado. Se indexará al sincronizar o en tu próxima pregunta.' });
    load();
  };

  const pending = (status?.feedback_pending ?? 0) + (status?.documents_pending ?? 0);
  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-3">
          <Database className="h-5 w-5 text-brand-600" />
          <h3 className="font-bold text-slate-900">Base de datos vectorial de la empresa</h3>
          <div className="ml-auto"><Button size="sm" disabled={busy} icon={busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} onClick={async () => {
            setBusy(true); setMsg(null);
            try { const r = await callFunction<{ feedback: number; documents: number }>('chat', { action: 'ingest', company_id: companyId }); setMsg({ tone: 'success', text: `Indexados ${r.feedback} comentario(s) y ${r.documents} documento(s).` }); await load(); } catch (e) { setMsg({ tone: 'error', text: errMsg(e) }); }
            setBusy(false);
          }}>Sincronizar ahora</Button></div>
        </div>
        {status ? (
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-slate-500">Comentarios</dt><dd className="font-bold">{status.feedback} <span className="text-xs font-normal text-slate-400">({status.feedback_pending} pendientes)</span></dd></div>
            <div><dt className="text-xs text-slate-500">Documentos</dt><dd className="font-bold">{status.documents} <span className="text-xs font-normal text-slate-400">({status.documents_pending} pendientes)</span></dd></div>
            <div><dt className="text-xs text-slate-500">Vectores</dt><dd className="font-bold">{status.vectors}</dd></div>
            <div><dt className="text-xs text-slate-500">Modelo de embeddings</dt><dd className="truncate font-mono text-xs font-bold">{status.model}</dd></div>
          </dl>
        ) : error ? <div className="mt-3"><ConfigHint message={error} /></div> : <div className="mt-3 text-sm text-slate-400">Cargando estado…</div>}
        {status && (!status.embeddings_configured || !status.chat_configured) && <div className="mt-3"><Alert tone="warning" title="Integración de IA incompleta">{!status.embeddings_configured && 'Falta GEMINI_API_KEY (embeddings). '}{!status.chat_configured && 'Falta DEEPSEEK_API_KEY (chat). '}Pídele al administrador que complete la configuración.</Alert></div>}
        {pending > 0 && status?.embeddings_configured && <p className="mt-3 text-xs text-amber-700">Hay {pending} elemento(s) pendientes de indexar; se indexan automáticamente al hacer una pregunta.</p>}
        <p className="mt-3 text-xs text-slate-500">Los vectores se eliminan o se regeneran solos cuando se edita o se elimina el comentario o el documento de origen, o cuando se revoca el consentimiento. Las reseñas de Google no se vectorizan.</p>
      </Card>

      <Card className="space-y-3 p-5">
        <h3 className="flex items-center gap-2 font-bold text-slate-900"><BookOpen className="h-4 w-4 text-brand-600" /> Documentos propios</h3>
        <p className="text-xs text-slate-500">Añade textos que el asistente pueda usar: protocolos de atención, menú, políticas, resultados de encuestas internas… Solo información que tengas derecho a usar.</p>
        <TextInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Título del documento" maxLength={160} />
        <textarea value={content} onChange={(e) => setContent(e.target.value)} rows={5} maxLength={60000} placeholder="Contenido…" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-100" />
        <div className="flex gap-2">
          <Button variant="primary" disabled={busy || !title.trim() || !content.trim()} onClick={save} icon={<Plus className="h-4 w-4" />}>{editing ? 'Actualizar documento' : 'Agregar documento'}</Button>
          {editing && <Button onClick={() => { setEditing(null); setTitle(''); setContent(''); }}>Cancelar</Button>}
        </div>
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      </Card>

      {docs.length ? (
        <div className="space-y-2">
          {docs.map((d) => (
            <Card key={d.id} className="flex flex-wrap items-center gap-3 p-3">
              <FileText className="h-4 w-4 shrink-0 text-slate-400" />
              <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold text-slate-800">{d.title}</div><div className="text-xs text-slate-400">{d.content.length.toLocaleString('es')} caracteres · {d.indexed_at ? 'indexado' : 'pendiente de indexar'}</div></div>
              <Button size="sm" onClick={() => { setEditing(d.id); setTitle(d.title); setContent(d.content); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Editar</Button>
              <IconButton title="Eliminar documento" className="text-rose-500 hover:bg-rose-50" onClick={async () => { if (!confirm(`¿Eliminar «${d.title}» y sus vectores?`)) return; await supabase.from('company_documents').delete().eq('id', d.id); load(); }}><Trash2 className="h-4 w-4" /></IconButton>
            </Card>
          ))}
        </div>
      ) : <EmptyState icon={<FileText className="h-6 w-6" />} title="Sin documentos" text="Los comentarios de tus clientes se indexan automáticamente. Aquí puedes sumar documentos propios." />}
    </div>
  );
}

/** Asistente Inteligente de Reputación: chat con RAG, análisis por periodo y base de conocimiento. */
export default function Assistant({ companyId }: { companyId?: string }) {
  const [tab, setTab] = useState<'chat' | 'analysis' | 'knowledge'>('chat');
  return (
    <div>
      <Tabs active={tab} onSelect={setTab} items={[{ id: 'chat', label: 'Chat', Icon: Bot }, { id: 'analysis', label: 'Análisis inteligente', Icon: Sparkles }, { id: 'knowledge', label: 'Base de conocimiento', Icon: Database }]} />
      {tab === 'chat' && <Chat companyId={companyId} />}
      {tab === 'analysis' && <AnalysisTab companyId={companyId} />}
      {tab === 'knowledge' && <KnowledgeTab companyId={companyId} />}
    </div>
  );
}
