// Redirección pública de los QR y etiquetas NFC:  /functions/v1/go/<slug>?s=qr|nfc
// Registra la apertura del enlace (NO equivale a una reseña publicada) y redirige al enlace oficial de Google.
// No guarda IP ni datos personales: solo tipo de evento y tipo de dispositivo.
import { adminClient } from '../_shared/common.ts';

const BOT = /bot|crawl|spider|preview|slurp|facebookexternalhit|embedly|whatsapp\/|telegrambot|headless|monitor/i;

const text = (body: string, status: number) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });

Deno.serve(async (req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return text('Método no permitido', 405);
  const url = new URL(req.url);
  const parts = url.pathname.split('/').filter(Boolean);
  const idx = parts.lastIndexOf('go');
  const slug = (idx >= 0 ? parts[idx + 1] : undefined) ?? url.searchParams.get('slug') ?? '';
  if (!/^[a-z0-9-]{6,40}$/.test(slug)) return text('Enlace no válido.', 404);

  const db = adminClient();
  const { data: link } = await db
    .from('review_links')
    .select('id, company_id, destination_url, is_active, companies!inner(status)')
    .eq('slug', slug)
    .maybeSingle();

  // deno-lint-ignore no-explicit-any
  const companyStatus = (link as any)?.companies?.status;
  if (!link || !link.is_active || companyStatus !== 'active' || !/^https:\/\//i.test(link.destination_url)) {
    return text('Este enlace no está disponible.', 404);
  }

  const ua = req.headers.get('user-agent') ?? '';
  if (req.method === 'GET' && !BOT.test(ua)) {
    const s = url.searchParams.get('s');
    const event_type = s === 'nfc' ? 'nfc' : s === 'qr' ? 'qr' : 'link';
    const device = /ipad|tablet/i.test(ua) ? 'tablet' : /mobi|android|iphone/i.test(ua) ? 'mobile' : 'desktop';
    await db.from('scan_events').insert({ company_id: link.company_id, review_link_id: link.id, event_type, device });
  }

  return new Response(null, { status: 302, headers: { Location: link.destination_url, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
});
