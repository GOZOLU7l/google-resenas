import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { jsPDF } from 'jspdf';
import type { Design } from '../types';
import PosterSVG, { qrPayload } from '../components/PosterSVG';
import { decodeCanvas } from './qr';
import { nearestWeight } from './catalog';

// ─────────────── Serialización ───────────────

export function renderDesignSVG(design: Design, bleed = 0, mode: 'export' | 'edit' = 'export'): string {
  const host = document.createElement('div');
  const root = createRoot(host);
  flushSync(() => {
    root.render(
      React.createElement(PosterSVG, {
        design,
        mode,
        bleed,
        widthAttr: `${design.width + bleed * 2}mm`,
        heightAttr: `${design.height + bleed * 2}mm`,
      }),
    );
  });
  const svg = host.innerHTML;
  root.unmount();
  return svg;
}

// ─────────────── Incrustación de fuentes ───────────────

const cssCache = new Map<string, string>();
const fontDataCache = new Map<string, string>();

function bufferToBase64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(bin);
}

async function fetchFontCSS(family: string, weight: number, italic: boolean): Promise<string> {
  const fam = encodeURIComponent(family).replace(/%20/g, '+');
  const key = `${family}|${weight}|${italic}`;
  if (cssCache.has(key)) return cssCache.get(key)!;
  const tryUrls = italic
    ? [`https://fonts.googleapis.com/css2?family=${fam}:ital,wght@1,${weight}&display=swap`, `https://fonts.googleapis.com/css2?family=${fam}:wght@${weight}&display=swap`]
    : [`https://fonts.googleapis.com/css2?family=${fam}:wght@${weight}&display=swap`, `https://fonts.googleapis.com/css2?family=${fam}&display=swap`];
  for (const url of tryUrls) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const css = await res.text();
      cssCache.set(key, css);
      return css;
    } catch {
      /* siguiente */
    }
  }
  return '';
}

async function inlineFontCSS(css: string): Promise<string> {
  const blocks = css.match(/\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*{[^}]*}/g) ?? [];
  const keep = blocks.filter((b) => /\/\*\s*(latin|latin-ext)\s*\*\//.test(b));
  const out: string[] = [];
  for (const block of keep.length ? keep : blocks.slice(-1)) {
    const m = block.match(/url\((https:[^)]+)\)/);
    if (!m) continue;
    const url = m[1];
    let data = fontDataCache.get(url);
    if (!data) {
      const res = await fetch(url);
      if (!res.ok) continue;
      data = `data:font/woff2;base64,${bufferToBase64(await res.arrayBuffer())}`;
      fontDataCache.set(url, data);
    }
    out.push(block.replace(/\/\*[^*]*\*\//, '').replace(url, data));
  }
  return out.join('\n');
}

export function usedFonts(design: Design) {
  const set = new Map<string, { family: string; weight: number; italic: boolean }>();
  const add = (family: string, weight: number, italic = false) => {
    const w = nearestWeight(family, weight);
    set.set(`${family}|${w}|${italic}`, { family, weight: w, italic });
  };
  for (const el of design.elements) {
    if (el.hidden) continue;
    if (el.type === 'text') add(el.fontFamily, el.fontWeight, !!el.italic);
    if (el.type === 'google') {
      add(el.fontFamily, 500);
      add(el.fontFamily, 600);
    }
  }
  return [...set.values()];
}

export async function buildFontStyle(design: Design): Promise<{ css: string; ok: boolean }> {
  const fonts = usedFonts(design);
  let ok = true;
  const parts: string[] = [];
  for (const f of fonts) {
    try {
      const css = await fetchFontCSS(f.family, f.weight, f.italic);
      if (!css) {
        ok = false;
        continue;
      }
      parts.push(await inlineFontCSS(css));
    } catch {
      ok = false;
    }
  }
  return { css: parts.join('\n'), ok };
}

export async function exportSVGString(design: Design, bleed = 0): Promise<{ svg: string; fontsEmbedded: boolean }> {
  let svg = renderDesignSVG(design, bleed);
  const { css, ok } = await buildFontStyle(design);
  if (css) {
    svg = svg.replace(/<svg([^>]*)>/, `<svg$1><defs><style type="text/css"><![CDATA[\n${css}\n]]></style></defs>`);
  }
  if (!svg.startsWith('<?xml')) svg = `<?xml version="1.0" encoding="UTF-8"?>\n` + svg;
  return { svg, fontsEmbedded: ok };
}

// ─────────────── Rasterización ───────────────

export const MAX_PIXELS = 48_000_000;

export function pixelSize(design: Design, dpi: number, bleed = 0) {
  const w = Math.round(((design.width + bleed * 2) / 25.4) * dpi);
  const h = Math.round(((design.height + bleed * 2) / 25.4) * dpi);
  return { w, h, tooLarge: w * h > MAX_PIXELS };
}

export async function rasterizeSVG(svg: string, w: number, h: number, background?: string): Promise<HTMLCanvasElement> {
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('No se pudo renderizar el diseño.'));
      img.src = url;
    });
    try {
      await img.decode();
    } catch {
      /* algunos navegadores no soportan decode para SVG */
    }
    // Pequeña espera para asegurar que las fuentes incrustadas estén listas.
    await new Promise((r) => setTimeout(r, 120));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas no disponible');
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function renderDesignCanvas(design: Design, dpi: number, bleed = 0) {
  const { svg, fontsEmbedded } = await exportSVGString(design, bleed);
  const { w, h } = pixelSize(design, dpi, bleed);
  const canvas = await rasterizeSVG(svg, w, h);
  return { canvas, fontsEmbedded };
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png', quality?: number): Promise<Blob> {
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('No se pudo generar el archivo.'))), type, quality));
}

