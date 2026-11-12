// Vista previa 3D: estudio de producto con modelos Three.js reales.
// Funciona siempre: sin empresa elegida muestra un diseño de DEMOSTRACIÓN (nunca se guarda como dato real).
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CreditCard, Download, ExternalLink, FileCode2, FileImage, FileText, Frame, Loader2, Nfc, PanelBottom, Pause, PenTool, Play, RectangleVertical, RotateCcw, Save, TreePine, ZoomIn, ZoomOut,
} from 'lucide-react';
import type { Company, Design, ProductConfig, ProductModel } from '../types';
import CustomerSim from '../components/CustomerSim';
import { Alert, Badge, Button, Card, ColorField, Field, FileDrop, NumberField, PageHeader, Segmented, Select, Slider, TextInput, Toggle, cx } from '../components/ui';
import { withoutBackground, makeBackArt } from '../components/three/textures';
import type { ViewMode } from '../components/three/Studio3D';
import { checkDesign } from '../lib/checks';
import { getBusinessType } from '../lib/catalog';
import { canvasToBlob, exportPDF, exportSVGString, renderDesignCanvas } from '../lib/exporter';
import { planNdefUrl, toHex } from '../lib/nfc';
import {
  PRODUCTS, DEMO_PROFILE, addDemoMarks, clamp, createDemoDesign, defaultProduct, estimateWeight, getProduct, isDemoDesign, materialOf, stripDemoMarks,
} from '../lib/product';
import { errMsg, withSource } from '../lib/supabase';
import { TEMPLATES, createDesign, regenerateDesign, scaleDesign } from '../lib/templates';
import { downloadBlob, readImageFile, slugify, uid } from '../lib/utils';
import { useStore } from '../store';
import { useAdminSource, useWorkspaceSource, type CompanyContext, type DesignSource, type SavedDesign } from './studio/sources';

const Studio3D = React.lazy(() => import('../components/three/Studio3D'));

const ICONS: Record<ProductModel, React.ComponentType<{ className?: string }>> = {
  acrylic: RectangleVertical, stand: PanelBottom, card: CreditCard, wall: Frame, wood: TreePine,
};

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

