import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignLeft, AlignCenter, AlignRight, Bold, Italic, CaseUpper, Copy, Trash2, BringToFront, SendToBack, ChevronUp, ChevronDown, Lock, LockOpen,
  AlignHorizontalJustifyCenter, AlignVerticalJustifyCenter, AlignStartVertical, AlignEndVertical, AlignStartHorizontal, AlignEndHorizontal,
  ScanLine, Loader2, CircleCheck, TriangleAlert, ClipboardCheck,
} from 'lucide-react';
import type { DesignElement, GoogleElement, IconElement, ImageElement, NfcElement, QRElement, ShapeElement, StarsElement, TextElement } from '../../types';
import type { EditorApi } from './types';
import { FONTS, getFont, nearestWeight } from '../../lib/catalog';
import { ELEMENT_LABELS, starsAspect } from '../../lib/elements';
import { POSTER_ICONS } from '../../lib/icons';
import { assessQRColors } from '../../lib/qr';
import { analyzeReviewLink } from '../../lib/link';
import { checkDesign } from '../../lib/checks';
import { verifyDesignQR } from '../../lib/exporter';
import { readImageFile } from '../../lib/utils';
import { Badge, Button, ColorField, Field, FileDrop, IconButton, NumberField, Segmented, Select, Slider, TextInput, Toggle, cx } from '../ui';

const PT_PER_MM = 72 / 25.4;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-slate-100 px-4 py-4 last:border-0">
      <h4 className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">{title}</h4>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function TextProps({ el, api }: { el: TextElement; api: EditorApi }) {
  const { updateEl, updateDesign, design, focusTextId } = api;
  const ref = useRef<HTMLTextAreaElement>(null);
  const font = getFont(el.fontFamily);
  const set = (p: Partial<TextElement>, key?: string) => updateEl(el.id, p, key);
  useEffect(() => {
    if (focusTextId && focusTextId.id === el.id) {
      ref.current?.focus();
      ref.current?.select();
    }
  }, [focusTextId, el.id]);
  const value = el.bind === 'businessName' ? design.businessName : el.text;
  return (
    <>
      <Section title="Contenido">
        <textarea
          ref={ref}
          value={value}
          rows={3}
          onChange={(e) => (el.bind === 'businessName' ? updateDesign({ businessName: e.target.value }, 'bname') : set({ text: e.target.value }, `text-${el.id}`))}
          className="w-full resize-y rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
          style={{ fontFamily: `'${el.fontFamily}', sans-serif` }}
        />
        {el.bind === 'businessName' && <p className="text-[11px] text-slate-400">Vinculado al nombre comercial del diseño.</p>}
      </Section>
      <Section title="Tipografía">
        <Select
          value={el.fontFamily}
          onChange={(v) => set({ fontFamily: v, fontWeight: nearestWeight(v, el.fontWeight) })}
          options={FONTS.map((f) => ({ value: f.family, label: `${f.family} · ${f.category === 'sans' ? 'sans' : f.category === 'serif' ? 'serif' : f.category === 'display' ? 'display' : 'manuscrita'}` }))}
        />
        <div className="grid grid-cols-2 gap-2">
          <Select value={String(nearestWeight(el.fontFamily, el.fontWeight))} onChange={(v) => set({ fontWeight: Number(v) })} options={font.weights.map((w) => ({ value: String(w), label: `Peso ${w}` }))} />
          <div className="flex items-center justify-end gap-1">
            <IconButton title="Negrita" active={el.fontWeight >= 700} onClick={() => set({ fontWeight: nearestWeight(el.fontFamily, el.fontWeight >= 700 ? 400 : 700) })}>
              <Bold className="h-4 w-4" />
            </IconButton>
            <IconButton title="Cursiva" active={!!el.italic} onClick={() => set({ italic: !el.italic })}>
              <Italic className="h-4 w-4" />
            </IconButton>
            <IconButton title="Mayúsculas" active={!!el.uppercase} onClick={() => set({ uppercase: !el.uppercase })}>
              <CaseUpper className="h-4 w-4" />
            </IconButton>
          </div>
        </div>
        <Slider label="Tamaño" value={el.fontSize} min={1.2} max={Math.max(40, el.fontSize)} step={0.1} format={(v) => `${v.toFixed(1)} mm · ${(v * PT_PER_MM).toFixed(0)} pt`} onChange={(v) => set({ fontSize: v }, `fs-${el.id}`)} />
        <Segmented
          className="w-full"
          value={el.align}
          onChange={(v) => set({ align: v })}
          options={[
            { value: 'start', label: <AlignLeft className="h-4 w-4" />, title: 'Izquierda' },
            { value: 'middle', label: <AlignCenter className="h-4 w-4" />, title: 'Centro' },
            { value: 'end', label: <AlignRight className="h-4 w-4" />, title: 'Derecha' },
          ]}
        />
        <ColorField label="Color" value={el.color} onChange={(v) => set({ color: v }, `color-${el.id}`)} />
        <Slider label="Interlineado" value={el.lineHeight} min={0.8} max={2.2} step={0.05} onChange={(v) => set({ lineHeight: v }, `lh-${el.id}`)} />
        <Slider label="Espaciado" value={el.letterSpacing} min={-0.5} max={Math.max(3, el.letterSpacing)} step={0.05} unit=" mm" onChange={(v) => set({ letterSpacing: v }, `ls-${el.id}`)} />
      </Section>
    </>
  );
}

