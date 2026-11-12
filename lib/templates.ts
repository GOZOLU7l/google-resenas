import type { Background, BusinessProfile, Design, DesignElement, NfcElement, QRModuleStyle, GoogleElement } from '../types';
import { CTA_TEXT, getBusinessType, getFormat, type BusinessTypeDef } from './catalog';
import { mkGoogle, mkIcon, mkLogo, mkNfc, mkQR, mkShape, mkStars, mkText, starsAspect } from './elements';
import { measureText, textHeight } from './text';
import { uid } from './utils';

type Key = 'icon' | 'logo' | 'name' | 'divider' | 'headline' | 'subline' | 'stars' | 'qr' | 'cta' | 'google';

interface Rect { x: number; y: number; w: number; h: number }

export interface TemplateCtx {
  W: number;
  H: number;
  businessName: string;
  type: BusinessTypeDef;
  headline: string;
  subline: string;
  brand?: { primary: string; secondary: string };
}

interface Style {
  bg: Background;
  text: string;
  muted: string;
  accent: string;
  nameFont: string; nameWeight: number; nameSize: number; nameUpper?: boolean; nameSpacing?: number;
  headFont: string; headWeight: number; headSize: number; headItalic?: boolean; headUpper?: boolean;
  bodyFont: string; bodyWeight?: number;
  stars: string;
  qr: { fg: string; bg: string; radius: number; style: QRModuleStyle; frame?: string; frameWidth?: number };
  nfc: { variant: NfcElement['variant']; color: string; bg?: string };
  google: { variant: GoogleElement['variant']; color: string; font: string; size?: number };
  order: Key[];
  icon?: string;
  iconColor?: string;
  logoFrame?: string;
  margin?: number;
  band?: { color: string; text: string; muted: string; keys: Key[]; accentLine?: string };
  footer?: { color: string; text: string };
  decor?: (L: LayoutInfo, st: Style) => { back: DesignElement[]; front: DesignElement[] };
}

export interface LayoutInfo {
  W: number;
  H: number;
  u: number;
  landscape: boolean;
  rects: Partial<Record<Key, Rect>>;
  leftCol?: Rect;
}

export interface TemplateDef {
  id: string;
  name: string;
  description: string;
  swatch: [string, string, string];
  style: (ctx: TemplateCtx) => Style;
}

const bgSolid = (color: string, extra: Partial<Background> = {}): Background => ({
  type: 'solid', color, color2: color, angle: 180, imageOpacity: 1, pattern: 'none', patternColor: '#000000', patternOpacity: 0.08, ...extra,
});
const bgGrad = (a: string, b: string, angle: number, extra: Partial<Background> = {}): Background => ({
  type: 'gradient', color: a, color2: b, angle, imageOpacity: 1, pattern: 'none', patternColor: '#ffffff', patternOpacity: 0.08, ...extra,
});

const frame = (W: number, H: number, inset: number, color: string, width: number, radius = 0) =>
  mkShape({ x: inset, y: inset, w: W - inset * 2, h: H - inset * 2, fill: 'none', stroke: color, strokeWidth: width, radius, name: 'Marco', locked: true });

// ─────────────────────────── Plantillas ───────────────────────────

