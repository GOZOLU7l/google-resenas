import React, { useMemo, useState } from 'react';
import {
  Type, Heading, Image as ImageIcon, QrCode, Star, Square, Circle, Minus, Eye, EyeOff, Lock, LockOpen, ChevronUp, ChevronDown, Search, RectangleHorizontal,
  Layers, PaintBucket, Plus, Settings2, Shapes, Smile,
} from 'lucide-react';
import type { BgPattern, Design, DesignElement } from '../../types';
import type { EditorApi } from './types';
import { mkGoogle, mkIcon, mkImage, mkLogo, mkNfc, mkQR, mkShape, mkStars, mkText, ELEMENT_LABELS } from '../../lib/elements';
import { POSTER_ICONS, ICON_GROUPS } from '../../lib/icons';
import { BG_GRADIENTS, FONTS, FORMATS, getFormat } from '../../lib/catalog';
import { TEMPLATES, regenerateDesign, scaleDesign } from '../../lib/templates';
import { analyzeReviewLink } from '../../lib/link';
import { slugOfTracked, trackedUrl } from '../../lib/supabase';
import { useStore } from '../../store';
import { readImageFile, clamp } from '../../lib/utils';
import { NfcGlyph, GOOGLE_COLORS } from '../PosterSVG';
import { Button, ColorField, Field, FileDrop, LinkChecks, NumberField, Segmented, Select, Slider, TextInput, Toggle, cx } from '../ui';

export type LeftTab = 'add' | 'background' | 'layers' | 'design';

export const LEFT_TABS: { id: LeftTab; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'add', label: 'Añadir', Icon: Plus },
  { id: 'background', label: 'Fondo', Icon: PaintBucket },
  { id: 'layers', label: 'Capas', Icon: Layers },
  { id: 'design', label: 'Diseño', Icon: Settings2 },
];

function centered<T extends DesignElement>(el: T, d: Design): T {
  return { ...el, x: (d.width - el.w) / 2, y: (d.height - el.h) / 2 };
}

function Tile({ onClick, children, label, className }: { onClick: () => void; children: React.ReactNode; label: string; className?: string }) {
  return (
    <button
      onClick={onClick}
      className={cx('flex flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white p-2.5 text-[11px] font-semibold text-slate-600 transition hover:border-brand-300 hover:bg-brand-50/50 hover:text-brand-700', className)}
    >
      {children}
      <span className="leading-tight">{label}</span>
    </button>
  );
}

