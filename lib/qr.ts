import QRCode from 'qrcode';
import jsQR from 'jsqr';
import type { QRErrorLevel, QRModuleStyle } from '../types';
import { contrastRatio, relativeLuminance } from './utils';

export interface QRGeometry {
  size: number; // módulos por lado
  path: string; // en unidades de módulo
  version: number;
  logoBox?: { x: number; y: number; s: number };
}

const cache = new Map<string, QRGeometry>();

function roundedRect(x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2);
  return `M${x + r},${y}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 -${r},${r}h-${w - 2 * r}a${r},${r} 0 0 1 -${r},-${r}v-${h - 2 * r}a${r},${r} 0 0 1 ${r},-${r}z`;
}

function inFinder(r: number, c: number, size: number) {
  return (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);
}

export function buildQR(text: string, ecl: QRErrorLevel, style: QRModuleStyle, withLogo = false): QRGeometry {
  const key = `${ecl}|${style}|${withLogo}|${text}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const qr = QRCode.create(text, { errorCorrectionLevel: withLogo ? 'H' : ecl });
  const size: number = qr.modules.size;
  const data = qr.modules.data as unknown as ArrayLike<number | boolean>;
  const get = (r: number, c: number) => !!data[r * size + c];

  let logoBox: QRGeometry['logoBox'];
  let clear = (_r: number, _c: number) => false;
  if (withLogo) {
    // Hueco central de ~22% del lado (seguro con nivel H, que tolera ~30% de daño).
    let s = Math.floor(size * 0.22);
    if ((size - s) % 2 !== 0) s += 1;
    const start = (size - s) / 2;
    logoBox = { x: start, y: start, s };
    clear = (r, c) => r >= start && r < start + s && c >= start && c < start + s;
  }

  let d = '';
  const custom = style !== 'square';
  for (let r = 0; r < size; r++) {
    if (!custom) {
      let c = 0;
      while (c < size) {
        if (get(r, c) && !clear(r, c)) {
          let run = 1;
          while (c + run < size && get(r, c + run) && !clear(r, c + run)) run++;
          d += `M${c},${r}h${run}v1h-${run}z`;
          c += run;
        } else c++;
      }
    } else {
      for (let c = 0; c < size; c++) {
        if (!get(r, c) || clear(r, c) || inFinder(r, c, size)) continue;
        if (style === 'dots') {
          d += `M${c + 0.03},${r + 0.5}a0.47,0.47 0 1 0 0.94,0a0.47,0.47 0 1 0 -0.94,0z`;
        } else {
          d += roundedRect(c + 0.02, r + 0.02, 0.96, 0.96, 0.3);
        }
      }
    }
  }

  if (custom) {
    // Patrones de posición dibujados como bloques sólidos redondeados para máxima legibilidad.
    const eyes: [number, number][] = [
      [0, 0],
      [size - 7, 0],
      [0, size - 7],
    ];
    for (const [x, y] of eyes) {
      d += roundedRect(x, y, 7, 7, 1.6);
      // agujero (se dibuja en sentido contrario usando evenodd)
      d += roundedRect(x + 1, y + 1, 5, 5, 1.1);
      d += roundedRect(x + 2, y + 2, 3, 3, 0.8);
    }
  }

  const geo: QRGeometry = { size, path: d, version: qr.version, logoBox };
  if (cache.size > 60) cache.clear();
  cache.set(key, geo);
  return geo;
}

export interface QRRenderOptions {
  fg: string;
  bg: string;
  ecl: QRErrorLevel;
  moduleStyle: QRModuleStyle;
  quietZone: number;
  logo?: string;
  transparent?: boolean;
}

/** Genera un SVG independiente del código QR. */
export function qrToSVGString(text: string, o: QRRenderOptions, pixelSize = 1024): string {
  const geo = buildQR(text, o.ecl, o.moduleStyle, !!o.logo);
  const total = geo.size + o.quietZone * 2;
  const q = o.quietZone;
  let logo = '';
  if (o.logo && geo.logoBox) {
    const { x, y, s } = geo.logoBox;
    const pad = 0.4;
    logo =
      `<rect x="${x + q + pad}" y="${y + q + pad}" width="${s - 2 * pad}" height="${s - 2 * pad}" rx="${s * 0.18}" fill="${o.bg}"/>` +
      `<image href="${o.logo}" x="${x + q + 0.9}" y="${y + q + 0.9}" width="${s - 1.8}" height="${s - 1.8}" preserveAspectRatio="xMidYMid meet"/>`;
  }
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${pixelSize}" height="${pixelSize}" viewBox="0 0 ${total} ${total}" shape-rendering="${o.moduleStyle === 'square' ? 'crispEdges' : 'geometricPrecision'}">` +
    (o.transparent ? '' : `<rect width="${total}" height="${total}" fill="${o.bg}"/>`) +
    `<path transform="translate(${q},${q})" fill-rule="evenodd" fill="${o.fg}" d="${geo.path}"/>` +
    logo +
    `</svg>`
  );
}

