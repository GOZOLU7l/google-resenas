// Catálogo de productos físicos de la Vista previa 3D y utilidades del diseño de demostración.
import type { BusinessProfile, Design, DesignElement, ProductConfig, ProductModel } from '../types';
import { createDesign } from './templates';
import { mkShape, mkText } from './elements';

/** Destino del QR de demostración: dominio reservado (RFC 2606), no apunta a ningún negocio real. */
export const DEMO_LINK = 'https://resenatap.example/demo';
export const DEMO_MARK = 'Marca demo';

export interface MaterialDef {
  id: string;
  label: string;
  color: string;
}

export interface ProductDef {
  id: ProductModel;
  label: string;
  desc: string;
  size: { w: number; h: number; t: number };
  limits: { w: [number, number]; h: [number, number]; t: [number, number]; radius: [number, number]; extra: [number, number] };
  extraLabel: string;
  extraUnit: string;
  materialLabel: string;
  materials: MaterialDef[];
  /** Densidad media del conjunto (kg/m³), para el peso estimado. */
  density: number;
  presets: { id: string; label: string; w: number; h: number }[];
  nfc: { tag: string; where: string; tip: string };
  defaults: Partial<ProductConfig>;
}

const TINTS: MaterialDef[] = [
  { id: 'clear', label: 'Transparente', color: '#ffffff' },
  { id: 'smoke', label: 'Humo', color: '#6b7280' },
  { id: 'blue', label: 'Azul hielo', color: '#7dd3fc' },
  { id: 'amber', label: 'Ámbar', color: '#fbbf24' },
  { id: 'opal', label: 'Opal blanco', color: '#f1f5f9' },
];

const PRESETS = {
  a6: { id: 'a6', label: 'A6 · 105×148', w: 105, h: 148 },
  a5: { id: 'a5', label: 'A5 · 148×210', w: 148, h: 210 },
  a4: { id: 'a4', label: 'A4 · 210×297', w: 210, h: 297 },
  plate: { id: 'plate', label: 'Placa · 100×150', w: 100, h: 150 },
  square: { id: 'plate-sq', label: 'Cuadrada · 100×100', w: 100, h: 100 },
  card: { id: 'card', label: 'CR80 · 85,6×54', w: 85.6, h: 54 },
  cardV: { id: 'card-v', label: 'CR80 vertical · 54×85,6', w: 54, h: 85.6 },
};