function QRProps({ el, api }: { el: QRElement; api: EditorApi }) {
  const { updateEl, design, toast } = api;
  const set = (p: Partial<QRElement>, key?: string) => updateEl(el.id, p, key);
  const link = useMemo(() => analyzeReviewLink(design.link), [design.link]);
  const leg = assessQRColors(el.fg, el.bg, el.quietZone, el.w, link.normalized.length);
  const [verifying, setVerifying] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  useEffect(() => setResult(null), [el.fg, el.bg, el.quietZone, el.moduleStyle, el.ecl, el.logoInCenter, el.w, design.link]);
  return (
    <>
      <Section title="Destino del QR">
        <div className={cx('rounded-xl p-2.5 text-xs', link.level === 'valid' ? 'bg-emerald-50 text-emerald-800' : link.level === 'warning' ? 'bg-amber-50 text-amber-800' : 'bg-rose-50 text-rose-800')}>
          <div className="font-semibold">{link.level === 'empty' ? 'Sin enlace' : link.kind}</div>
          <div className="mt-0.5 break-all font-mono text-[11px] opacity-80">{link.normalized || 'Añade el enlace en la pestaña «Diseño».'}</div>
        </div>
        <Button
          size="sm"
          className="w-full"
          disabled={!link.normalized || verifying}
          icon={verifying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ScanLine className="h-3.5 w-3.5" />}
          onClick={async () => {
            setVerifying(true);
            try {
              const r = await verifyDesignQR(design);
              const msg =
                r.status === 'ok'
                  ? 'Lectura correcta: el QR abre exactamente tu enlace.'
                  : r.status === 'mismatch'
                    ? `El QR se leyó pero apunta a otro destino: ${r.decoded}`
                    : r.status === 'unreadable'
                      ? 'No se pudo leer el QR. Aumenta el contraste, el tamaño o el margen.'
                      : 'No hay QR o enlace para verificar.';
              setResult(msg);
              toast(msg, r.status === 'ok' ? 'success' : 'error');
            } catch (e) {
              toast((e as Error).message, 'error');
            } finally {
              setVerifying(false);
            }
          }}
        >
          Verificar lectura del QR
        </Button>
        {result && <p className="text-[11px] text-slate-500">{result}</p>}
      </Section>
      <Section title="Legibilidad">
        <div className="flex items-center gap-2">
          <Badge tone={leg.level === 'good' ? 'green' : leg.level === 'warn' ? 'amber' : 'red'}>
            {leg.level === 'good' ? <CircleCheck className="h-3 w-3" /> : <TriangleAlert className="h-3 w-3" />}
            {leg.level === 'good' ? 'Óptima' : leg.level === 'warn' ? 'Aceptable' : 'Riesgo de no leerse'}
          </Badge>
          <span className="text-[11px] text-slate-500">Contraste {leg.contrast.toFixed(1)}:1</span>
        </div>
        <ul className="space-y-0.5 text-[11px] text-slate-500">
          {leg.messages.map((m, i) => (
            <li key={i}>• {m}</li>
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-3">
          <ColorField label="Módulos" value={el.fg} onChange={(v) => set({ fg: v }, `qrfg-${el.id}`)} swatches={false} />
          <ColorField label="Fondo" value={el.bg} onChange={(v) => set({ bg: v }, `qrbg-${el.id}`)} swatches={false} />
        </div>
        <Button size="sm" variant="ghost" onClick={() => set({ fg: el.bg, bg: el.fg })}>
          Intercambiar colores
        </Button>
      </Section>
      <Section title="Estilo">
        <Segmented
          className="w-full"
          value={el.moduleStyle}
          onChange={(v) => set({ moduleStyle: v })}
          options={[
            { value: 'square', label: 'Cuadrado' },
            { value: 'rounded', label: 'Redondeado' },
            { value: 'dots', label: 'Puntos' },
          ]}
        />
        <Field label="Corrección de errores" hint="Un nivel más alto tolera más daño o suciedad, pero el código es más denso.">
          <Select
            value={el.logoInCenter ? 'H' : el.ecl}
            onChange={(v) => set({ ecl: v as QRElement['ecl'] })}
            options={[
              { value: 'L', label: 'L · 7 %' },
              { value: 'M', label: 'M · 15 % (recomendado)' },
              { value: 'Q', label: 'Q · 25 %' },
              { value: 'H', label: 'H · 30 %' },
            ]}
          />
        </Field>
        <Toggle checked={!!el.logoInCenter} onChange={(v) => set({ logoInCenter: v })} label="Logotipo en el centro" description={design.logo ? 'Fuerza la corrección H para mantener la lectura.' : 'Sube primero un logotipo.'} />
        <Slider label="Margen silencioso" value={el.quietZone} min={1} max={6} step={1} unit=" módulos" onChange={(v) => set({ quietZone: v })} />
        <Slider label="Esquinas del panel" value={el.radius} min={0} max={el.w * 0.15} step={0.1} unit=" mm" onChange={(v) => set({ radius: v }, `qrr-${el.id}`)} />
        <Slider
          label="Tamaño impreso"
          value={el.w}
          min={15}
          max={Math.max(15, Math.min(design.width, design.height) - 8)}
          step={0.5}
          unit=" mm"
          onChange={(v) => {
            const cx = el.x + el.w / 2;
            const cy = el.y + el.h / 2;
            set({ w: v, h: v, x: cx - v / 2, y: cy - v / 2 }, `qrw-${el.id}`);
          }}
        />
      </Section>
    </>
  );
}

function ImageProps({ el, api }: { el: ImageElement; api: EditorApi }) {
  const { updateEl, updateDesign, design, toast } = api;
  const src = el.bind === 'logo' ? design.logo : el.src;
  return (
    <Section title={el.bind === 'logo' ? 'Logotipo' : 'Imagen'}>
      <FileDrop
        small
        label={el.bind === 'logo' ? 'Subir logotipo' : 'Reemplazar imagen'}
        preview={src}
        onFile={async (f) => {
          try {
            const data = await readImageFile(f, el.bind === 'logo' ? 900 : 1600);
            if (el.bind === 'logo') updateDesign({ logo: data });
            else updateEl(el.id, { src: data });
          } catch (e) {
            toast((e as Error).message, 'error');
          }
        }}
      />
      <Segmented className="w-full" value={el.fit} onChange={(v) => updateEl(el.id, { fit: v })} options={[{ value: 'contain', label: 'Ajustar' }, { value: 'cover', label: 'Rellenar' }]} />
      <Slider label="Esquinas" value={el.radius} min={0} max={Math.min(el.w, el.h) / 2} step={0.1} unit=" mm" onChange={(v) => updateEl(el.id, { radius: v }, `ir-${el.id}`)} />
    </Section>
  );
}

function NfcProps({ el, api }: { el: NfcElement; api: EditorApi }) {
  const set = (p: Partial<NfcElement>, key?: string) => api.updateEl(el.id, p, key);
  return (
    <Section title="Símbolo NFC">
      <Segmented className="w-full" size="sm" value={el.variant} onChange={(v) => set({ variant: v })} options={[{ value: 'badge', label: 'Insignia' }, { value: 'waves', label: 'Ondas' }, { value: 'phone', label: 'Celular' }]} />
      <ColorField label="Color" value={el.color} onChange={(v) => set({ color: v }, `nc-${el.id}`)} />
      <ColorField label="Fondo" value={el.bg} onChange={(v) => set({ bg: v }, `nb-${el.id}`)} allowNone swatches={false} />
      <p className="text-[11px] leading-relaxed text-slate-500">Coloca la etiqueta NFC detrás de este símbolo para que el cliente sepa dónde acercar el teléfono.</p>
    </Section>
  );
}

function StarsProps({ el, api }: { el: StarsElement; api: EditorApi }) {
  return (
    <Section title="Estrellas decorativas">
      <ColorField label="Color" value={el.color} onChange={(v) => api.updateEl(el.id, { color: v }, `sc-${el.id}`)} />
      <Slider label="Cantidad" value={el.count} min={1} max={5} step={1} onChange={(v) => api.updateEl(el.id, { count: v, h: el.w / starsAspect(v) })} />
      <p className="text-[11px] text-slate-500">Elemento decorativo: no representa ninguna calificación verificada.</p>
    </Section>
  );
}

function GoogleProps({ el, api }: { el: GoogleElement; api: EditorApi }) {
  const set = (p: Partial<GoogleElement>, key?: string) => api.updateEl(el.id, p, key);
  return (
    <Section title="Referencia a Google">
      <Segmented className="w-full" value={el.variant} onChange={(v) => set({ variant: v })} options={[{ value: 'color', label: 'Color' }, { value: 'mono', label: 'Monocromo' }]} />
      <Field label="Texto previo">
        <TextInput value={el.label} onChange={(e) => set({ label: e.target.value }, `gl-${el.id}`)} placeholder="Reseñas en" />
      </Field>
      <ColorField label={el.variant === 'mono' ? 'Color' : 'Color del texto previo'} value={el.color} onChange={(v) => set({ color: v }, `gc-${el.id}`)} />
      <Select value={el.fontFamily} onChange={(v) => set({ fontFamily: v })} options={FONTS.map((f) => ({ value: f.family, label: f.family }))} />
    </Section>
  );
}

function IconProps({ el, api }: { el: IconElement; api: EditorApi }) {
  const set = (p: Partial<IconElement>, key?: string) => api.updateEl(el.id, p, key);
  return (
    <Section title="Icono">
      <div className="grid max-h-40 grid-cols-7 gap-1 overflow-y-auto scroll-thin rounded-lg border border-slate-100 p-1">
        {Object.entries(POSTER_ICONS).map(([k, v]) => (
          <button key={k} title={v.label} onClick={() => set({ icon: k })} className={cx('flex aspect-square items-center justify-center rounded-md', el.icon === k ? 'bg-brand-100 text-brand-700' : 'text-slate-500 hover:bg-slate-100')}>
            <v.C width={16} height={16} />
          </button>
        ))}
      </div>
      <ColorField label="Color" value={el.color} onChange={(v) => set({ color: v }, `ic-${el.id}`)} />
      <Slider label="Grosor del trazo" value={el.strokeWidth} min={0.75} max={3} step={0.05} onChange={(v) => set({ strokeWidth: v }, `isw-${el.id}`)} />
    </Section>
  );
}

function ShapeProps({ el, api }: { el: ShapeElement; api: EditorApi }) {
  const set = (p: Partial<ShapeElement>, key?: string) => api.updateEl(el.id, p, key);
  return (
    <Section title="Forma">
      <Segmented className="w-full" size="sm" value={el.shape} onChange={(v) => set({ shape: v })} options={[{ value: 'rect', label: 'Rectángulo' }, { value: 'ellipse', label: 'Elipse' }, { value: 'line', label: 'Línea' }]} />
      <ColorField label="Relleno" value={el.fill} onChange={(v) => set({ fill: v }, `sf-${el.id}`)} allowNone />
      <ColorField label="Borde" value={el.stroke} onChange={(v) => set({ stroke: v, strokeWidth: el.strokeWidth || 0.5 }, `ss-${el.id}`)} allowNone swatches={false} />
      <Slider label="Grosor del borde" value={el.strokeWidth} min={0} max={4} step={0.05} unit=" mm" onChange={(v) => set({ strokeWidth: v }, `ssw-${el.id}`)} />
      {el.shape === 'rect' && <Slider label="Esquinas" value={el.radius} min={0} max={Math.min(el.w, el.h) / 2} step={0.1} unit=" mm" onChange={(v) => set({ radius: v }, `sr-${el.id}`)} />}
    </Section>
  );
}

function ArrangeSection({ el, api }: { el: DesignElement; api: EditorApi }) {
  const { updateEl, reorder, duplicateSelected, removeSelected, design } = api;
  const set = (p: Partial<DesignElement>, key?: string) => updateEl(el.id, p, key);
  const lockedAspect = ['qr', 'nfc', 'icon', 'stars', 'google'].includes(el.type);
  return (
    <Section title="Posición y tamaño">
      <div className="grid grid-cols-4 gap-1">
        <IconButton title="Alinear a la izquierda (margen)" onClick={() => set({ x: 4 })}><AlignStartVertical className="h-4 w-4" /></IconButton>
        <IconButton title="Centrar horizontalmente" onClick={() => set({ x: (design.width - el.w) / 2 })}><AlignHorizontalJustifyCenter className="h-4 w-4" /></IconButton>
        <IconButton title="Alinear a la derecha (margen)" onClick={() => set({ x: design.width - el.w - 4 })}><AlignEndVertical className="h-4 w-4" /></IconButton>
        <IconButton title="Centrar verticalmente" onClick={() => set({ y: (design.height - el.h) / 2 })}><AlignVerticalJustifyCenter className="h-4 w-4" /></IconButton>
        <IconButton title="Arriba (margen)" onClick={() => set({ y: 4 })}><AlignStartHorizontal className="h-4 w-4" /></IconButton>
        <IconButton title="Abajo (margen)" onClick={() => set({ y: design.height - el.h - 4 })}><AlignEndHorizontal className="h-4 w-4" /></IconButton>
        <IconButton title="Traer al frente" onClick={() => reorder(el.id, 'front')}><BringToFront className="h-4 w-4" /></IconButton>
        <IconButton title="Enviar al fondo" onClick={() => reorder(el.id, 'back')}><SendToBack className="h-4 w-4" /></IconButton>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <NumberField label="X" value={el.x} onChange={(v) => set({ x: v }, `x-${el.id}`)} />
        <NumberField label="Y" value={el.y} onChange={(v) => set({ y: v }, `y-${el.id}`)} />
        <NumberField
          label="Ancho"
          value={el.w}
          min={1}
          onChange={(v) => {
            const w = Math.max(1, v);
            if (el.type === 'text') set({ w } as Partial<DesignElement>, `w-${el.id}`);
            else if (el.type === 'stars') set({ w, h: w / starsAspect(el.count) } as Partial<DesignElement>, `w-${el.id}`);
            else set(lockedAspect ? { w, h: (el.h / el.w) * w } : { w }, `w-${el.id}`);
          }}
        />
        <NumberField
          label="Alto"
          value={el.h}
          min={0.2}
          onChange={(v) => {
            if (el.type === 'text' || el.type === 'stars') return;
            const h = Math.max(0.2, v);
            set(lockedAspect ? { h, w: (el.w / el.h) * h } : { h }, `h-${el.id}`);
          }}
        />
      </div>
      <Slider label="Rotación" value={el.rotation} min={-180} max={180} step={1} unit="°" onChange={(v) => set({ rotation: v }, `r-${el.id}`)} />
      <Slider label="Opacidad" value={el.opacity} min={0.05} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ opacity: v }, `o-${el.id}`)} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" icon={<Copy className="h-3.5 w-3.5" />} onClick={duplicateSelected}>Duplicar</Button>
        <Button size="sm" icon={el.locked ? <LockOpen className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />} onClick={() => set({ locked: !el.locked })}>
          {el.locked ? 'Desbloquear' : 'Bloquear'}
        </Button>
        <Button size="sm" variant="danger" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={removeSelected}>Eliminar</Button>
      </div>
      <div className="flex gap-1">
        <IconButton title="Subir una capa" onClick={() => reorder(el.id, 'up')}><ChevronUp className="h-4 w-4" /></IconButton>
        <IconButton title="Bajar una capa" onClick={() => reorder(el.id, 'down')}><ChevronDown className="h-4 w-4" /></IconButton>
      </div>
    </Section>
  );
}

