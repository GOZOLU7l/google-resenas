import React, { useMemo } from 'react';
import {
  ArrowRight, Building2, CircleCheck, FileDown, LayoutTemplate, Nfc, PenTool, QrCode, ShieldCheck, Smartphone, Star, Store, Circle, ScanLine, MessageSquareText,
} from 'lucide-react';
import { useStore } from '../store';
import { analyzeReviewLink } from '../lib/link';
import { TEMPLATES, createDesign } from '../lib/templates';
import { getBusinessType, getFormat } from '../lib/catalog';
import { formatDate } from '../lib/utils';
import PosterSVG from '../components/PosterSVG';
import BusinessForm from '../components/BusinessForm';
import { Badge, Button, Card, SectionTitle, cx } from '../components/ui';

export default function Dashboard() {
  const { profile, designs, go, openDesign, addDesign, current } = useStore();
  const analysis = useMemo(() => analyzeReviewLink(profile.link), [profile.link]);
  const linkOk = analysis.level === 'valid' || analysis.level === 'warning';

  const steps = [
    { done: !!profile.name.trim(), label: 'Datos del negocio', hint: 'Nombre y tipo de establecimiento' },
    { done: linkOk, label: 'Enlace de reseñas', hint: analysis.level === 'empty' ? 'Pega tu enlace oficial de Google' : analysis.summary },
    { done: !!profile.logo, label: 'Logotipo', hint: 'Opcional, pero recomendado' },
    { done: designs.length > 0, label: 'Primer cartel', hint: 'Elige una plantilla y personalízala' },
  ];
  const progress = steps.filter((s) => s.done).length;

  const featured = useMemo(() => {
    const type = getBusinessType(profile.type);
    const ids = [type.suggestedTemplate, ...TEMPLATES.map((t) => t.id).filter((id) => id !== type.suggestedTemplate)].slice(0, 4);
    return ids.map((id) => createDesign({ templateId: id, formatId: 'a6', profile: { ...profile, name: profile.name || 'Tu Negocio' }, useBrand: false }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.name, profile.type, profile.logo, profile.link]);

  const recent = designs.slice().sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 4);
  const formatsUsed = new Set(designs.map((d) => d.formatId)).size;

  return (
    <div className="space-y-8">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-6 py-8 text-white sm:px-10 sm:py-10">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-600/40 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full bg-cyan-500/20 blur-3xl" />
        <div className="relative grid items-center gap-8 lg:grid-cols-[1.3fr_1fr]">
          <div>
            <Badge tone="brand" className="!bg-white/10 !text-brand-100 !ring-white/20">
              <Nfc className="h-3 w-3" /> NFC + QR · Reseñas auténticas en Google
            </Badge>
            <h1 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
              Convierte cada visita en una <span className="bg-gradient-to-r from-amber-300 to-yellow-200 bg-clip-text text-transparent">reseña real</span>
            </h1>
            <p className="mt-3 max-w-xl text-[15px] text-slate-300">
              Diseña carteles, tarjetas y placas con QR y NFC que llevan a tus clientes directamente al formulario oficial de reseñas de tu negocio en Google.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Button variant="primary" size="lg" onClick={() => go('templates')} icon={<LayoutTemplate className="h-5 w-5" />}>
                Crear un cartel
              </Button>
              <Button size="lg" className="!border-white/15 !bg-white/10 !text-white hover:!bg-white/20" onClick={() => go('qr')} icon={<QrCode className="h-5 w-5" />}>
                Generar QR
              </Button>
              <Button size="lg" className="!border-white/15 !bg-white/10 !text-white hover:!bg-white/20" onClick={() => go('nfc')} icon={<Nfc className="h-5 w-5" />}>
                Programar NFC
              </Button>
            </div>
          </div>
          <div className="hidden items-start justify-center gap-4 lg:flex">
            {featured.slice(0, 2).map((d, i) => (
              <div key={d.id} className={cx('w-40 overflow-hidden rounded-lg shadow-2xl ring-1 ring-white/10 floaty', i === 1 && 'mt-10')} style={{ animationDelay: `${i * 0.8}s` }}>
                <PosterSVG design={d} mode="thumb" className="block h-auto w-full" />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Indicadores */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Diseños guardados', value: designs.length, Icon: PenTool, tone: 'text-brand-600 bg-brand-50' },
          { label: 'Formatos usados', value: formatsUsed, Icon: FileDown, tone: 'text-violet-600 bg-violet-50' },
          { label: 'Plantillas disponibles', value: TEMPLATES.length, Icon: LayoutTemplate, tone: 'text-amber-600 bg-amber-50' },
          {
            label: 'Enlace de reseñas',
            value: analysis.level === 'empty' ? 'Pendiente' : analysis.level === 'valid' ? 'Válido' : analysis.level === 'warning' ? 'Revisar' : 'Con errores',
            Icon: ShieldCheck,
            tone: analysis.level === 'valid' ? 'text-emerald-600 bg-emerald-50' : analysis.level === 'empty' ? 'text-slate-500 bg-slate-100' : 'text-amber-600 bg-amber-50',
          },
        ].map(({ label, value, Icon, tone }) => (
          <Card key={label} className="p-4">
            <div className={cx('mb-3 flex h-9 w-9 items-center justify-center rounded-xl', tone)}>
              <Icon className="h-[18px] w-[18px]" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900">{value}</div>
            <div className="text-xs font-medium text-slate-500">{label}</div>
          </Card>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        {/* Perfil del negocio */}
        <Card className="p-5 sm:p-6">
          <SectionTitle icon={<Building2 className="h-5 w-5" />} title="Mi negocio" subtitle="Estos datos se usan en todas las plantillas, el QR y la etiqueta NFC." />
          <div className="mt-5">
            <BusinessForm />
          </div>
        </Card>

        <div className="space-y-6">
          {/* Progreso */}
          <Card className="p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Primeros pasos</h3>
              <span className="text-xs font-semibold text-slate-500">
                {progress}/{steps.length}
              </span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-gradient-to-r from-brand-500 to-violet-500 transition-all" style={{ width: `${(progress / steps.length) * 100}%` }} />
            </div>
            <ul className="mt-4 space-y-3">
              {steps.map((s) => (
                <li key={s.label} className="flex items-start gap-3">
                  {s.done ? <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-300" />}
                  <div>
                    <div className={cx('text-sm font-semibold', s.done ? 'text-slate-500 line-through decoration-slate-300' : 'text-slate-800')}>{s.label}</div>
                    <div className="text-xs text-slate-500">{s.hint}</div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <Button variant="primary" onClick={() => go('templates')} icon={<LayoutTemplate className="h-4 w-4" />}>
                Plantillas
              </Button>
              <Button onClick={() => (current ? go('editor') : go('templates'))} icon={<PenTool className="h-4 w-4" />}>
                {current ? 'Seguir editando' : 'Editor'}
              </Button>
            </div>
          </Card>

          {/* Experiencia del cliente */}
          <Card className="p-5 sm:p-6">
            <h3 className="font-bold text-slate-900">Así lo vive tu cliente</h3>
            <ol className="mt-4 space-y-3">
              {[
                { Icon: Store, t: 'Ve el cartel en tu mostrador, mesa o pared.' },
                { Icon: Smartphone, t: 'Acerca su celular a la etiqueta NFC o escanea el QR.' },
                { Icon: ScanLine, t: 'Se abre el enlace oficial de reseñas de tu negocio en Google.' },
                { Icon: MessageSquareText, t: 'Deja libremente su calificación y su opinión auténtica.' },
              ].map(({ Icon, t }, i) => (
                <li key={i} className="flex items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                    <Icon className="h-4 w-4" />
                  </div>
                  <span className="text-sm text-slate-600">{t}</span>
                </li>
              ))}
            </ol>
            <div className="mt-4 rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
              <b>Buenas prácticas:</b> pide opiniones a todos tus clientes por igual. Las políticas de Google prohíben ofrecer incentivos a cambio de reseñas y filtrar o
              solicitar solo opiniones positivas.
            </div>
          </Card>
        </div>
      </div>

      {/* Recientes */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">{recent.length ? 'Diseños recientes' : 'Empieza con una plantilla'}</h2>
          <button onClick={() => go(recent.length ? 'history' : 'templates')} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
            Ver todo <ArrowRight className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {(recent.length ? recent : featured).map((d) => (
            <button
              key={d.id}
              onClick={() => (recent.length ? openDesign(d.id) : addDesign(createDesign({ templateId: d.templateId, formatId: 'a6', profile })))}
              className="group overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-soft transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-lg"
            >
              <div className="flex h-56 items-center justify-center bg-slate-100 p-4">
                <PosterSVG design={d} mode="thumb" className="h-full w-auto max-w-full rounded shadow-md" />
              </div>
              <div className="p-3">
                <div className="truncate text-sm font-semibold text-slate-800">{recent.length ? d.name : TEMPLATES.find((t) => t.id === d.templateId)?.name}</div>
                <div className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                  {recent.length ? (
                    <>
                      {getFormat(d.formatId)?.name ?? 'Personalizado'} · {formatDate(d.updatedAt)}
                    </>
                  ) : (
                    <>
                      <Star className="h-3 w-3" /> Usar esta plantilla
                    </>
                  )}
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
