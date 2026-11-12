import React, { useMemo, useState } from 'react';
import { Check, LayoutTemplate, Palette, Ruler, Sparkles } from 'lucide-react';
import { useStore } from '../store';
import { FORMATS, MESSAGE_PRESETS, getBusinessType } from '../lib/catalog';
import { TEMPLATES, createDesign } from '../lib/templates';
import PosterSVG from '../components/PosterSVG';
import { Alert, Button, Card, NumberField, PageHeader, TextInput, Toggle, cx } from '../components/ui';
import { clamp } from '../lib/utils';

export default function Templates() {
  const { profile, addDesign, go, fontsVersion } = useStore();
  const type = getBusinessType(profile.type);
  const [formatId, setFormatId] = useState('a6');
  const [custom, setCustom] = useState({ w: 120, h: 170 });
  const [useBrand, setUseBrand] = useState(false);
  const [presetIdx, setPresetIdx] = useState(-1);
  const [headline, setHeadline] = useState(type.headline);
  const [subline, setSubline] = useState(type.subline);

  const dims = formatId === 'custom' ? { width: custom.w, height: custom.h } : {};

  const previews = useMemo(
    () =>
      TEMPLATES.map((t) =>
        createDesign({
          templateId: t.id,
          formatId,
          ...dims,
          profile: { ...profile, name: profile.name || 'Tu Negocio' },
          useBrand,
          headline,
          subline,
        }),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [formatId, custom.w, custom.h, useBrand, headline, subline, profile, fontsVersion],
  );

  const use = (templateId: string) => {
    const d = createDesign({ templateId, formatId, ...dims, profile, useBrand, headline, subline });
    addDesign(d, 'editor');
  };

  return (
    <div>
      <PageHeader
        title="Galería de plantillas"
        subtitle="8 estilos profesionales que se adaptan automáticamente a cada formato de impresión. Elige uno y personalízalo en el editor."
      />

      {!profile.name && (
        <Alert tone="info" className="mb-5" title="Consejo">
          Completa los datos de tu negocio en el{' '}
          <button className="font-semibold underline" onClick={() => go('dashboard')}>
            panel principal
          </button>{' '}
          para ver las plantillas con tu nombre, logotipo y enlace real.
        </Alert>
      )}

      <Card className="mb-6 p-4 sm:p-5">
        <div className="grid gap-5 lg:grid-cols-[1.25fr_1fr]">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-600">
              <Ruler className="h-4 w-4 text-slate-400" /> Formato de impresión
            </div>
            <div className="flex flex-wrap gap-2">
              {[...FORMATS, { id: 'custom', name: 'Personalizado', description: 'Medidas libres', width: 0, height: 0 }].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFormatId(f.id)}
                  className={cx(
                    'rounded-xl border px-3 py-2 text-left transition',
                    formatId === f.id ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-100' : 'border-slate-200 bg-white hover:border-slate-300',
                  )}
                >
                  <div className={cx('text-sm font-bold', formatId === f.id ? 'text-brand-800' : 'text-slate-800')}>{f.name}</div>
                  <div className="text-[11px] text-slate-500">{f.description}</div>
                </button>
              ))}
            </div>
            {formatId === 'custom' && (
              <div className="mt-3 grid max-w-xs grid-cols-2 gap-2">
                <NumberField label="Ancho" value={custom.w} min={40} max={420} onChange={(v) => setCustom((c) => ({ ...c, w: clamp(v, 40, 420) }))} />
                <NumberField label="Alto" value={custom.h} min={40} max={600} onChange={(v) => setCustom((c) => ({ ...c, h: clamp(v, 40, 600) }))} />
              </div>
            )}
            <div className="mt-4 max-w-md">
              <Toggle
                checked={useBrand}
                onChange={setUseBrand}
                label="Aplicar mis colores corporativos"
                description="Sustituye el color de acento de cada plantilla por tus colores de marca."
              />
              {useBrand && (
                <div className="ml-12 mt-2 flex items-center gap-2 text-xs text-slate-500">
                  <Palette className="h-3.5 w-3.5" />
                  <span className="h-4 w-4 rounded border border-black/10" style={{ background: profile.primary }} />
                  <span className="h-4 w-4 rounded border border-black/10" style={{ background: profile.secondary }} />
                  <button className="font-semibold text-brand-700 hover:underline" onClick={() => go('dashboard')}>
                    Cambiar colores
                  </button>
                </div>
              )}
            </div>
          </div>
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-600">
              <Sparkles className="h-4 w-4 text-slate-400" /> Mensaje del cartel
            </div>
            <div className="space-y-2">
              <TextInput value={headline} onChange={(e) => { setHeadline(e.target.value); setPresetIdx(-1); }} placeholder="Titular" maxLength={70} />
              <TextInput value={subline} onChange={(e) => { setSubline(e.target.value); setPresetIdx(-1); }} placeholder="Mensaje secundario" maxLength={90} />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                onClick={() => { setHeadline(type.headline); setSubline(type.subline); setPresetIdx(-2); }}
                className={cx('rounded-full border px-2.5 py-1 text-[11px] font-semibold', presetIdx === -2 ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50')}
              >
                Sugerido para {type.label.toLowerCase()}
              </button>
              {MESSAGE_PRESETS.map((p, i) => (
                <button
                  key={i}
                  onClick={() => { setHeadline(p.headline); setSubline(p.subline); setPresetIdx(i); }}
                  className={cx('rounded-full border px-2.5 py-1 text-[11px] font-semibold', presetIdx === i ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50')}
                >
                  {p.headline}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {TEMPLATES.map((t, i) => {
          const d = previews[i];
          const suggested = t.id === type.suggestedTemplate;
          return (
            <Card key={t.id} className="group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-xl">
              <button onClick={() => use(t.id)} className="relative flex h-72 items-center justify-center bg-gradient-to-b from-slate-100 to-slate-200/70 p-5">
                <PosterSVG design={d} mode="thumb" className="h-full w-auto max-w-full rounded-[3px] shadow-[0_12px_30px_-8px_rgba(15,23,42,.35)] transition group-hover:scale-[1.02]" />
                {suggested && (
                  <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-slate-900 px-2 py-1 text-[10px] font-bold text-white">
                    <Check className="h-3 w-3" /> Recomendada
                  </span>
                )}
              </button>
              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{t.name}</h3>
                    <p className="mt-0.5 text-xs text-slate-500">{t.description}</p>
                  </div>
                  <div className="flex shrink-0 -space-x-1">
                    {t.swatch.map((c) => (
                      <span key={c} className="h-4 w-4 rounded-full border-2 border-white shadow-sm" style={{ background: c }} />
                    ))}
                  </div>
                </div>
                <Button variant="primary" className="mt-4 w-full" onClick={() => use(t.id)} icon={<LayoutTemplate className="h-4 w-4" />}>
                  Usar plantilla
                </Button>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