export function svgStringToCanvas(svg: string, width: number, height: number): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('Canvas no disponible'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);
      resolve(canvas);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo renderizar la imagen.'));
    };
    img.src = url;
  });
}

export async function qrToPNGBlob(text: string, o: QRRenderOptions, px: number): Promise<Blob> {
  const svg = qrToSVGString(text, o, px);
  const canvas = await svgStringToCanvas(svg, px, px);
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Error al crear PNG'))), 'image/png'));
}

function decodeAt(canvas: HTMLCanvasElement, side: number): string | null {
  const scale = Math.min(1, side / Math.max(canvas.width, canvas.height));
  const w = Math.max(1, Math.round(canvas.width * scale));
  const h = Math.max(1, Math.round(canvas.height * scale));
  // Se compone sobre blanco para que los fondos transparentes no confundan al lector.
  const flat = document.createElement('canvas');
  flat.width = w;
  flat.height = h;
  const fctx = flat.getContext('2d');
  if (!fctx) return null;
  fctx.fillStyle = '#ffffff';
  fctx.fillRect(0, 0, w, h);
  fctx.imageSmoothingQuality = 'high';
  fctx.drawImage(canvas, 0, 0, w, h);
  const img = fctx.getImageData(0, 0, w, h);
  const res = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
  return res ? res.data : null;
}

/**
 * Decodifica un QR dentro de un canvas con jsQR, probando varias escalas
 * (una cámara real ve la imagen con cierto desenfoque, lo que favorece los estilos de puntos).
 */
export function decodeCanvas(canvas: HTMLCanvasElement): string | null {
  const max = Math.max(canvas.width, canvas.height);
  for (const side of [max, 520, 360, 240, 170]) {
    if (side > max) continue;
    const r = decodeAt(canvas, side);
    if (r) return r;
  }
  return null;
}

export async function verifyQR(text: string, o: QRRenderOptions): Promise<boolean> {
  try {
    const canvas = await svgStringToCanvas(qrToSVGString(text, { ...o, transparent: false }, 600), 600, 600);
    return decodeCanvas(canvas) === text;
  } catch {
    return false;
  }
}

export interface QRLegibility {
  level: 'good' | 'warn' | 'bad';
  contrast: number;
  messages: string[];
}

export function assessQRColors(fg: string, bg: string, quietZone: number, sizeMm?: number, textLength = 0): QRLegibility {
  const contrast = contrastRatio(fg, bg);
  const messages: string[] = [];
  let level: QRLegibility['level'] = 'good';
  if (contrast < 3) {
    level = 'bad';
    messages.push(`Contraste insuficiente (${contrast.toFixed(1)}:1). Usa al menos 4:1.`);
  } else if (contrast < 4.5) {
    level = 'warn';
    messages.push(`Contraste justo (${contrast.toFixed(1)}:1). Recomendado ≥ 4,5:1.`);
  }
  if (relativeLuminance(fg) > relativeLuminance(bg)) {
    if (level === 'good') level = 'warn';
    messages.push('Módulos claros sobre fondo oscuro (invertido): algunos lectores antiguos no lo leen.');
  }
  if (quietZone < 2) {
    level = 'bad';
    messages.push('Margen silencioso demasiado pequeño. Usa al menos 2 módulos (ideal 4).');
  } else if (quietZone < 4 && level === 'good') {
    messages.push('Margen silencioso de ' + quietZone + ' módulos; el estándar recomienda 4.');
  }
  if (sizeMm !== undefined) {
    if (sizeMm < 15) {
      level = 'bad';
      messages.push(`Tamaño impreso de ${sizeMm.toFixed(0)} mm: demasiado pequeño. Mínimo 20 mm.`);
    } else if (sizeMm < 20) {
      if (level === 'good') level = 'warn';
      messages.push(`Tamaño impreso de ${sizeMm.toFixed(0)} mm: pequeño. Se recomiendan ≥ 25 mm.`);
    }
    if (textLength > 80 && sizeMm < 30) {
      if (level === 'good') level = 'warn';
      messages.push('Enlace largo en un QR pequeño: aumenta el tamaño o usa un enlace corto de Google.');
    }
  }
  if (!messages.length) messages.push(`Buen contraste (${contrast.toFixed(1)}:1) y margen adecuado.`);
  return { level, contrast, messages };
}