/** Verifica que el QR del diseño final se pueda leer y apunte al enlace correcto. */
export async function verifyDesignQR(design: Design): Promise<{ status: 'ok' | 'mismatch' | 'unreadable' | 'noqr' | 'nolink'; decoded?: string; expected?: string }> {
  const payload = qrPayload(design);
  const qrs = design.elements.filter((e) => e.type === 'qr' && !e.hidden);
  if (!qrs.length) return { status: 'noqr' };
  if (!payload.text) return { status: 'nolink' };
  const dpi = 300;
  const { canvas } = await renderDesignCanvas(design, dpi);
  const pxPerMm = dpi / 25.4;
  for (const q of qrs) {
    const diag = Math.max(q.w, q.h) * 1.45; // margen por si está rotado
    const cx = (q.x + q.w / 2) * pxPerMm;
    const cy = (q.y + q.h / 2) * pxPerMm;
    const side = Math.round(diag * pxPerMm);
    const crop = document.createElement('canvas');
    const target = Math.min(side, 900);
    crop.width = target;
    crop.height = target;
    const ctx = crop.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, target, target);
    ctx.drawImage(canvas, cx - side / 2, cy - side / 2, side, side, 0, 0, target, target);
    const decoded = decodeCanvas(crop);
    if (decoded) {
      return decoded === payload.text
        ? { status: 'ok', decoded, expected: payload.text }
        : { status: 'mismatch', decoded, expected: payload.text };
    }
  }
  return { status: 'unreadable', expected: payload.text };
}

// ─────────────── PDF ───────────────

export interface PdfOptions {
  dpi: number;
  bleed: number;
  cropMarks: boolean;
  sheet: 'single' | 'a4';
}

function drawCropMarks(pdf: jsPDF, x: number, y: number, w: number, h: number, bleed: number, len = 5, gapOut = 1.5) {
  pdf.setLineWidth(0.15);
  pdf.setDrawColor(0, 0, 0);
  const off = bleed + gapOut;
  const corners: [number, number, number, number][] = [
    [x, y, -1, -1],
    [x + w, y, 1, -1],
    [x, y + h, -1, 1],
    [x + w, y + h, 1, 1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    pdf.line(cx + sx * off, cy, cx + sx * (off + len), cy);
    pdf.line(cx, cy + sy * off, cx, cy + sy * (off + len));
  }
}

export async function exportPDF(design: Design, o: PdfOptions): Promise<{ blob: Blob; copies: number; fontsEmbedded: boolean }> {
  const { canvas, fontsEmbedded } = await renderDesignCanvas(design, o.dpi, o.bleed);
  const img = canvas.toDataURL('image/png');
  const W = design.width;
  const H = design.height;
  const b = o.bleed;
  const iw = W + 2 * b;
  const ih = H + 2 * b;

  if (o.sheet === 'single') {
    const mark = o.cropMarks ? 10 : 0;
    const pw = iw + mark * 2;
    const ph = ih + mark * 2;
    const pdf = new jsPDF({ unit: 'mm', format: [pw, ph], orientation: pw > ph ? 'landscape' : 'portrait', compress: true });
    pdf.setProperties({ title: design.name, subject: 'Cartel NFC + QR para reseñas de Google', creator: 'ReseñaTap' });
    pdf.addImage(img, 'PNG', mark, mark, iw, ih, undefined, 'FAST');
    if (o.cropMarks) drawCropMarks(pdf, mark + b, mark + b, W, H, b);
    return { blob: pdf.output('blob'), copies: 1, fontsEmbedded };
  }

  // Imposición en hoja A4 (elige la orientación con más copias).
  const margin = 8;
  const gutter = o.cropMarks ? Math.max(8, b * 2 + 4) : Math.max(3, b * 2);
  const fit = (pw: number, ph: number) => {
    const cols = Math.max(0, Math.floor((pw - margin * 2 + gutter) / (iw + gutter)));
    const rows = Math.max(0, Math.floor((ph - margin * 2 + gutter) / (ih + gutter)));
    return { cols, rows, n: cols * rows, pw, ph };
  };
  const portrait = fit(210, 297);
  const land = fit(297, 210);
  const best = land.n > portrait.n ? land : portrait;
  if (best.n === 0) throw new Error('El diseño no cabe en una hoja A4. Usa la opción de página individual.');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: best.pw > best.ph ? 'landscape' : 'portrait', compress: true });
  pdf.setProperties({ title: `${design.name} (A4 × ${best.n})`, creator: 'ReseñaTap' });
  const totalW = best.cols * iw + (best.cols - 1) * gutter;
  const totalH = best.rows * ih + (best.rows - 1) * gutter;
  const x0 = (best.pw - totalW) / 2;
  const y0 = (best.ph - totalH) / 2;
  for (let r = 0; r < best.rows; r++) {
    for (let c = 0; c < best.cols; c++) {
      const x = x0 + c * (iw + gutter);
      const y = y0 + r * (ih + gutter);
      pdf.addImage(img, 'PNG', x, y, iw, ih, `poster`, 'FAST');
      if (o.cropMarks) drawCropMarks(pdf, x + b, y + b, W, H, b, Math.min(4, gutter / 2 - 1), 1);
    }
  }
  return { blob: pdf.output('blob'), copies: best.n, fontsEmbedded };
}