export const TEMPLATES: TemplateDef[] = [
  {
    id: 'minimal',
    name: 'Minimalista blanco',
    description: 'Limpio, mucho aire y tipografía moderna.',
    swatch: ['#ffffff', '#111827', '#e5e7eb'],
    style: (c) => {
      const accent = c.brand?.primary ?? '#111827';
      return {
        bg: bgSolid('#ffffff'),
        text: '#111827', muted: '#6b7280', accent,
        nameFont: 'Outfit', nameWeight: 600, nameSize: 5.2, nameUpper: true, nameSpacing: 0.25,
        headFont: 'Outfit', headWeight: 700, headSize: 9,
        bodyFont: 'Inter', bodyWeight: 500,
        stars: '#f5b301',
        qr: { fg: '#111111', bg: '#ffffff', radius: 0, style: 'square', frame: '#e5e7eb', frameWidth: 0.35 },
        nfc: { variant: 'waves', color: accent },
        google: { variant: 'mono', color: '#6b7280', font: 'Inter' },
        order: ['logo', 'name', 'divider', 'headline', 'subline', 'stars', 'qr', 'cta', 'google'],
        decor: (L) => ({ back: [frame(L.W, L.H, L.u * 3.5, '#e5e7eb', 0.3)], front: [] }),
      };
    },
  },
  {
    id: 'premium',
    name: 'Negro y dorado premium',
    description: 'Lujo discreto con marco dorado doble.',
    swatch: ['#0d0d0d', '#d4af37', '#f5e6c4'],
    style: (c) => {
      const gold = c.brand?.primary ?? '#d4af37';
      return {
        bg: bgGrad('#0d0d0d', '#1d1810', 160),
        text: '#f5e6c4', muted: '#cbb98f', accent: gold,
        nameFont: 'Cormorant Garamond', nameWeight: 600, nameSize: 6.6, nameUpper: true, nameSpacing: 0.6,
        headFont: 'Playfair Display', headWeight: 600, headSize: 8.6, headItalic: true,
        bodyFont: 'Montserrat', bodyWeight: 500,
        stars: gold,
        qr: { fg: '#111111', bg: '#fbf6e9', radius: 1.5, style: 'rounded', frame: gold, frameWidth: 0.45 },
        nfc: { variant: 'badge', color: gold },
        google: { variant: 'mono', color: gold, font: 'Montserrat' },
        order: ['logo', 'name', 'divider', 'headline', 'subline', 'stars', 'qr', 'cta', 'google'],
        logoFrame: undefined,
        decor: (L, st) => ({
          back: [frame(L.W, L.H, L.u * 3.4, st.accent, 0.5), frame(L.W, L.H, L.u * 4.9, st.accent, 0.18)],
          front: [],
        }),
      };
    },
  },
  {
    id: 'google',
    name: 'Estilo Google Reviews',
    description: 'Colores y aire familiar de las reseñas de Google.',
    swatch: ['#ffffff', '#1a73e8', '#fbbc04'],
    style: (c) => {
      const accent = c.brand?.primary ?? '#1a73e8';
      return {
        bg: bgSolid('#ffffff'),
        text: '#202124', muted: '#5f6368', accent,
        nameFont: 'Poppins', nameWeight: 600, nameSize: 5.8,
        headFont: 'Poppins', headWeight: 700, headSize: 8.4,
        bodyFont: 'Inter', bodyWeight: 500,
        stars: '#fbbc04',
        qr: { fg: '#202124', bg: '#ffffff', radius: 2, style: 'rounded', frame: accent, frameWidth: 0.55 },
        nfc: { variant: 'phone', color: accent },
        google: { variant: 'color', color: '#5f6368', font: 'Poppins', size: 8 },
        order: ['logo', 'name', 'google', 'headline', 'subline', 'stars', 'qr', 'cta'],
        decor: (L) => {
          const colors = ['#4285F4', '#EA4335', '#FBBC05', '#34A853'];
          const h = L.u * 2.2;
          const back = colors.map((col, i) =>
            mkShape({ x: (L.W / 4) * i, y: 0, w: L.W / 4, h, fill: col, name: 'Franja', locked: true }),
          );
          const foot = colors.map((col, i) =>
            mkShape({ x: (L.W / 4) * i, y: L.H - h * 0.6, w: L.W / 4, h: h * 0.6, fill: col, name: 'Franja', locked: true }),
          );
          return { back: [...back, ...foot], front: [] };
        },
      };
    },
  },
  {
    id: 'tech',
    name: 'Moderno tecnológico',
    description: 'Oscuro, cuadrícula y acentos neón.',
    swatch: ['#0b1120', '#22d3ee', '#a78bfa'],
    style: (c) => {
      const accent = c.brand?.primary ?? '#22d3ee';
      const second = c.brand?.secondary ?? '#a78bfa';
      return {
        bg: bgGrad('#0b1120', '#1e1b4b', 155, { pattern: 'grid', patternColor: '#38bdf8', patternOpacity: 0.09 }),
        text: '#e2e8f0', muted: '#94a3b8', accent,
        nameFont: 'Space Grotesk', nameWeight: 600, nameSize: 5.2, nameUpper: true, nameSpacing: 0.45,
        headFont: 'Space Grotesk', headWeight: 700, headSize: 8.8,
        bodyFont: 'Space Grotesk', bodyWeight: 500,
        stars: accent,
        qr: { fg: '#0b1120', bg: '#ffffff', radius: 2.5, style: 'rounded', frame: accent, frameWidth: 0.6 },
        nfc: { variant: 'phone', color: accent },
        google: { variant: 'mono', color: '#cbd5e1', font: 'Space Grotesk' },
        order: ['logo', 'name', 'headline', 'subline', 'stars', 'qr', 'cta', 'google'],
        decor: (L) => ({
          back: [
            mkShape({ shape: 'ellipse', x: L.W * 0.62, y: -L.W * 0.18, w: L.W * 0.6, h: L.W * 0.6, fill: accent, opacity: 0.14, name: 'Brillo', locked: true }),
            mkShape({ shape: 'ellipse', x: -L.W * 0.25, y: L.H - L.W * 0.4, w: L.W * 0.6, h: L.W * 0.6, fill: second, opacity: 0.16, name: 'Brillo', locked: true }),
          ],
          front: [],
        }),
      };
    },
  },
  {
    id: 'hotel',
    name: 'Elegante para hoteles',
    description: 'Crema, serif clásica y doble filete.',
    swatch: ['#f7f3ec', '#1f3a34', '#a68a5b'],
    style: (c) => {
      const accent = c.brand?.primary ?? '#a68a5b';
      const ink = c.brand?.secondary ?? '#1f3a34';
      return {
        bg: bgSolid('#f7f3ec'),
        text: ink, muted: '#6b6b5e', accent,
        nameFont: 'Cormorant Garamond', nameWeight: 600, nameSize: 6.4, nameUpper: true, nameSpacing: 0.7,
        headFont: 'Cormorant Garamond', headWeight: 600, headSize: 10, headItalic: true,
        bodyFont: 'Lora', bodyWeight: 400,
        stars: accent,
        qr: { fg: ink, bg: '#fffdf8', radius: 1, style: 'square', frame: accent, frameWidth: 0.3 },
        nfc: { variant: 'waves', color: ink },
        google: { variant: 'mono', color: ink, font: 'Lora' },
        order: ['icon', 'logo', 'name', 'divider', 'headline', 'subline', 'stars', 'qr', 'cta', 'google'],
        icon: c.type.id === 'hotel' ? 'concierge-bell' : c.type.icon,
        iconColor: accent,
        decor: (L, st) => {
          const i1 = L.u * 3.5;
          const corners = [
            [i1, i1], [L.W - i1, i1], [i1, L.H - i1], [L.W - i1, L.H - i1],
          ].map(([x, y]) =>
            mkShape({ x: x - L.u * 1.3, y: y - L.u * 1.3, w: L.u * 2.6, h: L.u * 2.6, rotation: 45, fill: st.accent, name: 'Ornamento', locked: true }),
          );
          return { back: [frame(L.W, L.H, i1, st.accent, 0.35), frame(L.W, L.H, L.u * 5.2, st.accent, 0.15)], front: corners };
        },
      };
    },
  },
  {
    id: 'retail',
    name: 'Comercial para tiendas',
    description: 'Banda de color potente y mensaje directo.',
    swatch: ['#f97316', '#111827', '#ffffff'],
    style: (c) => {
      const accent = c.brand?.primary ?? '#f97316';
      const dark = c.brand?.secondary ?? '#111827';
      return {
        bg: bgSolid('#ffffff'),
        text: '#111827', muted: '#4b5563', accent,
        nameFont: 'Bebas Neue', nameWeight: 400, nameSize: 10, nameSpacing: 0.3,
        headFont: 'Oswald', headWeight: 600, headSize: 7.6, headUpper: true,
        bodyFont: 'Inter', bodyWeight: 500,
        stars: '#f59e0b',
        qr: { fg: '#111111', bg: '#ffffff', radius: 1.5, style: 'square', frame: dark, frameWidth: 0.6 },
        nfc: { variant: 'badge', color: dark },
        google: { variant: 'mono', color: '#ffffff', font: 'Inter' },
        order: ['logo', 'name', 'headline', 'subline', 'stars', 'qr', 'cta', 'google'],
        logoFrame: '#ffffff',
        band: { color: accent, text: '#ffffff', muted: '#fff7ed', keys: ['logo', 'name', 'headline'], accentLine: dark },
        footer: { color: dark, text: '#ffffff' },
      };
    },
  },
  {
    id: 'cafe',
    name: 'Colorido para cafeterías',
    description: 'Alegre, cercano y con formas de color.',
    swatch: ['#fff4e6', '#fb7185', '#fbbf24'],
    style: (c) => {
      const accent = c.brand?.primary ?? '#f97316';
      return {
        bg: bgSolid('#fff4e6'),
        text: '#3f2a1d', muted: '#7c5a43', accent,
        nameFont: 'Nunito', nameWeight: 800, nameSize: 6, nameUpper: true, nameSpacing: 0.3,
        headFont: 'Pacifico', headWeight: 400, headSize: 8.4,
        bodyFont: 'Nunito', bodyWeight: 700,
        stars: '#fbbf24',
        qr: { fg: '#3f2a1d', bg: '#ffffff', radius: 4, style: 'dots', frame: accent, frameWidth: 0.7 },
        nfc: { variant: 'badge', color: accent },
        google: { variant: 'color', color: '#7c5a43', font: 'Nunito' },
        order: ['logo', 'name', 'headline', 'subline', 'stars', 'qr', 'cta', 'google'],
        decor: (L) => {
          const W = L.W;
          const blob = (x: number, y: number, d: number, fill: string, o = 0.9) =>
            mkShape({ shape: 'ellipse', x, y, w: d, h: d, fill, opacity: o, name: 'Forma decorativa', locked: true });
          return {
            back: [
              blob(-W * 0.16, -W * 0.18, W * 0.42, '#fb7185'),
              blob(W * 0.8, -W * 0.08, W * 0.3, '#fbbf24'),
              blob(W * 0.78, L.H - W * 0.26, W * 0.42, '#34d399', 0.85),
              blob(-W * 0.12, L.H - W * 0.16, W * 0.3, '#60a5fa', 0.85),
            ],
            front: [],
          };
        },
      };
    },
  },
  {
    id: 'corporate',
    name: 'Corporativo profesional',
    description: 'Sobrio, confiable y con cabecera institucional.',
    swatch: ['#0b2545', '#ffffff', '#38bdf8'],
    style: (c) => {
      const navy = c.brand?.primary ?? '#0b2545';
      const line = c.brand?.secondary ?? '#38bdf8';
      return {
        bg: bgSolid('#ffffff'),
        text: '#0b2545', muted: '#475569', accent: navy,
        nameFont: 'Montserrat', nameWeight: 700, nameSize: 5.4, nameUpper: true, nameSpacing: 0.35,
        headFont: 'Montserrat', headWeight: 700, headSize: 8,
        bodyFont: 'Montserrat', bodyWeight: 500,
        stars: '#f4b400',
        qr: { fg: '#0b2545', bg: '#ffffff', radius: 2, style: 'square', frame: '#cbd5e1', frameWidth: 0.4 },
        nfc: { variant: 'badge', color: navy },
        google: { variant: 'color', color: '#475569', font: 'Montserrat' },
        order: ['logo', 'name', 'headline', 'subline', 'stars', 'qr', 'cta', 'google'],
        logoFrame: '#ffffff',
        band: { color: navy, text: '#ffffff', muted: '#cbd5e1', keys: ['logo', 'name', 'headline', 'subline'], accentLine: line },
      };
    },
  },
];

