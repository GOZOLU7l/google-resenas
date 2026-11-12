import type {
  DesignElement, GoogleElement, IconElement, ImageElement, NfcElement, QRElement, ShapeElement, StarsElement, TextElement,
} from '../types';
import { uid } from './utils';

const base = { rotation: 0, opacity: 1 };

export const STAR_GAP = 0.22; // separación relativa entre estrellas

export function starsAspect(count: number) {
  return count + (count - 1) * STAR_GAP;
}

export function mkText(p: Partial<TextElement> & Pick<TextElement, 'text' | 'x' | 'y' | 'w' | 'fontSize'>): TextElement {
  return {
    ...base,
    id: uid('txt'),
    type: 'text',
    h: p.fontSize * 1.2,
    fontFamily: 'Inter',
    fontWeight: 600,
    color: '#111827',
    align: 'middle',
    lineHeight: 1.2,
    letterSpacing: 0,
    ...p,
  };
}

export function mkImage(p: Partial<ImageElement> & Pick<ImageElement, 'x' | 'y' | 'w' | 'h'>): ImageElement {
  return { ...base, id: uid('img'), type: 'image', radius: 0, fit: 'contain', name: 'Imagen', ...p };
}

export function mkLogo(x: number, y: number, w: number, h: number, extra: Partial<ImageElement> = {}): ImageElement {
  return mkImage({ x, y, w, h, bind: 'logo', name: 'Logotipo', ...extra });
}

export function mkQR(p: Partial<QRElement> & Pick<QRElement, 'x' | 'y' | 'w'>): QRElement {
  return {
    ...base,
    id: uid('qr'),
    type: 'qr',
    name: 'Código QR',
    h: p.w,
    fg: '#111111',
    bg: '#ffffff',
    ecl: 'M',
    moduleStyle: 'square',
    quietZone: 4,
    radius: 0,
    ...p,
  };
}

export function mkNfc(p: Partial<NfcElement> & Pick<NfcElement, 'x' | 'y' | 'w'>): NfcElement {
  return { ...base, id: uid('nfc'), type: 'nfc', name: 'Símbolo NFC', h: p.w, variant: 'badge', color: '#111827', bg: 'transparent', ...p };
}

export function mkStars(p: Partial<StarsElement> & Pick<StarsElement, 'x' | 'y' | 'w'>): StarsElement {
  const count = p.count ?? 5;
  return { ...base, id: uid('stars'), type: 'stars', name: 'Estrellas decorativas', h: p.w / starsAspect(count), color: '#fbbc04', count, ...p };
}

export function mkGoogle(p: Partial<GoogleElement> & Pick<GoogleElement, 'x' | 'y' | 'w' | 'h'>): GoogleElement {
  return {
    ...base,
    id: uid('ggl'),
    type: 'google',
    name: 'Referencia Google',
    variant: 'color',
    color: '#5f6368',
    label: 'Reseñas en',
    fontFamily: 'Poppins',
    ...p,
  };
}

export function mkIcon(p: Partial<IconElement> & Pick<IconElement, 'x' | 'y' | 'w' | 'icon'>): IconElement {
  return { ...base, id: uid('ico'), type: 'icon', name: 'Icono', h: p.w, color: '#111827', strokeWidth: 1.75, ...p };
}

export function mkShape(p: Partial<ShapeElement> & Pick<ShapeElement, 'x' | 'y' | 'w' | 'h'>): ShapeElement {
  return { ...base, id: uid('shp'), type: 'shape', name: 'Forma', shape: 'rect', fill: '#e5e7eb', stroke: 'none', strokeWidth: 0, radius: 0, ...p };
}

export const ELEMENT_LABELS: Record<DesignElement['type'], string> = {
  text: 'Texto',
  image: 'Imagen',
  qr: 'Código QR',
  nfc: 'Símbolo NFC',
  stars: 'Estrellas',
  google: 'Google',
  icon: 'Icono',
  shape: 'Forma',
};

/** Elementos cuya proporción se mantiene al redimensionar. */
export const ASPECT_LOCKED: DesignElement['type'][] = ['qr', 'nfc', 'stars', 'icon', 'google'];

export function cloneElement<T extends DesignElement>(el: T, offset = 3): T {
  return { ...el, id: uid(el.type), x: el.x + offset, y: el.y + offset, locked: false };
}