function AddTab({ api }: { api: EditorApi }) {
  const { design: d, addElement, profile, toast } = api;
  const u = Math.min(d.width, d.height) / 100;
  const [q, setQ] = useState('');
  const icons = useMemo(() => Object.entries(POSTER_ICONS).filter(([k, v]) => !q || v.label.toLowerCase().includes(q.toLowerCase()) || k.includes(q.toLowerCase())), [q]);

  const add = (el: DesignElement) => addElement(centered(el, d));

  return (
    <div className="space-y-5">
      <section>
        <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Texto</h4>
        <div className="space-y-2">
          <button onClick={() => add(mkText({ name: 'Título', text: 'Escribe un titular', x: 0, y: 0, w: d.width * 0.8, fontSize: u * 8, fontWeight: 700, fontFamily: 'Poppins' }))} className="flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left hover:border-brand-300">
            <Heading className="h-4 w-4 text-slate-400" />
            <span className="text-lg font-extrabold text-slate-800">Añadir título</span>
          </button>
          <button onClick={() => add(mkText({ name: 'Texto', text: 'Escribe un texto', x: 0, y: 0, w: d.width * 0.7, fontSize: u * 4.5, fontWeight: 400 }))} className="flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left hover:border-brand-300">
            <Type className="h-4 w-4 text-slate-400" />
            <span className="text-sm text-slate-700">Añadir texto</span>
          </button>
          <button
            onClick={() => add(mkText({ name: 'Nombre del negocio', bind: 'businessName', text: d.businessName, x: 0, y: 0, w: d.width * 0.8, fontSize: u * 6, fontWeight: 700, fontFamily: 'Montserrat', uppercase: true, letterSpacing: u * 0.3 }))}
            className="flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left hover:border-brand-300"
          >
            <Type className="h-4 w-4 text-slate-400" />
            <span className="text-xs font-bold uppercase tracking-widest text-slate-700">Nombre del negocio</span>
          </button>
        </div>
      </section>

      <section>
        <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Reseñas, QR y NFC</h4>
        <div className="grid grid-cols-3 gap-2">
          <Tile label="Código QR" onClick={() => add(mkQR({ x: 0, y: 0, w: Math.max(25, Math.min(d.width, d.height) * 0.42) }))}>
            <QrCode className="h-6 w-6" />
          </Tile>
          {(['badge', 'waves', 'phone'] as const).map((v) => (
            <Tile key={v} label={v === 'badge' ? 'NFC insignia' : v === 'waves' ? 'NFC ondas' : 'NFC celular'} onClick={() => add(mkNfc({ x: 0, y: 0, w: u * 12, variant: v, color: '#111827' }))}>
              <svg viewBox="0 0 24 24" className="h-6 w-6">
                <NfcGlyph variant={v} color="#334155" bg="transparent" />
              </svg>
            </Tile>
          ))}
          <Tile label="Estrellas" onClick={() => add(mkStars({ x: 0, y: 0, w: u * 34 }))}>
            <div className="flex text-amber-400">
              {[0, 1, 2].map((i) => (
                <Star key={i} className="h-4 w-4 fill-current" />
              ))}
            </div>
          </Tile>
          <Tile label="Google color" onClick={() => add(mkGoogle({ x: 0, y: 0, w: u * 46, h: u * 6.5 }))}>
            <span className="text-sm font-bold">
              {'Google'.split('').map((c, i) => (
                <span key={i} style={{ color: GOOGLE_COLORS[i] }}>
                  {c}
                </span>
              ))}
            </span>
          </Tile>
          <Tile label="Google mono" onClick={() => add(mkGoogle({ x: 0, y: 0, w: u * 46, h: u * 6.5, variant: 'mono', color: '#111827' }))}>
            <span className="text-sm font-bold text-slate-700">Google</span>
          </Tile>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-slate-400">Las estrellas son decorativas: no muestran ninguna calificación real.</p>
      </section>

      <section>
        <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Imágenes</h4>
        <div className="grid grid-cols-2 gap-2">
          <Tile label="Logotipo" onClick={() => add(mkLogo(0, 0, u * 34, u * 16))}>
            <ImageIcon className="h-6 w-6" />
          </Tile>
          <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white p-2.5 text-[11px] font-semibold text-slate-600 hover:border-brand-300 hover:bg-brand-50/50 hover:text-brand-700">
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try {
                  const src = await readImageFile(f, 1600);
                  const img = new Image();
                  img.onload = () => {
                    const w = d.width * 0.5;
                    const h = w * (img.height / img.width || 1);
                    add(mkImage({ x: 0, y: 0, w, h, src, name: f.name.slice(0, 30) }));
                  };
                  img.src = src;
                } catch (err) {
                  toast((err as Error).message, 'error');
                }
              }}
            />
            <Plus className="h-6 w-6" />
            Subir imagen
          </label>
        </div>
      </section>

      <section>
        <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Formas</h4>
        <div className="grid grid-cols-4 gap-2">
          <Tile label="Rect." onClick={() => add(mkShape({ x: 0, y: 0, w: u * 40, h: u * 20, fill: profile.primary }))}>
            <Square className="h-5 w-5" />
          </Tile>
          <Tile label="Redond." onClick={() => add(mkShape({ x: 0, y: 0, w: u * 40, h: u * 20, fill: profile.primary, radius: u * 4 }))}>
            <RectangleHorizontal className="h-5 w-5" />
          </Tile>
          <Tile label="Círculo" onClick={() => add(mkShape({ shape: 'ellipse', x: 0, y: 0, w: u * 25, h: u * 25, fill: profile.primary }))}>
            <Circle className="h-5 w-5" />
          </Tile>
          <Tile label="Línea" onClick={() => add(mkShape({ shape: 'line', x: 0, y: 0, w: u * 40, h: u * 0.6, fill: '#111827', stroke: '#111827', strokeWidth: u * 0.4 }))}>
            <Minus className="h-5 w-5" />
          </Tile>
          <Tile label="Marco" onClick={() => add(mkShape({ x: 0, y: 0, w: d.width - 8, h: d.height - 8, fill: 'none', stroke: profile.primary, strokeWidth: 0.6, radius: 2, name: 'Marco' }))} className="col-span-2">
            <Shapes className="h-5 w-5" />
          </Tile>
        </div>
      </section>

      <section>
        <h4 className="mb-2 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          <Smile className="h-3.5 w-3.5" /> Iconos
        </h4>
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar icono…" className="h-8 pl-8 text-xs" />
        </div>
        {(q ? ['Resultados'] : ICON_GROUPS).map((g) => {
          const list = q ? icons : icons.filter(([, v]) => v.group === g);
          if (!list.length) return null;
          return (
            <div key={g} className="mb-3">
              {!q && <div className="mb-1 text-[10px] font-semibold text-slate-400">{g}</div>}
              <div className="grid grid-cols-6 gap-1">
                {list.map(([k, v]) => (
                  <button key={k} title={v.label} onClick={() => add(mkIcon({ x: 0, y: 0, w: u * 12, icon: k, color: profile.primary }))} className="flex aspect-square items-center justify-center rounded-lg text-slate-600 hover:bg-brand-50 hover:text-brand-700">
                    <v.C width={18} height={18} />
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}

const PATTERNS: { id: BgPattern; label: string }[] = [
  { id: 'none', label: 'Ninguno' },
  { id: 'dots', label: 'Puntos' },
  { id: 'grid', label: 'Cuadrícula' },
  { id: 'diagonal', label: 'Diagonales' },
  { id: 'waves', label: 'Ondas' },
  { id: 'confetti', label: 'Confeti' },
];

function BackgroundTab({ api }: { api: EditorApi }) {
  const { design: d, updateDesign, toast } = api;
  const bg = d.background;
  const set = (p: Partial<typeof bg>, key?: string) => updateDesign({ background: { ...bg, ...p } }, key);
  return (
    <div className="space-y-5">
      <Segmented
        className="w-full"
        value={bg.type}
        onChange={(v) => set({ type: v })}
        options={[
          { value: 'solid', label: 'Color' },
          { value: 'gradient', label: 'Degradado' },
          { value: 'image', label: 'Imagen' },
        ]}
      />
      {bg.type !== 'image' && <ColorField label={bg.type === 'gradient' ? 'Color inicial' : 'Color de fondo'} value={bg.color} onChange={(v) => set({ color: v }, 'bg-color')} />}
      {bg.type === 'gradient' && (
        <>
          <ColorField label="Color final" value={bg.color2} onChange={(v) => set({ color2: v }, 'bg-color2')} />
          <Slider label="Ángulo" value={bg.angle} min={0} max={360} unit="°" onChange={(v) => set({ angle: v }, 'bg-angle')} />
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-600">Degradados sugeridos</span>
            <div className="grid grid-cols-5 gap-1.5">
              {BG_GRADIENTS.map(([a, b, ang], i) => (
                <button key={i} onClick={() => set({ color: a, color2: b, angle: ang })} className="aspect-square rounded-lg border border-black/10 transition hover:scale-105" style={{ background: `linear-gradient(${ang}deg, ${a}, ${b})` }} />
              ))}
            </div>
          </div>
        </>
      )}
      {bg.type === 'image' && (
        <>
          <ColorField label="Color de base" value={bg.color} onChange={(v) => set({ color: v }, 'bg-color')} swatches={false} />
          <FileDrop
            label="Subir imagen de fondo"
            preview={bg.image}
            onClear={() => set({ image: undefined })}
            onFile={async (f) => {
              try {
                set({ image: await readImageFile(f, 2600, true) });
              } catch (e) {
                toast((e as Error).message, 'error');
              }
            }}
          />
          <Slider label="Opacidad de la imagen" value={bg.imageOpacity} min={0.05} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ imageOpacity: v }, 'bg-io')} />
        </>
      )}
      <div>
        <span className="mb-1.5 block text-xs font-semibold text-slate-600">Textura</span>
        <div className="grid grid-cols-3 gap-1.5">
          {PATTERNS.map((p) => (
            <button key={p.id} onClick={() => set({ pattern: p.id })} className={cx('rounded-lg border px-2 py-1.5 text-[11px] font-semibold', bg.pattern === p.id ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50')}>
              {p.label}
            </button>
          ))}
        </div>
        {bg.pattern !== 'none' && (
          <div className="mt-3 space-y-3">
            <ColorField label="Color de la textura" value={bg.patternColor} onChange={(v) => set({ patternColor: v }, 'bg-pc')} swatches={false} />
            <Slider label="Intensidad" value={bg.patternOpacity} min={0.02} max={0.6} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ patternOpacity: v }, 'bg-po')} />
          </div>
        )}
      </div>
    </div>
  );
}

function LayersTab({ api }: { api: EditorApi }) {
  const { design: d, selected, setSelected, updateEl, reorder } = api;
  const list = [...d.elements].reverse();
  return (
    <div>
      <p className="mb-2 text-[11px] text-slate-400">La capa superior aparece primero. Mayús + clic para seleccionar varias.</p>
      <ul className="space-y-1">
        {list.map((el) => {
          const active = selected.includes(el.id);
          const label = el.type === 'text' ? (el.bind === 'businessName' ? d.businessName || 'Nombre del negocio' : el.text) : el.name || ELEMENT_LABELS[el.type];
          return (
            <li
              key={el.id}
              onClick={(e) => setSelected(e.shiftKey ? (active ? selected.filter((s) => s !== el.id) : [...selected, el.id]) : [el.id])}
              className={cx('group flex cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5', active ? 'border-brand-300 bg-brand-50' : 'border-transparent hover:bg-slate-50', el.hidden && 'opacity-50')}
            >
              <span className="w-12 shrink-0 rounded bg-slate-100 px-1 py-0.5 text-center text-[9px] font-bold uppercase text-slate-500">{ELEMENT_LABELS[el.type].slice(0, 6)}</span>
              <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700">{label}</span>
              <button title="Subir" onClick={(e) => { e.stopPropagation(); reorder(el.id, 'up'); }} className="hidden h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-white hover:text-slate-700 group-hover:flex">
                <ChevronUp className="h-3.5 w-3.5" />
              </button>
              <button title="Bajar" onClick={(e) => { e.stopPropagation(); reorder(el.id, 'down'); }} className="hidden h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-white hover:text-slate-700 group-hover:flex">
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
              <button title={el.hidden ? 'Mostrar' : 'Ocultar'} onClick={(e) => { e.stopPropagation(); updateEl(el.id, { hidden: !el.hidden }); }} className="flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-white hover:text-slate-700">
                {el.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
              <button title={el.locked ? 'Desbloquear' : 'Bloquear'} onClick={(e) => { e.stopPropagation(); updateEl(el.id, { locked: !el.locked }); }} className={cx('flex h-6 w-6 items-center justify-center rounded hover:bg-white', el.locked ? 'text-amber-500' : 'text-slate-400 hover:text-slate-700')}>
                {el.locked ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function DesignTab({ api }: { api: EditorApi }) {
  const { design: d, updateDesign, commit, profile, toast } = api;
  const store = useStore();
  const analysis = useMemo(() => analyzeReviewLink(d.link), [d.link]);
  const [fmt, setFmt] = useState(d.formatId);
  const [cw, setCw] = useState(d.width);
  const [ch, setCh] = useState(d.height);
  const [tpl, setTpl] = useState(d.templateId);
  const [useBrand, setUseBrand] = useState(false);
  const target = fmt === 'custom' ? { w: cw, h: ch } : { w: getFormat(fmt)?.width ?? d.width, h: getFormat(fmt)?.height ?? d.height };

  return (
    <div className="space-y-5">
      <Field label="Nombre del diseño">
        <TextInput value={d.name} onChange={(e) => updateDesign({ name: e.target.value }, 'name')} />
      </Field>
      <Field label="Nombre comercial (en el cartel)">
        <TextInput value={d.businessName} onChange={(e) => updateDesign({ businessName: e.target.value }, 'bname')} />
      </Field>
      <div>
        <Field label="Enlace de seguimiento (QR y NFC)">
          {store.links.length ? (
            <Select
              value={store.links.find((l) => slugOfTracked(d.link) === l.slug)?.id ?? ''}
              onChange={(id) => {
                const l = store.links.find((x) => x.id === id);
                if (l) updateDesign({ link: trackedUrl(l.slug, 'qr') }, 'link');
              }}
              options={[
                ...(store.links.some((l) => slugOfTracked(d.link) === l.slug) ? [] : [{ value: '', label: 'Elige un enlace…' }]),
                ...store.links.map((l, i) => ({ value: l.id, label: `Enlace ${i + 1} · ${l.slug}` })),
              ]}
            />
          ) : (
            <TextInput value={d.link} readOnly className="bg-slate-50 font-mono text-xs" placeholder="Configura primero el enlace de reseñas de la empresa" />
          )}
        </Field>
        <LinkChecks analysis={analysis} compact />
        {profile.link && profile.link !== d.link && (
          <button className="mt-1 text-[11px] font-semibold text-brand-700 hover:underline" onClick={() => updateDesign({ link: profile.link })}>
            Usar el enlace por defecto de la empresa
          </button>
        )}
      </div>
      <Field label="Logotipo del diseño">
        <FileDrop
          small
          label="Subir logotipo"
          preview={d.logo}
          onClear={() => updateDesign({ logo: undefined })}
          onFile={async (f) => {
            try {
              updateDesign({ logo: await readImageFile(f, 900) });
            } catch (e) {
              toast((e as Error).message, 'error');
            }
          }}
        />
      </Field>

      <div className="rounded-xl border border-slate-200 p-3">
        <div className="mb-2 text-xs font-bold text-slate-700">Formato y tamaño</div>
        <Select value={fmt} onChange={setFmt} options={[...FORMATS.map((f) => ({ value: f.id, label: `${f.name} · ${f.width}×${f.height} mm` })), { value: 'custom', label: 'Personalizado' }]} />
        {fmt === 'custom' && (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <NumberField label="Ancho" value={cw} onChange={(v) => setCw(clamp(v, 30, 600))} />
            <NumberField label="Alto" value={ch} onChange={(v) => setCh(clamp(v, 30, 600))} />
          </div>
        )}
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Button size="sm" disabled={target.w === d.width && target.h === d.height} onClick={() => { commit(scaleDesign(d, fmt, target.w, target.h)); toast('Diseño escalado. Puedes deshacer con Ctrl+Z.', 'info'); }}>
            Escalar actual
          </Button>
          <Button size="sm" variant="dark" onClick={() => { commit(regenerateDesign(d, fmt, target.w, target.h, false, profile)); toast('Diseño reorganizado con su plantilla.', 'info'); }}>
            Reorganizar
          </Button>
        </div>
        <p className="mt-2 text-[11px] text-slate-400">«Escalar» conserva tus cambios; «Reorganizar» vuelve a maquetar con la plantilla para el nuevo tamaño.</p>
      </div>

      <div className="rounded-xl border border-slate-200 p-3">
        <div className="mb-2 text-xs font-bold text-slate-700">Estilo de plantilla</div>
        <Select value={tpl} onChange={setTpl} options={TEMPLATES.map((t) => ({ value: t.id, label: t.name }))} />
        <div className="mt-2">
          <Toggle checked={useBrand} onChange={setUseBrand} label="Con mis colores corporativos" />
        </div>
        <Button
          size="sm"
          variant="primary"
          className="mt-2 w-full"
          onClick={() => {
            commit(regenerateDesign({ ...d, templateId: tpl }, d.formatId, d.width, d.height, useBrand, profile));
            toast('Estilo aplicado. Puedes deshacer con Ctrl+Z.', 'info');
          }}
        >
          Aplicar estilo
        </Button>
      </div>

      <div className="rounded-xl border border-slate-200 p-3">
        <div className="mb-2 text-xs font-bold text-slate-700">Tipografía global</div>
        <Select
          value=""
          onChange={(fam) => {
            if (!fam) return;
            commit({ ...d, elements: d.elements.map((e) => (e.type === 'text' ? { ...e, fontFamily: fam } : e.type === 'google' ? { ...e, fontFamily: fam } : e)) });
          }}
          options={[{ value: '', label: 'Aplicar a todos los textos…' }, ...FONTS.map((f) => ({ value: f.family, label: f.family }))]}
        />
      </div>
    </div>
  );
}

export default function LeftPanel({ api, tab }: { api: EditorApi; tab: LeftTab }) {
  return (
    <div className="p-4">
      {tab === 'add' && <AddTab api={api} />}
      {tab === 'background' && <BackgroundTab api={api} />}
      {tab === 'layers' && <LayersTab api={api} />}
      {tab === 'design' && <DesignTab api={api} />}
    </div>
  );
}
