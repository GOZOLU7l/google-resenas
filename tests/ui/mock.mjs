// Servidor simulado con el formato de respuestas de Supabase (PostgREST + funciones) para recorrer la interfaz.
import http from 'node:http';

export const state = { role: 'ADMINISTRADOR_GENERAL', calls: [], writes: [] };
const C1 = '11111111-1111-1111-1111-111111111111';
const L1 = '22222222-2222-2222-2222-222222222222';
const K1 = '33333333-3333-3333-3333-333333333333';
const now = new Date().toISOString();
const days = Array.from({ length: 30 }, (_, i) => { const d = new Date(Date.now() - (29 - i) * 864e5); return { day: d.toISOString().slice(0, 10), qr: i % 5, nfc: i % 3, link: 0 }; });

const company = { id: C1, business_name: 'Café La Esquina', legal_name: 'La Esquina SAC', tax_id: '20123456789', industry: 'cafe', email: 'hola@esquina.test', phone: '555', address: 'Av 1', city: 'Lima', country: 'Perú', logo_url: null, maps_url: null, review_url: 'https://g.page/r/ABC/review', google_location_id: null, primary_color: '#4f46e5', secondary_color: '#0f172a', status: 'active', created_at: now, updated_at: now };
const tables = {
  companies: [company],
  company_locations: [{ id: L1, company_id: C1, location_name: 'Principal', google_location_id: null, maps_url: null, review_url: 'https://g.page/r/ABC/review', created_at: now }],
  review_links: [{ id: K1, company_id: C1, location_id: L1, slug: 'abc123def4', destination_url: 'https://g.page/r/ABC/review', is_active: true, created_at: now }],
  nfc_tags: [{ id: '44444444-4444-4444-4444-444444444444', company_id: C1, review_link_id: K1, qr_code_id: null, tag_identifier: '04:AA', status: 'programmed', created_at: now }],
  qr_codes: [{
    id: 'dsn_demo', company_id: C1, review_link_id: K1, location_id: L1, name: 'Cartel mostrador A6', qr_content: 'http://localhost:54399/functions/v1/go/abc123def4?s=qr', status: 'active', created_at: now, updated_at: now,
    design_data: {
      id: 'dsn_demo', name: 'Cartel mostrador A6', formatId: 'a6', width: 105, height: 148, templateId: 'minimal', businessName: 'Café La Esquina', businessType: 'cafe',
      link: 'http://localhost:54399/functions/v1/go/abc123def4?s=qr', createdAt: Date.now(), updatedAt: Date.now(),
      background: { type: 'solid', color: '#ffffff', color2: '#eeeeee', angle: 0, imageOpacity: 1, pattern: 'none', patternColor: '#000000', patternOpacity: 0 },
      elements: [
        { id: 'e1', type: 'text', x: 10, y: 14, w: 85, h: 14, rotation: 0, opacity: 1, text: 'Déjanos tu reseña', fontFamily: 'Inter', fontSize: 8, fontWeight: 700, color: '#111111', align: 'middle', lineHeight: 1.1, letterSpacing: 0 },
        { id: 'e2', type: 'qr', x: 25, y: 50, w: 55, h: 55, rotation: 0, opacity: 1, fg: '#000000', bg: '#ffffff', ecl: 'M', moduleStyle: 'square', quietZone: 4, radius: 2 },
      ],
    },
  }],
  scan_events: [],
  first_party_feedback: [
    { id: 'f1', company_id: C1, review_link_id: K1, rating: 5, comment: 'Excelente café y atención', customer_name: 'Ana', source: 'form', consent_status: 'granted', created_at: now },
    { id: 'f2', company_id: C1, review_link_id: K1, rating: 2, comment: 'Tardaron mucho', customer_name: null, source: 'form', consent_status: 'granted', created_at: now },
    { id: 'f3', company_id: C1, review_link_id: K1, rating: 4, comment: '', customer_name: 'Luis', source: 'manual', consent_status: 'granted', created_at: now },
  ],
  google_connections: [], google_review_cache: [], google_location_summary: [], company_documents: [], chat_sessions: [], chat_messages: [],
  audit_logs: [{ id: 1, actor_user_id: 'U1', company_id: C1, action: 'insert:companies', entity: 'companies', entity_id: C1, details: { name: 'Café La Esquina' }, created_at: now }],
  profiles: [{ user_id: 'U1', email: 'admin@test.com', role: 'ADMINISTRADOR_GENERAL', status: 'active' }],
};
const companyStats = { scans_total: 120, scans_30d: 80, scans_qr: 90, scans_nfc: 30, scans_by_day: days, posters: 2, links: 1, nfc_tags: 1, feedback_total: 3, feedback_avg: 3.67, feedback_dist: { 1: 0, 2: 1, 3: 0, 4: 1, 5: 1 }, sentiment: { positive: 2, neutral: 0, negative: 1 }, feedback_by_week: [{ week: '2026-10-26', avg: 3, n: 1 }, { week: '2026-11-02', avg: 4.5, n: 2 }], google: { status: 'not_configured' } };
const adminStats = { companies_total: 3, companies_active: 2, companies_suspended: 1, posters: 5, review_links: 3, nfc_tags: 2, users: 4, feedback_total: 10, scans_total: 300, scans_30d: 200, scans_qr: 220, scans_nfc: 80, google_by_status: { connected: 1, error: 1 }, scans_by_day: days, companies_by_month: [{ month: '2026-10', n: 1 }, { month: '2026-11', n: 2 }], top_companies: [{ company_id: C1, name: 'Café La Esquina', scans: 120 }] };

