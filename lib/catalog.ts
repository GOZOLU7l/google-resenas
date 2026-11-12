import type { BusinessType, PrintFormat } from '../types';

export const FORMATS: PrintFormat[] = [
  { id: 'a6', name: 'A6', description: '105 × 148 mm · cartel de mesa', width: 105, height: 148 },
  { id: 'a5', name: 'A5', description: '148 × 210 mm · cartel de pared o mostrador', width: 148, height: 210 },
  { id: 'plate', name: 'Placa de mostrador', description: '100 × 150 mm · acrílico o madera', width: 100, height: 150 },
  { id: 'plate-sq', name: 'Placa cuadrada', description: '100 × 100 mm · mostrador', width: 100, height: 100 },
  { id: 'card', name: 'Tarjeta PVC', description: '85,6 × 54 mm · CR80 horizontal', width: 85.6, height: 54 },
  { id: 'card-v', name: 'Tarjeta vertical', description: '54 × 85,6 mm · CR80 vertical', width: 54, height: 85.6 },
  { id: 'a4', name: 'A4', description: '210 × 297 mm · cartel grande', width: 210, height: 297 },
];

export const getFormat = (id: string) => FORMATS.find((f) => f.id === id);

export interface FontDef {
  family: string;
  weights: number[];
  category: 'sans' | 'serif' | 'display' | 'script';
}

export const FONTS: FontDef[] = [
  { family: 'Inter', weights: [400, 500, 600, 700, 800, 900], category: 'sans' },
  { family: 'Poppins', weights: [400, 500, 600, 700, 800], category: 'sans' },
  { family: 'Montserrat', weights: [400, 500, 600, 700, 800], category: 'sans' },
  { family: 'Outfit', weights: [400, 500, 600, 700, 800], category: 'sans' },
  { family: 'Raleway', weights: [400, 600, 700, 800], category: 'sans' },
  { family: 'Nunito', weights: [400, 600, 700, 800], category: 'sans' },
  { family: 'Space Grotesk', weights: [400, 500, 600, 700], category: 'sans' },
  { family: 'Oswald', weights: [400, 500, 600, 700], category: 'display' },
  { family: 'Bebas Neue', weights: [400], category: 'display' },
  { family: 'Playfair Display', weights: [400, 600, 700, 800], category: 'serif' },
  { family: 'Lora', weights: [400, 500, 600, 700], category: 'serif' },
  { family: 'Cormorant Garamond', weights: [400, 500, 600, 700], category: 'serif' },
  { family: 'DM Serif Display', weights: [400], category: 'serif' },
  { family: 'Pacifico', weights: [400], category: 'script' },
  { family: 'Great Vibes', weights: [400], category: 'script' },
];

export const getFont = (family: string) => FONTS.find((f) => f.family === family) ?? FONTS[0];

/** Ajusta un peso al disponible más cercano de la familia. */
export function nearestWeight(family: string, weight: number) {
  const w = getFont(family).weights;
  return w.reduce((best, cur) => (Math.abs(cur - weight) < Math.abs(best - weight) ? cur : best), w[0]);
}

export interface BusinessTypeDef {
  id: BusinessType;
  label: string;
  icon: string;
  headline: string;
  subline: string;
  suggestedTemplate: string;
}

export const BUSINESS_TYPES: BusinessTypeDef[] = [
  { id: 'restaurant', label: 'Restaurante', icon: 'utensils', headline: '¿Qué tal estuvo tu comida?', subline: 'Cuéntanos tu experiencia en Google', suggestedTemplate: 'premium' },
  { id: 'cafe', label: 'Cafetería', icon: 'coffee', headline: '¿Cómo estuvo tu café?', subline: 'Déjanos tu reseña en Google', suggestedTemplate: 'cafe' },
  { id: 'hotel', label: 'Hotel / Hospedaje', icon: 'bed', headline: '¿Cómo fue tu estancia?', subline: 'Comparte tu opinión en Google', suggestedTemplate: 'hotel' },
  { id: 'hardware', label: 'Ferretería', icon: 'wrench', headline: '¿Te atendimos bien?', subline: 'Déjanos tu reseña en Google', suggestedTemplate: 'retail' },
  { id: 'retail', label: 'Tienda comercial', icon: 'shopping-bag', headline: '¿Cómo fue tu compra?', subline: 'Déjanos tu reseña en Google', suggestedTemplate: 'retail' },
  { id: 'beauty', label: 'Salón de belleza', icon: 'scissors', headline: '¿Cómo fue tu experiencia?', subline: 'Tu opinión en Google nos ayuda a mejorar', suggestedTemplate: 'minimal' },
  { id: 'clinic', label: 'Consultorio', icon: 'stethoscope', headline: '¿Cómo fue tu atención?', subline: 'Comparte tu opinión en Google', suggestedTemplate: 'corporate' },
  { id: 'workshop', label: 'Taller', icon: 'car', headline: '¿Cómo fue nuestro servicio?', subline: 'Déjanos tu reseña en Google', suggestedTemplate: 'tech' },
  { id: 'services', label: 'Servicios profesionales', icon: 'briefcase', headline: '¿Cómo fue tu experiencia?', subline: 'Déjanos tu reseña en Google', suggestedTemplate: 'corporate' },
  { id: 'other', label: 'Otro establecimiento', icon: 'store', headline: '¿Cómo fue tu experiencia?', subline: 'Déjanos tu reseña en Google', suggestedTemplate: 'google' },
];

export const getBusinessType = (id: BusinessType) => BUSINESS_TYPES.find((b) => b.id === id) ?? BUSINESS_TYPES[BUSINESS_TYPES.length - 1];

export const MESSAGE_PRESETS = [
  { headline: '¿Cómo fue tu experiencia?', subline: 'Déjanos tu reseña en Google' },
  { headline: 'Tu opinión nos importa', subline: 'Escanea o acerca tu celular para opinar en Google' },
  { headline: '¡Gracias por tu visita!', subline: '¿Nos cuentas cómo te fue en Google?' },
  { headline: 'Cuéntanos qué te pareció', subline: 'Tu reseña ayuda a otros clientes y a nosotros a mejorar' },
  { headline: '¿Qué tal te atendimos?', subline: 'Comparte tu opinión sincera en Google' },
];

export const CTA_TEXT = 'Acerca tu celular o escanea el código';

export const BG_GRADIENTS: [string, string, number][] = [
  ['#ffffff', '#f1f5f9', 180],
  ['#0f172a', '#1e1b4b', 160],
  ['#111111', '#2b2412', 160],
  ['#fdf2f8', '#fef3c7', 135],
  ['#ecfeff', '#eef2ff', 135],
  ['#1a73e8', '#174ea6', 160],
  ['#0b2545', '#13315c', 180],
  ['#f7f3ec', '#efe6d6', 180],
  ['#fb7185', '#f97316', 135],
  ['#10b981', '#0e7490', 135],
];

export const SWATCHES = [
  '#ffffff', '#f8fafc', '#e2e8f0', '#94a3b8', '#475569', '#111827', '#000000',
  '#1a73e8', '#4285f4', '#34a853', '#fbbc04', '#ea4335', '#d4af37', '#b8860b',
  '#0b2545', '#1f3a34', '#7c3aed', '#06b6d4', '#f97316', '#fb7185', '#a16207',
];