function MultiSection({ api }: { api: EditorApi }) {
  const { design, selected, commit, duplicateSelected, removeSelected } = api;
  const els = design.elements.filter((e) => selected.includes(e.id));
  const x1 = Math.min(...els.map((e) => e.x));
  const x2 = Math.max(...els.map((e) => e.x + e.w));
  const y1 = Math.min(...els.map((e) => e.y));
  const y2 = Math.max(...els.map((e) => e.y + e.h));
  const apply = (fn: (e: DesignElement) => Partial<DesignElement>) =>
    commit({ ...design, elements: design.elements.map((e) => (selected.includes(e.id) && !e.locked ? ({ ...e, ...fn(e) } as DesignElement) : e)) });
  return (
    <Section title={`${els.length} elementos seleccionados`}>
      <div className="grid grid-cols-6 gap-1">
        <IconButton title="Alinear izquierdas" onClick={() => apply(() => ({ x: x1 }))}><AlignStartVertical className="h-4 w-4" /></IconButton>
        <IconButton title="Centrar horizontalmente" onClick={() => apply((e) => ({ x: (x1 + x2) / 2 - e.w / 2 }))}><AlignHorizontalJustifyCenter className="h-4 w-4" /></IconButton>
        <IconButton title="Alinear derechas" onClick={() => apply((e) => ({ x: x2 - e.w }))}><AlignEndVertical className="h-4 w-4" /></IconButton>
        <IconButton title="Alinear arriba" onClick={() => apply(() => ({ y: y1 }))}><AlignStartHorizontal className="h-4 w-4" /></IconButton>
        <IconButton title="Centrar verticalmente" onClick={() => apply((e) => ({ y: (y1 + y2) / 2 - e.h / 2 }))}><AlignVerticalJustifyCenter className="h-4 w-4" /></IconButton>
        <IconButton title="Alinear abajo" onClick={() => apply((e) => ({ y: y2 - e.h }))}><AlignEndHorizontal className="h-4 w-4" /></IconButton>
      </div>
      <Button size="sm" className="w-full" onClick={() => apply((e) => ({ x: e.x + (design.width - (x1 + x2)) / 2 }))}>
        Centrar el grupo en la página
      </Button>
      <div className="flex gap-2">
        <Button size="sm" icon={<Copy className="h-3.5 w-3.5" />} onClick={duplicateSelected}>Duplicar</Button>
        <Button size="sm" variant="danger" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={removeSelected}>Eliminar</Button>
      </div>
    </Section>
  );
}

