import React, { useEffect, useState } from 'react';
import { CircleCheck, ExternalLink, Loader2, Send, Star } from 'lucide-react';
import { errMsg, supabase } from '../lib/supabase';
import { Alert, Button, Card, TextInput, cx } from '../components/ui';

interface FormInfo {
  company_name: string;
  logo_url: string | null;
  primary_color: string;
  review_url: string;
}

const LABELS = ['', 'Muy mala', 'Mala', 'Regular', 'Buena', 'Excelente'];

/** Formulario público de comentarios propios (con consentimiento). NO publica nada en Google. */
export default function PublicFeedback({ slug }: { slug: string }) {
  const [info, setInfo] = useState<FormInfo | null | undefined>(undefined);
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    supabase.rpc('get_feedback_form', { p_slug: slug }).then(({ data, error: e }) => {
      if (e) setError(errMsg(e));
      setInfo(((data as FormInfo[] | null) ?? [])[0] ?? null);
    });
  }, [slug]);

  useEffect(() => {
    if (info) document.title = `Tu opinión sobre ${info.company_name}`;
  }, [info]);

  if (info === undefined)
    return (
      <div className="flex h-full items-center justify-center text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando…
      </div>
    );
  if (!info)
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <Alert tone="error" title="Enlace no disponible">
          {error || 'Este formulario no existe o ya no recibe comentarios.'}
        </Alert>
      </div>
    );

  const color = info.primary_color || '#4f46e5';
  const shown = hover || rating;

  const submit = async () => {
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.rpc('submit_feedback', { p_slug: slug, p_rating: rating, p_comment: comment, p_name: name, p_consent: consent });
    setBusy(false);
    if (e) setError(errMsg(e));
    else setDone(true);
  };

  return (
    <div className="min-h-full px-4 py-8" style={{ background: `linear-gradient(180deg, ${color}14, #f6f7fb 40%)` }}>
      <div className="mx-auto w-full max-w-md">
        <div className="mb-5 flex flex-col items-center text-center">
          {info.logo_url ? (
            <img src={info.logo_url} alt="" className="mb-3 h-20 w-20 rounded-2xl bg-white object-contain p-1.5 shadow-soft" />
          ) : (
            <div className="mb-3 flex h-20 w-20 items-center justify-center rounded-2xl text-3xl font-extrabold text-white shadow-soft" style={{ background: color }}>
              {info.company_name[0]}
            </div>
          )}
          <h1 className="text-xl font-extrabold text-slate-900">{info.company_name}</h1>
        </div>

        <Card className="p-5">
          {done ? (
            <div className="space-y-4 text-center">
              <CircleCheck className="mx-auto h-12 w-12 text-emerald-500" />
              <div>
                <h2 className="text-lg font-bold text-slate-900">¡Gracias por tu opinión!</h2>
                <p className="mt-1 text-sm text-slate-500">La recibimos y nos ayuda a mejorar. Este comentario se guardó en {info.company_name}; no se publicó en Google.</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                Si quieres, también puedes compartir tu reseña pública en Google (es opcional y está disponible para todos).
                <Button className="mt-3 w-full" onClick={() => window.open(info.review_url, '_blank', 'noopener')} icon={<ExternalLink className="h-4 w-4" />}>
                  Abrir reseñas de Google
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="text-center">
                <h2 className="text-base font-bold text-slate-900">¿Cómo fue tu experiencia?</h2>
                <div className="mt-3 flex justify-center gap-1.5" onMouseLeave={() => setHover(0)}>
                  {[1, 2, 3, 4, 5].map((s) => (
                    <button key={s} type="button" aria-label={`${s} estrellas`} onMouseEnter={() => setHover(s)} onClick={() => setRating(s)} className="p-0.5 transition-transform active:scale-90">
                      <Star className={cx('h-10 w-10', s <= shown ? 'fill-amber-400 text-amber-400' : 'text-slate-300')} />
                    </button>
                  ))}
                </div>
                <div className="mt-1 h-5 text-sm font-semibold text-slate-600">{LABELS[shown]}</div>
              </div>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-slate-600">Cuéntanos más (opcional)</span>
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  maxLength={2000}
                  rows={4}
                  placeholder="¿Qué te gustó? ¿Qué podemos mejorar?"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-slate-600">Tu nombre (opcional)</span>
                <TextInput value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="given-name" />
              </label>
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
                <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-600" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <span>
                  Acepto que {info.company_name} guarde mi comentario y lo analice, incluso con herramientas de inteligencia artificial, para mejorar su servicio. Puedo pedir que lo eliminen
                  en cualquier momento. <b>Este formulario no publica nada en Google.</b>
                </span>
              </label>
              {error && <Alert tone="error">{error}</Alert>}
              <Button
                variant="primary"
                size="lg"
                className="w-full"
                style={{ background: rating && consent ? color : undefined }}
                disabled={!rating || !consent || busy}
                onClick={submit}
                icon={busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              >
                Enviar comentario
              </Button>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