export const getTemplate = (id: string) => TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];

// ─────────────────────────── Motor de maquetación ───────────────────────────

const GAP_AFTER: Record<Key, number> = {
  icon: 2.5, logo: 3, name: 3, divider: 3.5, headline: 2, subline: 4, stars: 5, qr: 4, cta: 4, google: 0,
};

interface Item { key: Key; h: number; place: (y: number) => DesignElement[] }

function makeItems(c: TemplateCtx, st: Style, keys: Key[], cx: number, cw: number, u: number, s: number, inBand: (k: Key) => boolean): Item[] {
  const items: Item[] = [];
  const color = (k: Key, muted = false) => (inBand(k) && st.band ? (muted ? st.band.muted : st.band.text) : muted ? st.muted : st.text);

  for (const key of keys) {
    switch (key) {
      case 'icon': {
        const w = 9 * u * s;
        items.push({ key, h: w, place: (y) => [mkIcon({ x: cx - w / 2, y, w, icon: st.icon ?? c.type.icon, color: st.iconColor ?? st.accent, strokeWidth: 1.4, name: 'Icono del negocio' })] });
        break;
      }
      case 'logo': {
        if (st.logoFrame) {
          const d = 20 * u * s;
          items.push({
            key, h: d,
            place: (y) => [
              mkShape({ shape: 'ellipse', x: cx - d / 2, y, w: d, h: d, fill: st.logoFrame!, name: 'Fondo del logo' }),
              mkLogo(cx - d * 0.34, y + d * 0.16, d * 0.68, d * 0.68),
            ],
          });
        } else {
          const w = 36 * u * s;
          const h = 15 * u * s;
          items.push({ key, h, place: (y) => [mkLogo(cx - w / 2, y, w, h)] });
        }
        break;
      }
      case 'name': {
        const fs = st.nameSize * u * s;
        const w = cw;
        const spacing = (st.nameSpacing ?? 0) * u * s;
        const display = st.nameUpper ? c.businessName.toLocaleUpperCase('es') : c.businessName;
        const h = textHeight(display || 'Nombre', w, { family: st.nameFont, size: fs, weight: st.nameWeight, letterSpacing: spacing }, 1.1);
        items.push({
          key, h,
          place: (y) => [mkText({ name: 'Nombre del negocio', bind: 'businessName', text: c.businessName, x: cx - w / 2, y, w, fontSize: fs, fontFamily: st.nameFont, fontWeight: st.nameWeight, color: color(key), uppercase: st.nameUpper, letterSpacing: spacing, lineHeight: 1.1 })],
        });
        break;
      }
      case 'divider': {
        const w = 14 * u * s;
        const h = 0.6 * u * s;
        items.push({ key, h, place: (y) => [mkShape({ x: cx - w / 2, y, w, h, fill: st.accent, radius: h / 2, name: 'Separador' })] });
        break;
      }
      case 'headline': {
        const fs = st.headSize * u * s;
        const w = cw;
        const text = st.headUpper ? c.headline.toLocaleUpperCase('es') : c.headline;
        const h = textHeight(text, w, { family: st.headFont, size: fs, weight: st.headWeight, italic: st.headItalic }, 1.15);
        items.push({
          key, h,
          place: (y) => [mkText({ name: 'Titular', text: c.headline, x: cx - w / 2, y, w, fontSize: fs, fontFamily: st.headFont, fontWeight: st.headWeight, italic: st.headItalic, uppercase: st.headUpper, color: color(key), lineHeight: 1.15 })],
        });
        break;
      }
      case 'subline': {
        const fs = 4.5 * u * s;
        const w = cw * 0.92;
        const h = textHeight(c.subline, w, { family: st.bodyFont, size: fs, weight: st.bodyWeight ?? 500 }, 1.3);
        items.push({
          key, h,
          place: (y) => [mkText({ name: 'Mensaje', text: c.subline, x: cx - w / 2, y, w, fontSize: fs, fontFamily: st.bodyFont, fontWeight: st.bodyWeight ?? 500, color: color(key, true), lineHeight: 1.3 })],
        });
        break;
      }
      case 'stars': {
        const w = 32 * u * s;
        const h = w / starsAspect(5);
        items.push({ key, h, place: (y) => [mkStars({ x: cx - w / 2, y, w, color: st.stars })] });
        break;
      }
      case 'qr': {
        const w = Math.min(46 * u * s, cw);
        const pad = 2.2 * u * s;
        items.push({
          key, h: w,
          place: (y) => {
            const out: DesignElement[] = [];
            if (st.qr.frame) {
              out.push(mkShape({ x: cx - w / 2 - pad, y: y - pad, w: w + pad * 2, h: w + pad * 2, fill: st.qr.bg, stroke: st.qr.frame, strokeWidth: st.qr.frameWidth ?? 0.5, radius: st.qr.radius * u * s + pad * 0.6, name: 'Marco del QR' }));
            }
            out.push(mkQR({ x: cx - w / 2, y, w, fg: st.qr.fg, bg: st.qr.bg, radius: st.qr.radius * u * s, moduleStyle: st.qr.style, quietZone: 4 }));
            return out;
          },
        });
        break;
      }
      case 'cta': {
        const nfcW = 9 * u * s;
        const fs = 3.7 * u * s;
        const gap = 2.2 * u * s;
        const maxTextW = Math.min(cw - nfcW - gap, 56 * u * s);
        const f = { family: st.bodyFont, size: fs, weight: 600 };
        const lines = textHeight(CTA_TEXT, maxTextW, f, 1.25);
        const singleW = measureText(CTA_TEXT, f);
        const textW = Math.min(maxTextW, singleW + 0.5);
        const h = Math.max(nfcW, lines);
        const total = nfcW + gap + textW;
        items.push({
          key, h,
          place: (y) => {
            const x0 = cx - total / 2;
            return [
              mkNfc({ x: x0, y: y + (h - nfcW) / 2, w: nfcW, variant: st.nfc.variant, color: st.nfc.color, bg: st.nfc.bg ?? 'transparent' }),
              mkText({ name: 'Llamada a la acción', text: CTA_TEXT, x: x0 + nfcW + gap, y: y + (h - lines) / 2, w: textW, fontSize: fs, fontFamily: st.bodyFont, fontWeight: 600, color: color(key), align: 'start', lineHeight: 1.25 }),
            ];
          },
        });
        break;
      }
      case 'google': {
        const h = (st.google.size ?? 6) * u * s;
        const w = Math.min(cw, h * 7.4);
        items.push({ key, h, place: (y) => [mkGoogle({ x: cx - w / 2, y, w, h, variant: st.google.variant, color: st.footer && !inBand(key) ? st.footer.text : st.google.color, fontFamily: st.google.font })] });
        break;
      }
    }
  }
  return items;
}

