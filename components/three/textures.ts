// Texturas 2D (canvas) que se estampan en las caras de los productos 3D.
import * as THREE from 'three';
import type { Design } from '../../types';
import { isLight } from '../../lib/utils';
import { isDemoDesign } from '../../lib/product';

export type CanvasLike = HTMLCanvasElement;

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shade(hex: string, amt: number, alpha = 1) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + amt * 255)));
  return `rgba(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)},${alpha})`;
}

/** Veta de madera procedural (sin imágenes externas). */
export function makeWoodCanvas(color: string, size = 1024, seed = 7): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rnd = mulberry32(seed);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  // Bandas anchas de tono
  for (let i = 0; i < 18; i++) {
    const y = rnd() * size;
    const g = ctx.createLinearGradient(0, y - 40, 0, y + 40);
    const a = (rnd() - 0.5) * 0.18;
    g.addColorStop(0, shade(color, 0, 0));
    g.addColorStop(0.5, shade(color, a, 0.6));
    g.addColorStop(1, shade(color, 0, 0));
    ctx.globalAlpha = 1;
    ctx.fillStyle = g;
    ctx.fillRect(0, y - 40, size, 80);
  }
  ctx.globalAlpha = 1;
  // Fibras
  for (let i = 0; i < 260; i++) {
    const y0 = rnd() * size;
    const amp = 2 + rnd() * 10;
    const freq = 0.004 + rnd() * 0.01;
    const ph = rnd() * 6.28;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 16) {
      const y = y0 + Math.sin(x * freq + ph) * amp + Math.sin(x * freq * 3.1 + ph * 2) * amp * 0.25;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = shade(color, (rnd() - 0.62) * 0.3);
    ctx.globalAlpha = 0.12 + rnd() * 0.28;
    ctx.lineWidth = 0.6 + rnd() * 1.8;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return c;
}

/** Arte sobre madera: impresión UV a color o grabado (las zonas oscuras se queman, las claras quedan en blanco). */
export function compositeOnWood(wood: HTMLCanvasElement, art: HTMLCanvasElement | null, mode: 'print' | 'engrave', w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(wood, 0, 0, w, h);
  if (!art) return c;
  if (mode === 'print') {
    ctx.drawImage(art, 0, 0, w, h);
    return c;
  }
  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const tctx = tmp.getContext('2d')!;
  tctx.drawImage(art, 0, 0, w, h);
  const img = tctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
    const a = (d[i + 3] / 255) * (1 - lum) * 0.92;
    d[i] = 52;
    d[i + 1] = 30;
    d[i + 2] = 16;
    d[i + 3] = Math.round(a * 255);
  }
  tctx.putImageData(img, 0, 0);
  ctx.drawImage(tmp, 0, 0);
  return c;
}

/** Arte sin fondo (solo los elementos del diseño). Lo usa la madera, donde el fondo es la propia veta. */
export function withoutBackground(d: Design): Design {
  return { ...d, background: { ...d.background, type: 'solid', color: 'transparent', pattern: 'none', imageOpacity: 0, image: undefined } };
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else cur = test;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Cara trasera: «info» (agradecimiento + instrucciones NFC), «same» (el mismo arte) o «blank». */
export async function makeBackArt(design: Design, front: HTMLCanvasElement | null, mode: 'info' | 'same' | 'blank', w: number, h: number, onWood = false): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const bg = design.background.type === 'solid' && /^#[0-9a-f]{6}$/i.test(design.background.color) ? design.background.color : '#ffffff';
  if (mode === 'same' && front) {
    ctx.drawImage(front, 0, 0, w, h);
    return c;
  }
  // En madera no hay fondo: el color es la propia veta y el texto se graba en tono oscuro.
  if (!onWood) {
    ctx.fillStyle = mode === 'blank' ? '#f4f4f1' : bg;
    ctx.fillRect(0, 0, w, h);
  }
  if (mode === 'blank') return c;

  try {
    await document.fonts?.load('800 40px Inter');
    await document.fonts?.load('500 24px Inter');
  } catch {
    /* sin Font Loading API */
  }
  const ink = onWood ? '#3b2412' : isLight(bg) ? '#0f172a' : '#ffffff';
  const s = Math.min(w, h);
  const cx = w / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let y = h * 0.16;

  if (design.logo) {
    const img = await loadImage(design.logo);
    if (img) {
      const box = s * 0.3;
      const k = Math.min(box / img.width, box / img.height);
      ctx.drawImage(img, cx - (img.width * k) / 2, y - (img.height * k) / 2, img.width * k, img.height * k);
      y += box * 0.75;
    }
  }
  ctx.fillStyle = ink;
  ctx.font = `800 ${s * 0.085}px Inter, system-ui, sans-serif`;
  const nameLines = wrap(ctx, design.businessName || 'Tu negocio', w * 0.8);
  y = Math.max(y, h * 0.28);
  for (const line of nameLines.slice(0, 3)) {
    ctx.fillText(line, cx, y);
    y += s * 0.1;
  }
  y += s * 0.04;
  ctx.globalAlpha = 0.85;
  ctx.font = `600 ${s * 0.055}px Inter, system-ui, sans-serif`;
  ctx.fillText('¡Gracias por tu opinión!', cx, y);
  y += s * 0.08;
  ctx.globalAlpha = 0.7;
  ctx.font = `500 ${s * 0.04}px Inter, system-ui, sans-serif`;
  for (const line of wrap(ctx, 'Acerca tu celular a la etiqueta NFC o escanea el código del frente.', w * 0.72)) {
    ctx.fillText(line, cx, y);
    y += s * 0.055;
  }
  ctx.globalAlpha = 1;

  // Símbolo NFC (tres arcos)
  const ny = Math.min(h * 0.82, y + s * 0.12);
  ctx.strokeStyle = ink;
  ctx.lineWidth = s * 0.014;
  ctx.lineCap = 'round';
  for (let i = 1; i <= 3; i++) {
    ctx.beginPath();
    ctx.arc(cx - s * 0.05, ny, s * 0.035 * i, -Math.PI / 3.2, Math.PI / 3.2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx - s * 0.05, ny, s * 0.008, 0, Math.PI * 2);
  ctx.fillStyle = ink;
  ctx.fill();

  if (isDemoDesign(design)) {
    ctx.fillStyle = '#dc2626';
    ctx.font = `800 ${s * 0.04}px Inter, system-ui, sans-serif`;
    ctx.fillText('DEMOSTRACIÓN', cx, h * 0.94);
  }
  return c;
}

export function makeTexture(canvas: HTMLCanvasElement | null, anisotropy = 8): THREE.CanvasTexture | null {
  if (!canvas) return null;
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}
