import type { Design, DesignElement, QRElement } from '../types';
import { analyzeReviewLink } from './link';
import { assessQRColors } from './qr';
import { contrastRatio, isHexColor } from './utils';

export interface DesignIssue {
  level: 'error' | 'warning' | 'ok';
  text: string;
  elementId?: string;
}

export const SAFE_MARGIN = 4; // mm

function bbox(e: DesignElement) {
  if (!e.rotation) return { x1: e.x, y1: e.y, x2: e.x + e.w, y2: e.y + e.h };
  const cx = e.x + e.w / 2;
  const cy = e.y + e.h / 2;
  const a = (e.rotation * Math.PI) / 180;
  const pts = [
    [-e.w / 2, -e.h / 2], [e.w / 2, -e.h / 2], [e.w / 2, e.h / 2], [-e.w / 2, e.h / 2],
  ].map(([x, y]) => [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)]);
  return {
    x1: Math.min(...pts.map((p) => p[0])), y1: Math.min(...pts.map((p) => p[1])),
    x2: Math.max(...pts.map((p) => p[0])), y2: Math.max(...pts.map((p) => p[1])),
  };
}

export { bbox as elementBBox };

const CONTENT_TYPES: DesignElement['type'][] = ['text', 'qr', 'nfc', 'google', 'stars', 'icon', 'image'];

export function checkDesign(d: Design): DesignIssue[] {
  const issues: DesignIssue[] = [];
  const link = analyzeReviewLink(d.link);
  if (link.level === 'empty') issues.push({ level: 'error', text: 'Falta el enlace de reseñas: el QR no se puede generar.' });
  else if (link.level === 'error') issues.push({ level: 'error', text: 'El enlace de reseñas no es válido.' });
  else if (link.level === 'warning') issues.push({ level: 'warning', text: `Enlace utilizable con advertencias (${link.kind}).` });
  else issues.push({ level: 'ok', text: 'Enlace de reseñas válido.' });

  const qrs = d.elements.filter((e): e is QRElement => e.type === 'qr' && !e.hidden);
  if (!qrs.length) issues.push({ level: 'error', text: 'El diseño no contiene ningún código QR.' });
  for (const q of qrs) {
    const a = assessQRColors(q.fg, q.bg, q.quietZone, q.w, link.normalized.length);
    if (a.level === 'bad') issues.push({ level: 'error', text: `QR: ${a.messages[0]}`, elementId: q.id });
    else if (a.level === 'warn') issues.push({ level: 'warning', text: `QR: ${a.messages[0]}`, elementId: q.id });
    else issues.push({ level: 'ok', text: `QR de ${q.w.toFixed(0)} mm con buen contraste.`, elementId: q.id });
    if (q.rotation % 90 !== 0) issues.push({ level: 'warning', text: 'El QR está girado: mantenlo recto para una lectura más fiable.', elementId: q.id });
  }

  if (!d.elements.some((e) => e.type === 'nfc' && !e.hidden)) {
    issues.push({ level: 'warning', text: 'No hay símbolo NFC: el cliente no sabrá dónde acercar el teléfono.' });
  }

  const outside = d.elements.filter((e) => {
    if (e.hidden || !CONTENT_TYPES.includes(e.type)) return false;
    if (e.type === 'image' && e.bind === 'logo' && !d.logo) return false;
    const b = bbox(e);
    return b.x1 < SAFE_MARGIN - 0.2 || b.y1 < SAFE_MARGIN - 0.2 || b.x2 > d.width - SAFE_MARGIN + 0.2 || b.y2 > d.height - SAFE_MARGIN + 0.2;
  });
  for (const e of outside.slice(0, 4)) {
    issues.push({ level: 'warning', text: `«${e.name ?? e.type}» invade el margen de seguridad de ${SAFE_MARGIN} mm y podría cortarse.`, elementId: e.id });
  }
  if (!outside.length) issues.push({ level: 'ok', text: `Todo el contenido respeta el margen de seguridad de ${SAFE_MARGIN} mm.` });

  const tiny = d.elements.filter((e) => e.type === 'text' && !e.hidden && e.fontSize < 1.6);
  for (const t of tiny.slice(0, 3)) {
    issues.push({ level: 'warning', text: `Texto «${(t as { text: string }).text.slice(0, 24)}» muy pequeño para imprimir (< 4,5 pt).`, elementId: t.id });
  }

  // Contraste de texto sobre fondo liso
  if (d.background.type === 'solid' && isHexColor(d.background.color)) {
    const low = d.elements.filter((e) => e.type === 'text' && !e.hidden && isHexColor(e.color) && contrastRatio(e.color, d.background.color) < 2);
    for (const t of low.slice(0, 2)) {
      // Puede estar sobre una forma: solo se advierte si no hay ninguna forma debajo
      const under = d.elements.some((s) => s.type === 'shape' && s.fill !== 'none' && s.x <= t.x && s.y <= t.y && s.x + s.w >= t.x + t.w && s.y + s.h >= t.y + t.h);
      if (!under) issues.push({ level: 'warning', text: `Poco contraste entre el texto «${(t as { text: string }).text.slice(0, 20)}» y el fondo.`, elementId: t.id });
    }
  }
  if (!d.logo && d.elements.some((e) => e.type === 'image' && e.bind === 'logo' && !e.hidden)) {
    issues.push({ level: 'warning', text: 'No has subido tu logotipo: su espacio quedará vacío al exportar.' });
  }
  return issues;
}