function stackItems(
  c: TemplateCtx, st: Style, keys: Key[], cx: number, cw: number, top: number, bottom: number, u: number,
  inBand: (k: Key) => boolean, rects: Partial<Record<Key, Rect>>,
): DesignElement[] {
  const avail = bottom - top;
  let s = 1;
  let items: Item[] = [];
  let total = 0;
  for (let iter = 0; iter < 4; iter++) {
    items = makeItems(c, st, keys, cx, cw, u, s, inBand);
    const gaps = items.slice(0, -1).reduce((a, it) => a + GAP_AFTER[it.key] * u * s, 0);
    total = items.reduce((a, it) => a + it.h, 0) + gaps;
    if (total <= avail + 0.01) break;
    s *= (avail / total) * 0.995;
  }
  const extra = Math.max(0, avail - total);
  const nGaps = Math.max(1, items.length - 1);
  const perGap = Math.min((extra * 0.75) / nGaps, 5 * u);
  let y = top + (extra - perGap * nGaps) / 2;
  const out: DesignElement[] = [];
  items.forEach((it, i) => {
    const els = it.place(y);
    out.push(...els);
    rects[it.key] = { x: cx - cw / 2, y, w: cw, h: it.h };
    y += it.h + (i < items.length - 1 ? GAP_AFTER[it.key] * u * s + perGap : 0);
  });
  return out;
}