function DesignReview({ api }: { api: EditorApi }) {
  const issues = useMemo(() => checkDesign(api.design), [api.design]);
  const errors = issues.filter((i) => i.level === 'error').length;
  const warns = issues.filter((i) => i.level === 'warning').length;
  return (
    <Section title="Revisión para impresión">
      <div className="flex items-center gap-2">
        <ClipboardCheck className="h-4 w-4 text-slate-400" />
        <span className="text-sm font-semibold text-slate-700">{errors ? `${errors} error(es)` : warns ? `${warns} advertencia(s)` : 'Listo para imprimir'}</span>
      </div>
      <ul className="space-y-1.5">
        {issues.map((i, k) => (
          <li key={k}>
            <button
              disabled={!i.elementId}
              onClick={() => i.elementId && api.setSelected([i.elementId])}
              className="flex w-full items-start gap-2 text-left text-xs disabled:cursor-default"
            >
              <span className={cx('mt-1 h-2 w-2 shrink-0 rounded-full', i.level === 'error' ? 'bg-rose-500' : i.level === 'warning' ? 'bg-amber-500' : 'bg-emerald-500')} />
              <span className={cx('text-slate-600', i.elementId && 'hover:text-brand-700')}>{i.text}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-slate-400">Clic en un elemento del lienzo para editarlo. Doble clic sobre un texto para escribir.</p>
    </Section>
  );
}

export default function PropertiesPanel({ api }: { api: EditorApi }) {
  const { design, selected } = api;
  const els = design.elements.filter((e) => selected.includes(e.id));
  if (!els.length) return <DesignReview api={api} />;
  if (els.length > 1) return <MultiSection api={api} />;
  const el = els[0];
  return (
    <div>
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-brand-600">{ELEMENT_LABELS[el.type]}</div>
          <input
            className="w-full rounded bg-transparent text-sm font-semibold text-slate-800 outline-none focus:bg-slate-50"
            value={el.name ?? ''}
            placeholder={ELEMENT_LABELS[el.type]}
            onChange={(e) => api.updateEl(el.id, { name: e.target.value }, `name-${el.id}`)}
          />
        </div>
      </div>
      {el.type === 'text' && <TextProps el={el} api={api} />}
      {el.type === 'qr' && <QRProps el={el} api={api} />}
      {el.type === 'image' && <ImageProps el={el} api={api} />}
      {el.type === 'nfc' && <NfcProps el={el} api={api} />}
      {el.type === 'stars' && <StarsProps el={el} api={api} />}
      {el.type === 'google' && <GoogleProps el={el} api={api} />}
      {el.type === 'icon' && <IconProps el={el} api={api} />}
      {el.type === 'shape' && <ShapeProps el={el} api={api} />}
      <ArrangeSection el={el} api={api} />
    </div>
  );
}