const rpc = {
  my_account_state: () => [state.role === 'EMPRESA' ? { role: 'EMPRESA', status: 'active', company_id: C1, company_name: 'Café La Esquina', company_status: 'active' } : { role: 'ADMINISTRADOR_GENERAL', status: 'active', company_id: null, company_name: null, company_status: null }],
  admin_dashboard_stats: () => adminStats,
  company_dashboard_stats: () => companyStats,
  get_feedback_form: () => [{ company_name: 'Café La Esquina', logo_url: null, primary_color: '#4f46e5', review_url: 'https://g.page/r/ABC/review' }],
  submit_feedback: () => 'new-id',
};
const fns = {
  'admin-users': (b) => (b.action === 'list' ? { users: [{ user_id: 'U2', company_id: C1, company_name: 'Café La Esquina', email: 'gerente@esquina.test', status: 'active', last_sign_in_at: now, accepted: true, created_at: now }] } : { user_id: 'U9', email: b.email, action_link: 'https://x.supabase.co/auth/v1/verify?token=abc', email_sent: false }),
  'admin-status': () => ({ supabase_url: 'x', deepseek: { configured: false, model: 'deepseek-flash' }, embeddings: { configured: false, provider: 'Google Gemini', model: 'gemini-embedding-2', dimensions: 768, dimensions_ok: true }, google: { configured: false, client_id: false, client_secret: false, token_key: false, redirect_uri: 'https://x.supabase.co/functions/v1/google-oauth' }, app_url: null }),
  'google-oauth': (b) => (b.action === 'config' ? { configured: false, redirect_uri: 'https://x/functions/v1/google-oauth' } : { error: 'no' }),
  chat: (b) => (b.action === 'status' ? { feedback: 3, feedback_pending: 3, documents: 0, documents_pending: 0, vectors: 0, model: 'gemini-embedding-2@768', chat_model: 'deepseek-flash', embeddings_configured: false, chat_configured: false } : { __status: 503, error: 'Falta configurar DEEPSEEK_API_KEY en los secretos de Supabase.', code: 'config' }),
};

function filterRows(rows, params) {
  let out = rows;
  for (const [k, v] of params) {
    if (['select', 'order', 'limit', 'offset'].includes(k)) continue;
    const m = /^eq\.(.*)$/.exec(v);
    if (m) out = out.filter((r) => String(r[k]) === m[1]);
  }
  return out;
}

export function start(port = 54399) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Expose-Headers': 'Content-Range', 'Content-Type': 'application/json' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      let json = {};
      try { json = body ? JSON.parse(body) : {}; } catch { /* sin cuerpo JSON */ }
      state.calls.push(`${req.method} ${url.pathname}${url.search.slice(0, 60)}`);
      const send = (code, data, extra = {}) => { res.writeHead(code, { ...cors, ...extra }); res.end(data === undefined ? '' : JSON.stringify(data)); };
      if (url.pathname === '/__role') { state.role = url.searchParams.get('r'); return send(200, { role: state.role }); }
      if (url.pathname === '/__calls') return send(200, state.calls);
      if (url.pathname === '/__writes') return send(200, state.writes);
      if (['POST', 'PATCH', 'DELETE'].includes(req.method) && url.pathname.startsWith('/rest/v1/') && !url.pathname.includes('/rpc/')) state.writes.push({ method: req.method, path: url.pathname, body: json });
      let m;
      if ((m = /^\/rest\/v1\/rpc\/(\w+)/.exec(url.pathname))) {
        const f = rpc[m[1]];
        return f ? send(200, f(json)) : send(404, { message: `rpc ${m[1]} no simulada` });
      }
      if ((m = /^\/rest\/v1\/(\w+)/.exec(url.pathname))) {
        const t = tables[m[1]];
        if (!t) return send(404, { message: `tabla ${m[1]} no simulada` });
        if (req.method === 'GET' || req.method === 'HEAD') {
          const rows = filterRows(t, url.searchParams);
          const total = rows.length;
          const hdr = { 'Content-Range': `${total ? `0-${total - 1}` : '*'}/${total}` };
          if (req.headers.accept?.includes('vnd.pgrst.object')) return rows.length ? send(200, rows[0], hdr) : send(406, { message: 'Sin filas' });
          return req.method === 'HEAD' ? send(200, undefined, hdr) : send(200, rows, hdr);
        }
        if (req.method === 'POST') return send(201, req.headers.prefer?.includes('return=representation') ? [json] : undefined);
        return send(req.headers.prefer?.includes('return=representation') ? 200 : 204, req.headers.prefer?.includes('return=representation') ? [{ ...t[0], ...json }] : undefined);
      }
      if ((m = /^\/functions\/v1\/([\w-]+)/.exec(url.pathname))) {
        const f = fns[m[1]];
        if (!f) return send(404, { error: 'función no simulada' });
        const out = f(json);
        return send(out.__status ?? 200, out);
      }
      send(404, { message: 'ruta no simulada' });
    });
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}
