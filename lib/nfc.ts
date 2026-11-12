// Utilidades Web NFC (Chrome para Android 89+). https://w3c.github.io/web-nfc/

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface NfcSupport {
  apiAvailable: boolean;
  secureContext: boolean;
  topLevel: boolean;
  android: boolean;
  ios: boolean;
  canUse: boolean;
  reasons: string[];
}

export function detectNfcSupport(): NfcSupport {
  const apiAvailable = typeof window !== 'undefined' && 'NDEFReader' in window;
  const secureContext = typeof window !== 'undefined' && window.isSecureContext;
  let topLevel = true;
  try {
    topLevel = window.self === window.top;
  } catch {
    topLevel = false;
  }
  const ua = navigator.userAgent || '';
  const android = /Android/i.test(ua);
  const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const reasons: string[] = [];
  if (!apiAvailable) {
    if (ios) reasons.push('iPhone/iPad no permiten escribir NFC desde el navegador (Safari no implementa Web NFC).');
    else if (!android) reasons.push('Web NFC solo está disponible en Chrome para Android con NFC integrado.');
    else reasons.push('Este navegador no implementa Web NFC. Usa Google Chrome actualizado en Android.');
  }
  if (!secureContext) reasons.push('La página debe abrirse mediante HTTPS.');
  if (!topLevel) reasons.push('La app se está ejecutando dentro de un marco (iframe, p. ej. la vista previa de AI Studio). Web NFC solo funciona en una pestaña propia: abre la app desplegada directamente.');
  return { apiAvailable, secureContext, topLevel, android, ios, canUse: apiAvailable && secureContext && topLevel, reasons };
}

const URI_PREFIXES: [number, string][] = [
  [0x04, 'https://'],
  [0x02, 'https://www.'],
  [0x03, 'http://'],
  [0x01, 'http://www.'],
];

export interface NdefPlan {
  prefixCode: number;
  prefix: string;
  rest: string;
  payloadBytes: number;
  messageBytes: number;
  tlvBytes: number;
  bytes: number[];
  tags: { name: string; capacity: number; fits: boolean; note: string }[];
}

/** Construye el mensaje NDEF (registro URI, RTD "U") tal como se grabaría en una etiqueta tipo 2. */
export function planNdefUrl(url: string): NdefPlan {
  let prefixCode = 0;
  let prefix = '';
  // Se elige el prefijo más largo que coincida.
  for (const [code, p] of [...URI_PREFIXES].sort((a, b) => b[1].length - a[1].length)) {
    if (url.startsWith(p)) {
      prefixCode = code;
      prefix = p;
      break;
    }
  }
  const rest = url.slice(prefix.length);
  const restBytes = Array.from(new TextEncoder().encode(rest));
  const payload = [prefixCode, ...restBytes];
  const sr = payload.length < 256;
  const header = 0x80 /*MB*/ | 0x40 /*ME*/ | (sr ? 0x10 : 0) | 0x01; /*TNF well-known*/
  const lenBytes = sr ? [payload.length] : [(payload.length >>> 24) & 255, (payload.length >>> 16) & 255, (payload.length >>> 8) & 255, payload.length & 255];
  const message = [header, 0x01 /*type length*/, ...lenBytes, 0x55 /*'U'*/, ...payload];
  const tlvLen = message.length < 255 ? [message.length] : [0xff, (message.length >> 8) & 255, message.length & 255];
  const bytes = [0x03, ...tlvLen, ...message, 0xfe];
  const total = bytes.length;
  const tags = [
    { name: 'NTAG213', capacity: 144, note: 'La más común y económica. Ideal para URLs cortas.' },
    { name: 'NTAG215', capacity: 504, note: 'Más memoria, compatible con todos los teléfonos.' },
    { name: 'NTAG216', capacity: 888, note: 'Máxima memoria en la familia NTAG21x.' },
    { name: 'MIFARE Ultralight EV1', capacity: 48, note: 'Muy poca memoria: solo enlaces cortísimos.' },
  ].map((t) => ({ ...t, fits: total <= t.capacity }));
  return { prefixCode, prefix, rest, payloadBytes: payload.length, messageBytes: message.length, tlvBytes: total, bytes, tags };
}

export function toHex(bytes: number[]) {
  return bytes.map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
}

export async function writeUrlToTag(url: string, opts: { signal?: AbortSignal; lock?: boolean } = {}) {
  const Reader = (window as any).NDEFReader;
  if (!Reader) throw new Error('Web NFC no disponible en este navegador.');
  const ndef = new Reader();
  await ndef.write({ records: [{ recordType: 'url', data: url }] }, { overwrite: true, signal: opts.signal });
  if (opts.lock) {
    if (typeof ndef.makeReadOnly !== 'function') throw new Error('Este navegador no permite bloquear etiquetas. La etiqueta se grabó, pero sigue siendo editable.');
    await ndef.makeReadOnly({ signal: opts.signal });
  }
}

export interface TagReading {
  serialNumber: string;
  records: { recordType: string; mediaType?: string; value: string }[];
  urls: string[];
}

export function scanTag(opts: { signal: AbortSignal; onReading: (r: TagReading) => void; onError: (msg: string) => void }) {
  const Reader = (window as any).NDEFReader;
  if (!Reader) {
    opts.onError('Web NFC no disponible en este navegador.');
    return Promise.resolve();
  }
  const ndef = new Reader();
  ndef.onreadingerror = () => opts.onError('No se pudo leer la etiqueta. Puede estar vacía, dañada o no tener formato NDEF.');
  ndef.onreading = (ev: any) => {
    const dec = new TextDecoder();
    const records: TagReading['records'] = [];
    const urls: string[] = [];
    for (const rec of ev.message.records as any[]) {
      let value = '';
      try {
        if (rec.recordType === 'url' || rec.recordType === 'absolute-url' || rec.recordType === 'text') value = dec.decode(rec.data);
        else if (rec.recordType === 'smart-poster') {
          for (const inner of rec.toRecords?.() ?? []) {
            if (inner.recordType === 'url') {
              const u = dec.decode(inner.data);
              urls.push(u);
              value = u;
            }
          }
        } else value = rec.data ? `${rec.data.byteLength} bytes` : '';
      } catch {
        value = '(no decodificable)';
      }
      if (rec.recordType === 'url' || rec.recordType === 'absolute-url') urls.push(value);
      records.push({ recordType: rec.recordType, mediaType: rec.mediaType, value });
    }
    opts.onReading({ serialNumber: ev.serialNumber || '—', records, urls });
  };
  return ndef.scan({ signal: opts.signal });
}

export function nfcErrorMessage(e: unknown): string {
  const err = e as { name?: string; message?: string };
  switch (err?.name) {
    case 'NotAllowedError':
      return 'Permiso NFC denegado. Permite el acceso NFC al sitio en la configuración de Chrome.';
    case 'NotSupportedError':
      return 'El dispositivo no tiene NFC o no se pudo conectar con la etiqueta.';
    case 'NotReadableError':
      return 'NFC está desactivado o la etiqueta no responde. Activa NFC en los ajustes del teléfono.';
    case 'AbortError':
      return 'Operación cancelada.';
    case 'NetworkError':
      return 'Se perdió la conexión con la etiqueta. Mantén el teléfono quieto sobre ella e inténtalo de nuevo.';
    case 'InvalidStateError':
      return 'Hay otra operación NFC en curso.';
    default:
      return err?.message || 'Error NFC desconocido.';
  }
}