export function buildTemplate(templateId: string, c: TemplateCtx): { background: Background; elements: DesignElement[] } {
  const t = getTemplate(templateId);
  const st = t.style(c);
  const { W, H } = c;
  const landscape = H / W < 1.15;
  const rects: Partial<Record<Key, Rect>> = {};
  let content: DesignElement[] = [];
  const decorBack: DesignElement[] = [];
  const decorFront: DesignElement[] = [];
  let u: number;
  let leftCol: Rect | undefined;

  if (!landscape) {
    u = W / 100;
    const margin = (st.margin ?? 8) * u;
    const keys = st.order;
    const cw = W - margin * 2.2;
    if (st.band) {
      const band = st.band;
      const bandKeys = keys.filter((k) => band.keys.includes(k));
      const restKeys = keys.filter((k) => !band.keys.includes(k));
      // Altura natural de la cabecera (limitada al 42% del alto).
      const its = makeItems(c, st, bandKeys, W / 2, cw, u, 1, () => true);
      const natural = its.reduce((a, it) => a + it.h, 0) + its.slice(0, -1).reduce((a, it) => a + GAP_AFTER[it.key] * u, 0);
      const bandTop = margin * 0.85;
      const bandH = Math.min(natural, H * 0.42 - bandTop);
      content.push(...stackItems(c, st, bandKeys, W / 2, cw, bandTop, bandTop + bandH, u, () => true, rects));
      const bottomY = bandTop + bandH + 4.5 * u;
      decorBack.push(mkShape({ x: 0, y: 0, w: W, h: bottomY, fill: band.color, name: 'Banda superior', locked: true }));
      if (band.accentLine) decorBack.push(mkShape({ x: 0, y: bottomY, w: W, h: 1.1 * u, fill: band.accentLine, name: 'Línea de acento', locked: true }));
      content.push(...stackItems(c, st, restKeys, W / 2, cw, bottomY + 1.1 * u + 5 * u, H - margin, u, () => false, rects));
    } else {
      content = stackItems(c, st, keys, W / 2, cw, margin, H - margin, u, () => false, rects);
    }
    if (st.footer && rects.google) {
      const r = rects.google;
      const top = r.y - 3 * u;
      decorBack.push(mkShape({ x: 0, y: top, w: W, h: H - top, fill: st.footer.color, name: 'Pie', locked: true }));
    }
  } else {
    u = H / 100;
    const margin = 8 * u;
    const qrW = Math.min(H * 0.6, W * 0.4);
    const rightW = qrW + 6 * u;
    const rightCx = W - margin - rightW / 2;
    const leftW = W - margin * 2 - rightW - 5 * u;
    const leftCx = margin + leftW / 2;
    leftCol = { x: 0, y: 0, w: margin + leftW + 2.5 * u, h: H };
    const leftKeys = st.order.filter((k) => k !== 'qr' && k !== 'cta' && k !== 'icon');
    const bandAll = (_k: Key) => !!st.band;
    // escala de unidades para la columna izquierda: los textos se basan en la altura
    const lu = Math.min(u * 1.25, leftW / 60);
    content.push(...stackItems(c, { ...st, google: { ...st.google, size: Math.min(st.google.size ?? 6, 7) } }, leftKeys, leftCx, leftW, margin, H - margin, lu, bandAll, rects));
    const qu = qrW / 46;
    content.push(...stackItems(c, st, ['qr', 'cta'], rightCx, rightW, margin, H - margin, qu, () => false, rects));
    if (st.band) {
      decorBack.push(mkShape({ x: 0, y: 0, w: leftCol.w, h: H, fill: st.band.color, name: 'Panel lateral', locked: true }));
      if (st.band.accentLine) decorBack.push(mkShape({ x: leftCol.w, y: 0, w: 1.2 * u, h: H, fill: st.band.accentLine, name: 'Línea de acento', locked: true }));
    }
  }

  const L: LayoutInfo = { W, H, u, landscape, rects, leftCol };
  const deco = st.decor ? st.decor(L, st) : { back: [], front: [] };
  return { background: st.bg, elements: [...deco.back, ...decorBack, ...content, ...deco.front] };
}