class Boundary extends React.Component<{ children: React.ReactNode; fallback: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: unknown) {
    console.error('Vista 3D:', e);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function Panel({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <Card className="p-4">
      <div className="mb-3">
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
      </div>
      <div className="space-y-3">{children}</div>
    </Card>
  );
}

/** Conserva los colores del QR al regenerar el arte. */
function carryQr(prev: Design, next: Design): Design {
  const q = prev.elements.find((e) => e.type === 'qr');
  if (!q || q.type !== 'qr') return next;
  return { ...next, elements: next.elements.map((e) => (e.type === 'qr' ? { ...e, fg: q.fg, bg: q.bg, moduleStyle: q.moduleStyle } : e)) };
}

const textOf = (d: Design, name: string) => {
  const e = d.elements.find((x) => x.type === 'text' && x.name === name);
  return e && e.type === 'text' ? e.text : '';
};

export function PreviewStudio({ source, initialDesignId = null }: { source: DesignSource; initialDesignId?: string | null }) {
  const [cfg, setCfg] = useState<ProductConfig>(() => defaultProduct('acrylic'));
  const [design, setDesign] = useState<Design>(() => createDemoDesign(105, 148));
  const [dims, setDims] = useState({ w: 105, h: 148 });
  const [savedId, setSavedId] = useState<string | null>(null);
  const [brand, setBrand] = useState({ primary: DEMO_PROFILE.primary, secondary: DEMO_PROFILE.secondary });
  const [view, setView] = useState<ViewMode>('front');
  const [autoRotate, setAutoRotate] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [zoom, setZoom] = useState<{ n: number; factor: number } | null>(null);
  const captureRef = useRef<(() => string | null) | null>(null);
  const [front, setFront] = useState<HTMLCanvasElement | null>(null);
  const [back, setBack] = useState<HTMLCanvasElement | null>(null);
  const [rendering, setRendering] = useState(true);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error' | 'info' | 'warning'; text: string } | null>(null);
  const webgl = useMemo(webglAvailable, []);

  const ctx = source.context;
  const isDemo = !source.companyId;
  const profile = ctx?.profile ?? DEMO_PROFILE;
  const def = getProduct(cfg.model);
  const mat = materialOf(cfg);
  const wood = cfg.model === 'wood';

  const applyDesign = useCallback((d: Design, c?: ProductConfig) => {
    setDesign(d);
    setDims({ w: d.width, h: d.height });
    if (c) setCfg(c);
  }, []);

  const buildForCompany = useCallback((c: CompanyContext, model: ProductModel, w: number, h: number, template?: string): Design => {
    const d = createDesign({ templateId: template ?? getBusinessType(c.profile.type).suggestedTemplate, formatId: 'custom', width: w, height: h, profile: c.profile, useBrand: true });
    return { ...d, name: `${c.company.business_name} · ${getProduct(model).label} 3D` };
  }, []);

  const loadDemo = useCallback((model: ProductModel) => {
    const s = getProduct(model).size;
    applyDesign(createDemoDesign(s.w, s.h), defaultProduct(model));
    setSavedId(null);
    setBrand({ primary: DEMO_PROFILE.primary, secondary: DEMO_PROFILE.secondary });
    lastBrand.current = { primary: DEMO_PROFILE.primary, secondary: DEMO_PROFILE.secondary };
  }, [applyDesign]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadSaved = useCallback((s: SavedDesign, c: CompanyContext) => {
    applyDesign(s.design, s.design.product ?? defaultProduct('acrylic'));
    setSavedId(s.id);
    setBrand({ primary: c.profile.primary, secondary: c.profile.secondary });
    lastBrand.current = { primary: c.profile.primary, secondary: c.profile.secondary };
  }, [applyDesign]); // eslint-disable-line react-hooks/exhaustive-deps

  const newForCompany = useCallback((c: CompanyContext, model: ProductModel = cfg.model) => {
    const next = defaultProduct(model);
    const s = getProduct(model).size;
    applyDesign(buildForCompany(c, model, s.w, s.h), next);
    setSavedId(null);
    setBrand({ primary: c.profile.primary, secondary: c.profile.secondary });
    lastBrand.current = { primary: c.profile.primary, secondary: c.profile.secondary };
  }, [applyDesign, buildForCompany, cfg.model]); // eslint-disable-line react-hooks/exhaustive-deps

  // Al elegir/cambiar de empresa se carga su nombre, logotipo, enlace y QR; sin empresa vuelve la demostración.
  const applied = useRef<string | null>(null);
  const pending = useRef<string | null>(initialDesignId);
  const lastBrand = useRef(brand);
  useEffect(() => {
    if (!source.companyId) {
      if (applied.current !== null) {
        applied.current = null;
        loadDemo(cfg.model);
      }
      return;
    }
    if (!source.context || source.context.company.id !== source.companyId || applied.current === source.companyId) return;
    applied.current = source.companyId;
    const found = pending.current ? source.saved.find((s) => s.id === pending.current) : undefined;
    pending.current = null;
    if (found) loadSaved(found, source.context);
    else newForCompany(source.context);
  }, [source.companyId, source.context, source.saved]); // eslint-disable-line react-hooks/exhaustive-deps

  const decorate = useCallback((d: Design, prev: Design) => {
    const withQr = carryQr(prev, d);
    return isDemoDesign(prev) ? addDemoMarks(withQr) : withQr;
  }, []);

  const changeModel = (model: ProductModel) => {
    if (model === cfg.model) return;
    const next = defaultProduct(model);
    const s = getProduct(model).size;
    setCfg(next);
    const fresh = regenerateDesign(design, 'custom', s.w, s.h, true, { ...profile, primary: brand.primary, secondary: brand.secondary });
    applyDesign({ ...decorate(fresh, design), name: design.name }, next);
    setView('front');
    setResetKey((k) => k + 1);
  };

  const patch = (p: Partial<ProductConfig>) => setCfg((c) => ({ ...c, ...p }));

  // Tamaño: la geometría 3D responde al instante; el arte se reescala al soltar.
  useEffect(() => {
    if (Math.abs(dims.w - design.width) < 0.01 && Math.abs(dims.h - design.height) < 0.01) return;
    const t = setTimeout(() => setDesign((d) => scaleDesign(d, 'custom', dims.w, dims.h)), 350);
    return () => clearTimeout(t);
  }, [dims, design.width, design.height]);

  // Colores de marca
  useEffect(() => {
    if (brand.primary === lastBrand.current.primary && brand.secondary === lastBrand.current.secondary) return;
    const t = setTimeout(() => {
      lastBrand.current = brand;
      setDesign((d) => decorate(regenerateDesign(d, 'custom', d.width, d.height, true, { ...profile, primary: brand.primary, secondary: brand.secondary }), d));
    }, 450);
    return () => clearTimeout(t);
  }, [brand]); // eslint-disable-line react-hooks/exhaustive-deps

  // Texturas: arte plano (y cara trasera) → canvas
  useEffect(() => {
    let cancelled = false;
    setRendering(true);
    const t = setTimeout(async () => {
      try {
        const art = wood ? withoutBackground(design) : design;
        const dpi = Math.max(100, Math.min(300, Math.sqrt(1.8e6 / ((design.width / 25.4) * (design.height / 25.4)))));
        const { canvas } = await renderDesignCanvas(art, dpi, 0);
        if (cancelled) return;
        const backCanvas = await makeBackArt(design, canvas, cfg.backFace, canvas.width, canvas.height, wood);
        if (cancelled) return;
        setFront(canvas);
        setBack(backCanvas);
        setRenderError(null);
      } catch (e) {
        if (!cancelled) setRenderError(errMsg(e));
      } finally {
        if (!cancelled) setRendering(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [design, cfg.backFace, wood]);

  // ── Edición del arte ──
  const updateText = (name: string, text: string) => setDesign((d) => ({ ...d, elements: d.elements.map((e) => (e.type === 'text' && e.name === name ? { ...e, text } : e)) }));
  const qr = design.elements.find((e) => e.type === 'qr');
  const setQr = (p: { fg?: string; bg?: string }) => setDesign((d) => ({ ...d, elements: d.elements.map((e) => (e.type === 'qr' ? { ...e, ...p } : e)) }));
  const changeTemplate = (templateId: string) => setDesign((d) => decorate(regenerateDesign({ ...d, templateId }, 'custom', d.width, d.height, true, { ...profile, primary: brand.primary, secondary: brand.secondary }), d));

  const setDim = (k: 'w' | 'h', v: number) => setDims((s) => ({ ...s, [k]: clamp(v, def.limits[k]) }));
  const presetId = def.presets.find((p) => Math.abs(p.w - dims.w) < 0.05 && Math.abs(p.h - dims.h) < 0.05)?.id ?? 'custom';

  // ── Guardar y exportar ──
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg({ tone: 'error', text: errMsg(e) });
    }
    setBusy(null);
  };
  const base = slugify(design.name || 'cartel');

  const doSave = (asNew: boolean) =>
    run(asNew ? 'saveNew' : 'save', async () => {
      if (isDemo || !ctx) throw new Error('Elige una empresa para guardar. El diseño de demostración no se guarda como información real.');
      if (isDemoDesign(design)) throw new Error('Este diseño todavía es de demostración. Espera a que cargue la empresa y vuelve a intentarlo.');
      const id = asNew || !savedId ? uid('dsn') : savedId;
      const now = Date.now();
      const d: Design = { ...design, id, name: asNew ? `${design.name} (copia)` : design.name, product: cfg, createdAt: asNew ? now : design.createdAt, updatedAt: now };
      await source.save(d);
      setSavedId(id);
      setDesign((prev) => ({ ...prev, id, name: d.name, product: cfg }));
      setMsg({ tone: 'success', text: `Diseño guardado en «Carteles NFC + QR» de ${ctx.company.business_name}.${ctx.hasLink ? '' : ' Quedó como borrador porque la empresa aún no tiene enlace de reseñas.'}` });
    });

  const exportSvg = () => run('svg', async () => downloadBlob(new Blob([(await exportSVGString(design, 0)).svg], { type: 'image/svg+xml' }), `${base}.svg`));
  const exportPdf = () => run('pdf', async () => downloadBlob((await exportPDF(design, { dpi: 300, bleed: 3, cropMarks: true, sheet: 'single' })).blob, `${base}.pdf`));
  const exportArtPng = () => run('art', async () => downloadBlob(await canvasToBlob((await renderDesignCanvas(design, 300, 0)).canvas), `${base}-arte.png`));
  const export3d = () => run('3d', async () => {
    const url = captureRef.current?.();
    if (!url) throw new Error('El visor 3D todavía no está listo.');
    downloadBlob(await (await fetch(url)).blob(), `${base}-3d-${cfg.model}.png`);
  });

  // ── Datos derivados ──
  const issues = useMemo(() => checkDesign(design), [design]);
  const nfcUrl = design.link ? withSource(design.link, 'nfc') : '';
  const plan = useMemo(() => (nfcUrl ? planNdefUrl(nfcUrl) : null), [nfcUrl]);
  const weight = estimateWeight(cfg, dims.w, dims.h);
  const saveLabel = isDemo ? 'Demostración (sin guardar)' : savedId ? 'Guardado' : 'Sin guardar';

  return (
    <div>
      {source.companiesError && <div className="mb-3"><Alert tone="warning" title="No se pudieron cargar las empresas">{source.companiesError}. Puedes seguir usando la demostración.</Alert></div>}
      {msg && <div className="mb-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}

      <div className="grid gap-5 lg:grid-cols-[290px_minmax(0,1fr)] min-[1500px]:grid-cols-[290px_minmax(0,1fr)_340px]">
        {/* ───────────── Panel izquierdo ───────────── */}
        <div className="order-2 space-y-4 lg:order-1">
          <Panel title="1 · Producto" hint={def.desc}>
            <div className="grid grid-cols-2 gap-2" data-testid="product-gallery">
              {PRODUCTS.map((p) => {
                const Icon = ICONS[p.id];
                const on = p.id === cfg.model;
                return (
                  <button key={p.id} type="button" data-testid={`product-${p.id}`} aria-pressed={on} onClick={() => changeModel(p.id)}
                    className={cx('flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-center text-xs font-semibold transition', on ? 'border-brand-400 bg-brand-50 text-brand-700 ring-2 ring-brand-200' : 'border-slate-200 text-slate-600 hover:border-brand-200 hover:bg-slate-50', p.id === 'wood' && 'col-span-2')}>
                    <Icon className="h-6 w-6" />
                    {p.label}
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel title="2 · Empresa" hint={source.mode === 'admin' ? 'Opcional. Sin empresa trabajas con la demostración.' : undefined}>
            {source.mode === 'admin' ? (
              <Select value={source.companyId ?? ''} onChange={(v) => source.setCompanyId(v || null)} options={[{ value: '', label: 'Demostración (sin empresa)' }, ...source.companies.map((c) => ({ value: c.id, label: c.business_name }))]} />
            ) : (
              <div className="text-sm font-semibold text-slate-800">{ctx?.company.business_name}</div>
            )}
            {source.loading && <div className="flex items-center text-xs text-slate-500"><Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> Cargando datos de la empresa…</div>}
            {source.error && <Alert tone="error">{source.error}</Alert>}
            {ctx && (
              <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  {profile.logo ? <img src={profile.logo} alt="" className="h-8 w-8 rounded bg-white object-contain" /> : <div className="flex h-8 w-8 items-center justify-center rounded bg-slate-200 font-bold text-slate-500">{ctx.company.business_name[0]}</div>}
                  <div className="min-w-0"><div className="truncate font-semibold text-slate-800">{ctx.company.business_name}</div><div className="truncate">{getBusinessType(profile.type).label}</div></div>
                </div>
                <div className="mt-2">{ctx.hasLink ? <Badge tone="green">Enlace de reseñas cargado</Badge> : <Badge tone="amber">Sin enlace de reseñas</Badge>}</div>
                {!ctx.hasLink && <p className="mt-1.5">Configúralo en «Reseñas de Google» de la empresa; sin él el QR no redirige.</p>}
              </div>
            )}
            {ctx && (
              <Field label="Diseños guardados">
                <Select value={savedId ?? ''} onChange={(id) => (id ? loadSaved(source.saved.find((s) => s.id === id)!, ctx) : newForCompany(ctx))}
                  options={[{ value: '', label: '＋ Nuevo diseño' }, ...source.saved.map((s) => ({ value: s.id, label: `${s.name || 'Sin nombre'}${s.design.product ? ` · ${getProduct(s.design.product.model).label}` : ''}` }))]} />
              </Field>
            )}
          </Panel>

          <Panel title="3 · Material y acabado">
            <div>
              <div className="mb-1.5 text-xs font-semibold text-slate-600">{def.materialLabel}: <span className="font-normal text-slate-500">{mat.label}</span></div>
              <div className="flex flex-wrap gap-2" data-testid="materials">
                {def.materials.map((m) => (
                  <button key={m.id} type="button" title={m.label} aria-label={m.label} aria-pressed={m.id === cfg.material} onClick={() => patch({ material: m.id })}
                    className={cx('h-8 w-8 rounded-full border-2 transition', m.id === cfg.material ? 'border-brand-500 ring-2 ring-brand-200' : 'border-white shadow ring-1 ring-slate-300 hover:ring-brand-300')} style={{ background: m.color }} />
                ))}
              </div>
            </div>
            <Segmented value={cfg.finish} onChange={(v) => patch({ finish: v })} size="sm" options={[{ value: 'glossy', label: 'Brillante' }, { value: 'matte', label: 'Mate' }]} />
            <Slider label={cfg.model === 'wall' ? 'Profundidad del marco' : cfg.model === 'stand' ? 'Grosor de cada lámina' : 'Grosor'} value={cfg.thickness} min={def.limits.t[0]} max={def.limits.t[1]} step={cfg.model === 'card' ? 0.02 : 0.5} onChange={(v) => patch({ thickness: v })} unit=" mm" format={(v) => v.toFixed(cfg.model === 'card' ? 2 : 1)} />
            {cfg.model !== 'wall' && <Slider label="Radio de esquinas" value={cfg.radius} min={def.limits.radius[0]} max={def.limits.radius[1]} step={0.5} onChange={(v) => patch({ radius: v })} unit=" mm" />}
            {def.extraLabel && <Slider label={def.extraLabel} value={cfg.extra} min={def.limits.extra[0]} max={def.limits.extra[1]} step={def.id === 'wood' ? 0.1 : 0.5} onChange={(v) => patch({ extra: v })} unit={` ${def.extraUnit}`} />}
            {cfg.model === 'acrylic' && (
              <>
                <Toggle checked={cfg.standoffs} onChange={(v) => patch({ standoffs: v })} label="Separadores metálicos" description="Cuatro tornillos de pared en las esquinas." />
                {cfg.standoffs && <Segmented value={cfg.hardware} onChange={(v) => patch({ hardware: v })} size="sm" options={[{ value: 'silver', label: 'Plata' }, { value: 'gold', label: 'Oro' }, { value: 'black', label: 'Negro' }]} />}
              </>
            )}
            {wood && <Segmented value={cfg.printMode} onChange={(v) => patch({ printMode: v })} size="sm" options={[{ value: 'print', label: 'Impresión UV' }, { value: 'engrave', label: 'Grabado' }]} />}
            <Field label="Cara trasera">
              <Select value={cfg.backFace} onChange={(v) => patch({ backFace: v as ProductConfig['backFace'] })} options={[{ value: 'info', label: 'Agradecimiento + instrucciones NFC' }, { value: 'same', label: 'El mismo arte del frente' }, { value: 'blank', label: wood ? 'Madera lisa' : 'En blanco' }]} />
            </Field>
          </Panel>

          <Panel title="4 · Dimensiones">
            <Field label="Formato">
              <Select value={presetId} onChange={(id) => { const p = def.presets.find((x) => x.id === id); if (p) setDims({ w: p.w, h: p.h }); }} options={[...def.presets.map((p) => ({ value: p.id, label: p.label })), ...(presetId === 'custom' ? [{ value: 'custom', label: 'Personalizado' }] : [])]} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <NumberField label="Ancho" value={dims.w} onChange={(v) => setDim('w', v)} step={1} min={def.limits.w[0]} max={def.limits.w[1]} />
              <NumberField label="Alto" value={dims.h} onChange={(v) => setDim('h', v)} step={1} min={def.limits.h[0]} max={def.limits.h[1]} />
            </div>
            <Slider label="Ancho" value={dims.w} min={def.limits.w[0]} max={def.limits.w[1]} step={0.5} onChange={(v) => setDim('w', v)} unit=" mm" />
            <Slider label="Alto" value={dims.h} min={def.limits.h[0]} max={def.limits.h[1]} step={0.5} onChange={(v) => setDim('h', v)} unit=" mm" />
            <Button size="sm" className="w-full" onClick={() => setDims((s) => ({ w: clamp(s.h, def.limits.w), h: clamp(s.w, def.limits.h) }))} icon={<RotateCcw className="h-3.5 w-3.5" />}>Girar orientación</Button>
          </Panel>

          <Panel title="5 · Arte del cartel" hint="Para ajustes finos usa el editor 2D.">
            <Field label="Plantilla">
              <Select value={design.templateId} onChange={changeTemplate} options={TEMPLATES.map((t) => ({ value: t.id, label: t.name }))} />
            </Field>
            <Field label="Nombre del negocio">
              <TextInput value={design.businessName} maxLength={60} onChange={(e) => setDesign((d) => ({ ...d, businessName: e.target.value }))} />
            </Field>
            {textOf(design, 'Titular') !== '' && <Field label="Titular"><TextInput value={textOf(design, 'Titular')} maxLength={80} onChange={(e) => updateText('Titular', e.target.value)} /></Field>}
            {textOf(design, 'Mensaje') !== '' && <Field label="Mensaje"><TextInput value={textOf(design, 'Mensaje')} maxLength={80} onChange={(e) => updateText('Mensaje', e.target.value)} /></Field>}
            <div className="grid grid-cols-2 gap-3">
              <ColorField label="Color principal" value={brand.primary} onChange={(v) => setBrand((b) => ({ ...b, primary: v }))} swatches={false} />
              <ColorField label="Color secundario" value={brand.secondary} onChange={(v) => setBrand((b) => ({ ...b, secondary: v }))} swatches={false} />
            </div>
            {qr && qr.type === 'qr' && (
              <div className="grid grid-cols-2 gap-3">
                <ColorField label="QR · módulos" value={qr.fg} onChange={(v) => setQr({ fg: v })} swatches={false} />
                <ColorField label="QR · fondo" value={qr.bg} onChange={(v) => setQr({ bg: v })} swatches={false} />
              </div>
            )}
            <Field label="Logotipo">
              <FileDrop small label="Subir logotipo" preview={design.logo} onClear={() => setDesign((d) => ({ ...d, logo: undefined }))}
                onFile={async (f) => { try { const logo = await readImageFile(f, 900); setDesign((d) => ({ ...d, logo })); } catch (e) { setMsg({ tone: 'error', text: errMsg(e) }); } }} />
            </Field>
          </Panel>
        </div>

        {/* ───────────── Visor central ───────────── */}
        <div className="order-1 min-w-0 space-y-3 lg:order-2">
          <div className="flex flex-wrap items-center gap-2">
            <Segmented value={view} onChange={setView} size="sm" options={[{ value: 'front', label: 'Cara frontal' }, { value: 'back', label: 'Cara trasera' }, { value: 'both', label: 'Ambas caras' }]} />
            <Segmented value={cfg.scene} onChange={(v) => patch({ scene: v })} size="sm" options={[{ value: 'studio', label: 'Estudio' }, { value: 'counter', label: 'Mostrador' }, { value: 'wall', label: 'Pared' }]} />
            <div className="ml-auto flex items-center gap-1.5">
              <Button size="sm" data-testid="zoom-in" onClick={() => setZoom((z) => ({ n: (z?.n ?? 0) + 1, factor: 0.8 }))} icon={<ZoomIn className="h-3.5 w-3.5" />} aria-label="Acercar" title="Acercar" />
              <Button size="sm" data-testid="zoom-out" onClick={() => setZoom((z) => ({ n: (z?.n ?? 0) + 1, factor: 1.25 }))} icon={<ZoomOut className="h-3.5 w-3.5" />} aria-label="Alejar" title="Alejar" />
              <Button size="sm" onClick={() => setAutoRotate(!autoRotate)} icon={autoRotate ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}>{autoRotate ? 'Detener giro' : 'Giro 360°'}</Button>
              <Button size="sm" onClick={() => { setView('front'); setResetKey((k) => k + 1); }} icon={<RotateCcw className="h-3.5 w-3.5" />}>Reiniciar</Button>
            </div>
          </div>

          <div className="relative h-[480px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-soft lg:h-[calc(100vh-17rem)] lg:min-h-[520px]" data-testid="studio-viewer">
            {webgl ? (
              <Boundary fallback={<NoWebGL />}>
                <Suspense fallback={<div className="flex h-full items-center justify-center text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando visor 3D…</div>}>
                  <Studio3D w={dims.w} h={dims.h} cfg={cfg} frontCanvas={front} backCanvas={back} view={view} autoRotate={autoRotate} resetKey={resetKey} zoom={zoom} captureRef={captureRef} />
                </Suspense>
              </Boundary>
            ) : (
              <NoWebGL />
            )}
            {isDemo && <div data-testid="demo-badge" className="pointer-events-none absolute left-3 top-3 rounded-full bg-rose-600 px-3 py-1 text-xs font-extrabold tracking-wide text-white shadow">MODO DEMOSTRACIÓN · QR ILUSTRATIVO</div>}
            {rendering && <div className="pointer-events-none absolute right-3 top-3 flex items-center rounded-full bg-white/90 px-3 py-1 text-xs text-slate-600 shadow"><Loader2 className="mr-1.5 h-3 w-3 animate-spin" /> Actualizando arte…</div>}
            <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white/85 px-3 py-1 text-[11px] text-slate-500 shadow">Arrastra para girar 360° · rueda o pellizco para zoom · clic derecho para desplazar</div>
          </div>
          {renderError && <Alert tone="warning" title="No se pudo actualizar el arte">{renderError}</Alert>}
          {isDemo && <Alert tone="info" title="Estás viendo una demostración">El negocio y el código QR son ilustrativos (el QR apunta a un dominio de ejemplo). Elige una empresa para cargar su nombre, logotipo, enlace y QR reales; la demostración nunca se guarda como información real.</Alert>}
        </div>

        {/* ───────────── Panel derecho ───────────── */}
        <div className="order-3 space-y-4 lg:col-span-2 min-[1500px]:col-span-1">
          <Card className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Guardar</h3>
              <Badge tone={isDemo ? 'amber' : savedId ? 'green' : 'slate'}>{saveLabel}</Badge>
            </div>
            <Button variant="primary" className="w-full" data-testid="save-design" onClick={() => doSave(false)} disabled={!!busy} icon={busy === 'save' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}>Guardar diseño</Button>
            {!isDemo && savedId && <Button className="w-full" size="sm" onClick={() => doSave(true)} disabled={!!busy}>Guardar como copia nueva</Button>}
            {!isDemo && savedId && <Button className="w-full" size="sm" onClick={() => source.openEditor(savedId)} icon={<PenTool className="h-3.5 w-3.5" />}>Abrir en el editor 2D</Button>}
            {isDemo && <p className="text-xs text-slate-500">Elige una empresa en el panel izquierdo para poder guardar el diseño en su cuenta.</p>}
          </Card>

          <Panel title="Propiedades">
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
              {([
                ['Producto', def.label], [def.materialLabel, mat.label], ['Acabado', cfg.finish === 'glossy' ? 'Brillante' : 'Mate'], ['Peso estimado', `≈ ${weight} g`],
                ['Cara trasera', cfg.backFace === 'info' ? 'Información NFC' : cfg.backFace === 'same' ? 'Igual al frente' : 'En blanco'], ['Empresa', ctx?.company.business_name ?? 'Demostración'],
              ] as [string, string][]).map(([k, v]) => (
                <div key={k}><dt className="text-slate-500">{k}</dt><dd className="truncate font-semibold text-slate-800" title={v}>{v}</dd></div>
              ))}
            </dl>
          </Panel>

          <Panel title="Medidas">
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs" data-testid="measures">
              <div><dt className="text-slate-500">Arte (ancho × alto)</dt><dd className="font-semibold text-slate-800">{dims.w.toFixed(1)} × {dims.h.toFixed(1)} mm</dd></div>
              <div><dt className="text-slate-500">Grosor</dt><dd className="font-semibold text-slate-800">{cfg.thickness.toFixed(cfg.model === 'card' ? 2 : 1)} mm</dd></div>
              <div><dt className="text-slate-500">Superficie impresa</dt><dd className="font-semibold text-slate-800">{((dims.w * dims.h) / 100).toFixed(1)} cm²</dd></div>
              <div><dt className="text-slate-500">Código QR</dt><dd className="font-semibold text-slate-800">{qr ? `${qr.w.toFixed(0)} × ${qr.h.toFixed(0)} mm` : 'sin QR'}</dd></div>
            </dl>
            <ul className="space-y-1 text-xs">
              {issues.slice(0, 5).map((i, n) => (
                <li key={n} className={cx('flex gap-1.5', i.level === 'error' ? 'text-rose-600' : i.level === 'warning' ? 'text-amber-700' : 'text-emerald-700')}>
                  <span>{i.level === 'ok' ? '✔' : i.level === 'error' ? '✘' : '▲'}</span>
                  <span>{i.text}</span>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="Información NFC">
            <div className="space-y-1.5 text-xs text-slate-600">
              <div className="flex items-start gap-2"><Nfc className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /><div><b className="text-slate-800">{def.nfc.tag}</b><br />{def.nfc.where}.</div></div>
              <p>{def.nfc.tip}</p>
            </div>
            {nfcUrl ? (
              <div className="rounded-xl bg-slate-50 p-2.5 text-xs">
                <div className="font-semibold text-slate-700">URL que se graba en la etiqueta</div>
                <code className="mt-1 block break-all font-mono text-[11px] text-slate-600">{nfcUrl}</code>
                {plan && (
                  <>
                    <div className="mt-2 text-slate-500">Mensaje NDEF: <b className="text-slate-700">{plan.tlvBytes} bytes</b> · cabe en: {plan.tags.filter((t) => t.fits).map((t) => t.name).join(', ') || 'ninguna'}</div>
                    <details className="mt-1 text-slate-500"><summary className="cursor-pointer font-semibold">Ver bytes (hex)</summary><code className="mt-1 block break-all font-mono text-[10px]">{toHex(plan.bytes)}</code></details>
                  </>
                )}
                {isDemo ? <p className="mt-2 font-semibold text-rose-600">URL de demostración: no la grabes en etiquetas reales.</p> : <Button size="sm" className="mt-2" onClick={() => window.open(nfcUrl, '_blank', 'noopener')} icon={<ExternalLink className="h-3.5 w-3.5" />}>Probar enlace</Button>}
              </div>
            ) : <Alert tone="warning">El diseño no tiene enlace de reseñas: el QR y el NFC no tendrán destino.</Alert>}
          </Panel>

          <Panel title="Exportar" hint="Arte plano para imprimir e imagen del modelo 3D.">
            <div className="grid grid-cols-2 gap-2">
              <Button size="sm" data-testid="export-svg" disabled={!!busy} onClick={exportSvg} icon={busy === 'svg' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileCode2 className="h-3.5 w-3.5" />}>Arte SVG</Button>
              <Button size="sm" data-testid="export-pdf" disabled={!!busy} onClick={exportPdf} icon={busy === 'pdf' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}>Arte PDF</Button>
              <Button size="sm" disabled={!!busy} onClick={exportArtPng} icon={busy === 'art' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileImage className="h-3.5 w-3.5" />}>Arte PNG</Button>
              <Button size="sm" variant="primary" data-testid="export-3d" disabled={!!busy || !webgl} onClick={export3d} icon={busy === '3d' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}>PNG del modelo 3D</Button>
            </div>
            <p className="text-[11px] text-slate-400">El PDF incluye sangrado de 3 mm y marcas de corte.</p>
          </Panel>

          <details className="rounded-2xl border border-slate-200 bg-white p-1 shadow-soft">
            <summary className="cursor-pointer select-none px-3 py-2 text-sm font-bold text-slate-900">Experiencia del cliente</summary>
            <CustomerSim design={design} />
          </details>
        </div>
      </div>
    </div>
  );
}

function NoWebGL() {
  return (
    <div className="flex h-full items-center justify-center p-8 text-center">
      <Alert tone="warning" title="No se pudo iniciar el visor 3D">Tu navegador o dispositivo no permite WebGL. Activa la aceleración por hardware o prueba con otro navegador; el resto de herramientas (arte, exportación y guardado) siguen funcionando.</Alert>
    </div>
  );
}

/** Vista previa 3D dentro del taller de una empresa. */
export default function Preview3D() {
  const source = useWorkspaceSource();
  const { currentId } = useStore();
  return (
    <div>
      <PageHeader title="Vista previa 3D" subtitle="Diseña y comprueba el producto físico en 3D. Los cambios guardados aparecen en «Carteles NFC + QR» y en el editor 2D." />
      <PreviewStudio source={source} initialDesignId={currentId} />
    </div>
  );
}

/** Vista previa 3D del panel del administrador (cualquier empresa o demostración). */
export function AdminPreview({ onOpenEditor, initialCompanyId = null, initialDesignId = null }: { onOpenEditor: (c: Company, designId: string) => void; initialCompanyId?: string | null; initialDesignId?: string | null }) {
  const source = useAdminSource(onOpenEditor, initialCompanyId);
  return (
    <div>
      <PageHeader title="Vista previa 3D" subtitle="Elige un producto y personalízalo. Sin empresa verás una demostración; con una empresa se cargan su nombre, logotipo, enlace y QR." />
      <PreviewStudio source={source} initialDesignId={initialDesignId} />
    </div>
  );
}
