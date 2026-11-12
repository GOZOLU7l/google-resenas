// Validación de enlaces de reseñas de Google.
// Nunca se generan ni se inventan identificadores: solo se analiza lo que el usuario pega.
import { isTrackedUrl } from './supabase';

export type CheckStatus = 'pass' | 'warn' | 'fail';

export interface LinkCheckItem {
  label: string;
  status: CheckStatus;
  detail?: string;
}

export interface LinkAnalysis {
  input: string;
  normalized: string;
  level: 'empty' | 'valid' | 'warning' | 'error';
  kind: string;
  summary: string;
  checks: LinkCheckItem[];
  suggestion?: string;
}

const GOOGLE_HOSTS = [
  'google.com',
  'search.google.com',
  'maps.google.com',
  'g.page',
  'maps.app.goo.gl',
  'goo.gl',
  'g.co',
  'business.google.com',
];

function isGoogleHost(host: string) {
  host = host.toLowerCase();
  if (GOOGLE_HOSTS.includes(host)) return true;
  if (/^(www\.)?google\.[a-z.]{2,6}$/.test(host)) return true; // google.es, google.com.mx…
  if (/\.google\.[a-z.]{2,6}$/.test(host)) return true;
  return false;
}

export function analyzeReviewLink(raw: string): LinkAnalysis {
  const input = raw;
  let value = raw.trim();
  const checks: LinkCheckItem[] = [];

  if (!value) {
    return {
      input,
      normalized: '',
      level: 'empty',
      kind: 'Sin enlace',
      summary: 'Pega el enlace oficial para escribir una reseña de tu negocio en Google.',
      checks: [],
    };
  }

  if (/\s/.test(value)) {
    checks.push({ label: 'Sin espacios internos', status: 'fail', detail: 'El enlace contiene espacios. Cópialo de nuevo sin cortes.' });
  }

  let suggestion: string | undefined;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    if (/^(www\.|g\.page|search\.google|maps\.app|goo\.gl|g\.co|google\.)/i.test(value)) {
      value = 'https://' + value;
      checks.push({ label: 'Protocolo', status: 'warn', detail: 'Se añadió «https://» automáticamente.' });
    }
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return {
      input,
      normalized: '',
      level: 'error',
      kind: 'Formato inválido',
      summary: 'No es una URL válida. Debe empezar por https://',
      checks: [...checks, { label: 'Formato de URL', status: 'fail', detail: 'No se pudo interpretar como dirección web.' }],
    };
  }

  checks.push({ label: 'Formato de URL', status: 'pass' });

  // Enlace de seguimiento de ReseñaTap (/functions/v1/go/<slug>): registra la apertura y redirige a Google.
  if (isTrackedUrl(url.toString())) {
    checks.push(
      { label: 'Dirección permanente y pública', status: url.protocol === 'https:' ? 'pass' : 'warn', detail: url.host },
      { label: 'Redirige al enlace oficial de reseñas', status: 'pass', detail: 'Registra la apertura del QR/NFC y envía al cliente a Google.' },
    );
    return {
      input,
      normalized: url.toString(),
      level: checks.some((c) => c.status === 'warn') ? 'warning' : 'valid',
      kind: 'Enlace de seguimiento ReseñaTap',
      summary: 'Enlace válido: lleva al cliente al formulario oficial de reseñas de Google y registra la apertura.',
      checks,
    };
  }

  if (url.protocol === 'http:') {
    url.protocol = 'https:';
    checks.push({ label: 'Conexión segura (HTTPS)', status: 'warn', detail: 'Se cambió http por https.' });
  } else if (url.protocol === 'https:') {
    checks.push({ label: 'Conexión segura (HTTPS)', status: 'pass' });
  } else {
    checks.push({ label: 'Conexión segura (HTTPS)', status: 'fail', detail: `Protocolo no admitido: ${url.protocol}` });
  }

  const host = url.hostname.toLowerCase();
  const path = url.pathname;
  const google = isGoogleHost(host);
  checks.push(
    google
      ? { label: 'Dominio oficial de Google', status: 'pass', detail: host }
      : {
          label: 'Dominio oficial de Google',
          status: 'warn',
          detail: `${host} no es un dominio de Google. El QR funcionará, pero verifica que el destino sea tu ficha de reseñas.`,
        },
  );

  let kind = 'Enlace web';
  let reviewCheck: LinkCheckItem;

  if (host === 'search.google.com' && path.startsWith('/local/writereview')) {
    const placeId = url.searchParams.get('placeid') || '';
    kind = 'Formulario directo de reseña (Place ID)';
    if (!placeId) {
      reviewCheck = { label: 'Identificador del lugar', status: 'fail', detail: 'Falta el parámetro placeid.' };
    } else if (!/^[A-Za-z0-9_-]{16,}$/.test(placeId)) {
      reviewCheck = { label: 'Identificador del lugar', status: 'warn', detail: 'El Place ID tiene un formato poco común; compruébalo.' };
    } else {
      reviewCheck = { label: 'Abre el formulario de reseña', status: 'pass', detail: `Place ID: ${placeId}` };
    }
  } else if (host === 'g.page' && /\/review\/?$/.test(path)) {
    kind = 'Enlace corto de reseñas (Perfil de Empresa)';
    reviewCheck = { label: 'Abre el formulario de reseña', status: 'pass', detail: 'Formato g.page/r/…/review' };
  } else if (host === 'g.page') {
    kind = 'Enlace corto del Perfil de Empresa';
    reviewCheck = {
      label: 'Abre el formulario de reseña',
      status: 'warn',
      detail: 'Abre tu perfil, pero no directamente la ventana de reseña. Usa el enlace que termina en /review.',
    };
  } else if (host === 'maps.app.goo.gl' || (host === 'goo.gl' && path.startsWith('/maps'))) {
    kind = 'Enlace corto de Google Maps';
    reviewCheck = {
      label: 'Abre el formulario de reseña',
      status: 'warn',
      detail: 'Es un enlace corto: abre la ficha en Maps y el cliente debe tocar «Escribir reseña». Prefiere el enlace «Pedir reseñas».',
    };
  } else if (/google\./.test(host) && path.includes('/maps')) {
    kind = 'Ficha de Google Maps';
    reviewCheck = {
      label: 'Abre el formulario de reseña',
      status: 'warn',
      detail: 'Abre la ficha del lugar; el cliente tendrá que buscar el botón de reseña.',
    };
  } else if (host === 'g.co') {
    kind = 'Enlace corto de Google';
    reviewCheck = { label: 'Abre el formulario de reseña', status: 'warn', detail: 'No se puede confirmar el destino de este enlace corto.' };
  } else if (google) {
    kind = 'Enlace de Google';
    reviewCheck = { label: 'Abre el formulario de reseña', status: 'warn', detail: 'No se reconoce como enlace de reseñas.' };
  } else {
    reviewCheck = { label: 'Abre el formulario de reseña', status: 'warn', detail: 'No se puede comprobar el destino.' };
  }
  checks.push(reviewCheck);

  const normalized = url.toString();
  if (normalized.length > 300) {
    checks.push({ label: 'Longitud', status: 'warn', detail: `${normalized.length} caracteres: el QR será muy denso. Usa un enlace más corto.` });
  } else {
    checks.push({ label: 'Longitud adecuada para QR/NFC', status: 'pass', detail: `${normalized.length} caracteres` });
  }

  if (/[?&](utm_|gclid|fbclid)/i.test(normalized)) {
    suggestion = 'El enlace contiene parámetros de seguimiento que no son necesarios.';
  }

  const hasFail = checks.some((c) => c.status === 'fail');
  const hasWarn = checks.some((c) => c.status === 'warn');
  const level = hasFail ? 'error' : hasWarn ? 'warning' : 'valid';
  const summary =
    level === 'valid'
      ? 'Enlace válido: lleva directamente a dejar una reseña.'
      : level === 'warning'
        ? 'Enlace utilizable, revisa las advertencias.'
        : 'El enlace tiene errores y no debe usarse todavía.';

  return { input, normalized, level, kind, summary, checks, suggestion };
}

/** Construye el enlace oficial de escritura de reseñas a partir de un Place ID proporcionado por el usuario. */
export function buildWriteReviewLink(placeId: string) {
  return `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId.trim())}`;
}

export function isUsableLink(a: LinkAnalysis) {
  return a.level === 'valid' || a.level === 'warning';
}