// ─────────────────────────── Creación de diseños ───────────────────────────

export interface NewDesignOptions {
  templateId: string;
  formatId: string;
  width?: number;
  height?: number;
  profile: BusinessProfile;
  useBrand?: boolean;
  headline?: string;
  subline?: string;
}

export function createDesign(o: NewDesignOptions): Design {
  const fmt = getFormat(o.formatId);
  const W = o.width ?? fmt?.width ?? 105;
  const H = o.height ?? fmt?.height ?? 148;
  const type = getBusinessType(o.profile.type);
  const ctx: TemplateCtx = {
    W, H,
    businessName: o.profile.name || 'Nombre de tu negocio',
    type,
    headline: o.headline ?? type.headline,
    subline: o.subline ?? type.subline,
    brand: o.useBrand ? { primary: o.profile.primary, secondary: o.profile.secondary } : undefined,
  };
  const { background, elements } = buildTemplate(o.templateId, ctx);
  const now = Date.now();
  return {
    id: uid('dsn'),
    name: `${o.profile.name || 'Mi negocio'} · ${getTemplate(o.templateId).name} · ${fmt?.name ?? `${W}×${H} mm`}`,
    formatId: o.formatId,
    width: W,
    height: H,
    templateId: o.templateId,
    businessName: o.profile.name,
    businessType: o.profile.type,
    logo: o.profile.logo,
    link: o.profile.link,
    background,
    elements,
    createdAt: now,
    updatedAt: now,
  };
}