export const PRODUCTS: ProductDef[] = [
  {
    id: 'acrylic', label: 'Placa acrílica', desc: 'Acrílico de 5 mm con separadores metálicos. Elegante y duradera.',
    size: { w: 105, h: 148, t: 5 }, limits: { w: [60, 300], h: [60, 420], t: [3, 10], radius: [0, 20], extra: [4, 14] },
    extraLabel: 'Margen de acrílico alrededor del arte', extraUnit: 'mm', materialLabel: 'Tinte del acrílico', materials: TINTS, density: 1190,
    presets: [PRESETS.a6, PRESETS.plate, PRESETS.square, PRESETS.a5, PRESETS.a4],
    nfc: { tag: 'Etiqueta adhesiva NTAG213 de Ø25 mm', where: 'Pegada en la cara posterior, detrás del código QR', tip: 'El acrílico no bloquea la señal NFC. Evita colocar los separadores metálicos sobre la etiqueta.' },
    defaults: { thickness: 5, radius: 4, material: 'clear', finish: 'glossy', standoffs: true, hardware: 'silver', extra: 8 },
  },
  {
    id: 'stand', label: 'Soporte de mostrador', desc: 'Atril en «L» inclinado para cajas y recepciones. Cambias la hoja cuando quieras.',
    size: { w: 100, h: 150, t: 3 }, limits: { w: [60, 210], h: [80, 300], t: [2, 6], radius: [0, 12], extra: [8, 25] },
    extraLabel: 'Inclinación', extraUnit: '°', materialLabel: 'Tinte del acrílico', materials: TINTS, density: 1190,
    presets: [PRESETS.plate, PRESETS.a6, PRESETS.square, PRESETS.a5],
    nfc: { tag: 'Etiqueta NTAG213 de Ø25 mm', where: 'Bajo la hoja impresa o en la base del atril', tip: 'Queda protegida y a la altura del teléfono del cliente sobre el mostrador.' },
    defaults: { thickness: 3, radius: 3, material: 'clear', finish: 'glossy', standoffs: false, hardware: 'silver', extra: 12 },
  },
  {
    id: 'card', label: 'Tarjeta PVC', desc: 'Tarjeta CR80 de PVC (0,76 mm) con chip NFC integrado. Se reparte o se deja en el mostrador.',
    size: { w: 85.6, h: 54, t: 0.76 }, limits: { w: [50, 100], h: [30, 100], t: [0.4, 1.2], radius: [0, 6], extra: [0, 1] },
    extraLabel: '', extraUnit: '', materialLabel: 'Color del canto', materials: [
      { id: 'white', label: 'Blanco', color: '#f8fafc' }, { id: 'black', label: 'Negro', color: '#111827' },
      { id: 'silver', label: 'Plata', color: '#c0c6cf' }, { id: 'gold', label: 'Dorado', color: '#d4a64a' },
    ], density: 1400,
    presets: [PRESETS.card, PRESETS.cardV],
    nfc: { tag: 'Chip NTAG213/215 incrustado (ISO 14443A)', where: 'Integrado en el núcleo de la tarjeta, centrado', tip: 'Pídelo al impresor como «PVC con chip NFC». Se programa igual que una etiqueta.' },
    defaults: { thickness: 0.76, radius: 3.18, material: 'white', finish: 'glossy', standoffs: false, hardware: 'silver', extra: 0 },
  },
  {
    id: 'wall', label: 'Cartel de pared', desc: 'Impresión enmarcada con vidrio, lista para colgar.',
    size: { w: 210, h: 297, t: 25 }, limits: { w: [100, 600], h: [100, 800], t: [12, 50], radius: [0, 4], extra: [6, 30] },
    extraLabel: 'Ancho del marco', extraUnit: 'mm', materialLabel: 'Marco', materials: [
      { id: 'black', label: 'Negro', color: '#16181d' }, { id: 'white', label: 'Blanco', color: '#f4f4f1' },
      { id: 'oak', label: 'Roble', color: '#c8a26b' }, { id: 'aluminum', label: 'Aluminio', color: '#b8bec7' },
    ], density: 900,
    presets: [PRESETS.a4, PRESETS.a5, PRESETS.a6],
    nfc: { tag: 'Etiqueta NTAG213 de Ø25 mm (anti-metal si el marco es de aluminio)', where: 'Detrás del vidrio, bajo el QR', tip: 'Si usas marco de aluminio, elige una etiqueta «on-metal» y no la pegues sobre el marco.' },
    defaults: { thickness: 25, radius: 0, material: 'black', finish: 'glossy', standoffs: false, hardware: 'silver', extra: 14 },
  },
  {
    id: 'wood', label: 'Placa de madera', desc: 'Madera natural de 15 mm con impresión UV o grabado.',
    size: { w: 100, h: 150, t: 15 }, limits: { w: [60, 300], h: [60, 420], t: [8, 30], radius: [0, 15], extra: [0.5, 4] },
    extraLabel: 'Bisel del canto', extraUnit: 'mm', materialLabel: 'Tipo de madera', materials: [
      { id: 'oak', label: 'Roble', color: '#c8a26b' }, { id: 'walnut', label: 'Nogal', color: '#6b4a33' }, { id: 'pine', label: 'Pino', color: '#deb887' },
      { id: 'bamboo', label: 'Bambú', color: '#d8c27a' }, { id: 'cherry', label: 'Cerezo', color: '#a05a3a' },
    ], density: 700,
    presets: [PRESETS.plate, PRESETS.square, PRESETS.a6, PRESETS.a5],
    nfc: { tag: 'Etiqueta NTAG213 de Ø25 mm', where: 'En un rebaje trasero de 1 mm, bajo el barniz o una pegatina', tip: 'La madera no interfiere con el NFC. Si grabas, deja libre la zona del chip.' },
    defaults: { thickness: 15, radius: 4, material: 'oak', finish: 'matte', standoffs: false, hardware: 'silver', extra: 1.5 },
  },
];

export const getProduct = (id: ProductModel) => PRODUCTS.find((p) => p.id === id) ?? PRODUCTS[0];

