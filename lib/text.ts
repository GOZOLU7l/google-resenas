import type { TextElement } from '../types';
import { nearestWeight } from './catalog';

let ctx: CanvasRenderingContext2D | null = null;
const widthCache = new Map<string, number>();

function getCtx() {
  if (!ctx) {
    const c = document.createElement('canvas');
    ctx = c.getContext('2d');
  }
  return ctx;
}

export function clearTextCache() {
  widthCache.clear();
}

export interface FontSpec {
  family: string;
  size: number; // mm
  weight: number;
  italic?: boolean;
  letterSpacing?: number; // mm
}

/** Ancho del texto en mm. */
export function measureText(text: string, f: FontSpec): number {
  const weight = nearestWeight(f.family, f.weight);
  const key = `${f.family}|${weight}|${f.italic ? 1 : 0}|${text}`;
  let unit = widthCache.get(key);
  if (unit === undefined) {
    const c = getCtx();
    if (c) {
      c.font = `${f.italic ? 'italic ' : ''}${weight} 100px "${f.family}", sans-serif`;
      unit = c.measureText(text).width / 100;
    } else {
      unit = text.length * 0.55;
    }
    widthCache.set(key, unit);
  }
  const chars = Array.from(text).length;
  return unit * f.size + (f.letterSpacing ?? 0) * Math.max(0, chars - 1);
}

export function wrapText(text: string, maxWidth: number, f: FontSpec): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push('');
      continue;
    }
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = line + ' ' + words[i];
      if (measureText(test, f) <= maxWidth + 0.01) line = test;
      else {
        out.push(line);
        line = words[i];
      }
    }
    out.push(line);
  }
  return out;
}

export function displayText(el: TextElement, businessName: string) {
  const raw = el.bind === 'businessName' ? businessName || 'Nombre de tu negocio' : el.text;
  return el.uppercase ? raw.toLocaleUpperCase('es') : raw;
}

export function fontSpecOf(el: TextElement): FontSpec {
  return { family: el.fontFamily, size: el.fontSize, weight: el.fontWeight, italic: el.italic, letterSpacing: el.letterSpacing };
}

export interface TextLayout {
  lines: string[];
  height: number;
  lineBox: number;
  baselines: number[]; // relativas a y
}

export function layoutText(el: TextElement, businessName: string): TextLayout {
  const text = displayText(el, businessName);
  const lines = wrapText(text, el.w, fontSpecOf(el));
  const lineBox = el.fontSize * el.lineHeight;
  const baselines = lines.map((_, i) => i * lineBox + lineBox / 2 + el.fontSize * 0.34);
  return { lines, height: Math.max(lineBox, lines.length * lineBox), lineBox, baselines };
}

/** Calcula la altura que ocupará un texto de antemano (para maquetar plantillas). */
export function textHeight(text: string, width: number, f: FontSpec, lineHeight: number) {
  return wrapText(text, width, f).length * f.size * lineHeight;
}