/** Reconstruye el diseño con su plantilla, conservando textos principales y datos del negocio. */
export function regenerateDesign(d: Design, formatId: string, width: number, height: number, useBrand: boolean, profile: BusinessProfile): Design {
  const head = d.elements.find((e) => e.type === 'text' && e.name === 'Titular');
  const sub = d.elements.find((e) => e.type === 'text' && e.name === 'Mensaje');
  const fresh = createDesign({
    templateId: d.templateId,
    formatId,
    width,
    height,
    profile: { ...profile, name: d.businessName, logo: d.logo, link: d.link, type: d.businessType },
    useBrand,
    headline: head && head.type === 'text' ? head.text : undefined,
    subline: sub && sub.type === 'text' ? sub.text : undefined,
  });
  return { ...fresh, id: d.id, name: d.name, createdAt: d.createdAt, product: d.product };
}

/** Escala proporcionalmente un diseño existente a otras dimensiones. */
export function scaleDesign(d: Design, formatId: string, width: number, height: number): Design {
  const sx = width / d.width;
  const sy = height / d.height;
  const sm = Math.min(sx, sy);
  const elements = d.elements.map((e) => {
    const cx = (e.x + e.w / 2) * sx;
    const cy = (e.y + e.h / 2) * sy;
    const full = e.type === 'shape' && e.w >= d.width * 0.98;
    const w = full ? e.w * sx : e.w * sm;
    const h = e.type === 'shape' && e.h >= d.height * 0.98 ? e.h * sy : e.h * sm;
    const next = { ...e, x: cx - w / 2, y: cy - h / 2, w, h } as DesignElement;
    if (next.type === 'text') next.fontSize = (e as typeof next).fontSize * sm;
    return next;
  });
  return { ...d, formatId, width, height, elements, updatedAt: Date.now() };
}