export function defaultProduct(model: ProductModel): ProductConfig {
  const def = getProduct(model);
  return {
    model, thickness: def.size.t, radius: 4, material: def.materials[0].id, finish: 'glossy', standoffs: false, hardware: 'silver', extra: 7,
    backFace: 'info', printMode: 'print', scene: model === 'wall' ? 'wall' : model === 'stand' ? 'counter' : 'studio',
    ...def.defaults,
  };
}

export const materialOf = (p: ProductConfig) => {
  const def = getProduct(p.model);
  return def.materials.find((m) => m.id === p.material) ?? def.materials[0];
};

export const clamp = (v: number, [min, max]: [number, number]) => Math.min(max, Math.max(min, v));

/** Peso aproximado en gramos (orientativo). */
export function estimateWeight(p: ProductConfig, w: number, h: number): number {
  const mm3 = (a: number, b: number, c: number) => a * b * c;
  const kg = (vol: number, density: number) => (vol * 1e-9 * density);
  let g: number;
  switch (p.model) {
    case 'acrylic': g = kg(mm3(w + 2 * p.extra, h + 2 * p.extra, p.thickness), 1190) * 1000 + (p.standoffs ? 4 * 6 : 0); break;
    case 'stand': g = kg(mm3(w, h * 0.9, p.thickness) * 2 + mm3(w + 10, 60, 4), 1190) * 1000 + kg(mm3(w, h, 0.1), 800) * 1000; break;
    case 'wall': g = kg(mm3(w, h, 3), 2500) * 1000 + kg(2 * (w + h) * p.extra * p.thickness, 700) * 1000 + kg(mm3(w, h, 2), 600) * 1000; break;
    default: g = kg(mm3(w, h, p.thickness), getProduct(p.model).density) * 1000;
  }
  return Math.round(g);
}

// ─────────────────────────── Diseño de demostración ───────────────────────────

export const DEMO_PROFILE: BusinessProfile = { name: 'Tu Negocio', type: 'cafe', link: DEMO_LINK, primary: '#4f46e5', secondary: '#0f172a' };

/** Añade las marcas visibles que identifican el QR y el cartel como DEMOSTRACIÓN (no son datos reales). */
export function addDemoMarks(d: Design): Design {
  const clean = stripDemoMarks(d);
  const s = Math.min(2, Math.max(0.5, Math.min(clean.width, clean.height) / 105));
  const marks: DesignElement[] = [];
  const qr = clean.elements.find((e) => e.type === 'qr');
  if (qr) {
    // Etiqueta roja sobre el borde inferior del QR (en la zona de silencio): no tapa módulos ni se solapa con el resto del cartel.
    const ph = Math.max(3.4, qr.w * 0.12);
    const px = qr.x + qr.w * 0.12;
    const pw = qr.w * 0.76;
    const py = qr.y + qr.h - ph * 0.62;
    marks.push(mkShape({ name: DEMO_MARK, x: px, y: py, w: pw, h: ph, fill: '#dc2626', radius: ph / 2 }));
    marks.push(mkText({ name: DEMO_MARK, text: 'QR ILUSTRATIVO', x: px, y: py + ph * 0.2, w: pw, fontSize: ph * 0.5, fontWeight: 800, color: '#ffffff', letterSpacing: ph * 0.02 }));
  }
  const bw = 24 * s, bh = 7 * s;
  marks.push(mkShape({ name: DEMO_MARK, x: clean.width - bw - 4 * s, y: 4 * s, w: bw, h: bh, fill: '#dc2626', radius: bh / 2 }));
  marks.push(mkText({ name: DEMO_MARK, text: 'DEMO', x: clean.width - bw - 4 * s, y: 4 * s + bh * 0.2, w: bw, fontSize: bh * 0.55, fontWeight: 800, color: '#ffffff', letterSpacing: bh * 0.05 }));
  return { ...clean, elements: [...clean.elements, ...marks] };
}

export const stripDemoMarks = (d: Design): Design => ({ ...d, elements: d.elements.filter((e) => e.name !== DEMO_MARK) });
export const isDemoDesign = (d: Design) => d.link === DEMO_LINK || d.elements.some((e) => e.name === DEMO_MARK);

/** Cartel de demostración: placa «estilo Google» con un QR ilustrativo claramente marcado. */
export function createDemoDesign(w: number, h: number): Design {
  const d = createDesign({ templateId: 'google', formatId: 'custom', width: w, height: h, profile: DEMO_PROFILE, useBrand: true });
  return { ...addDemoMarks(d), name: 'Diseño de demostración' };
}
