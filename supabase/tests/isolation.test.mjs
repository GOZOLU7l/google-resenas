// Pruebas automatizadas de aislamiento multiempresa (RLS, funciones y triggers).
// Aplica TODAS las migraciones en orden sobre un Postgres embebido (PGlite + pgvector), simulando lo mínimo de Supabase.
// Ejecutar:  npm run test:db
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite/vector';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const migrations = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
const db = new PGlite({ extensions: { vector } });

let failures = 0;
const ok = (label, cond, extra = '') => {
  console.log(`${cond ? '✔' : '✘'} ${label}${!cond && extra ? '  → ' + extra : ''}`);
  if (!cond) failures++;
};

// ── Entorno mínimo de Supabase ──
await db.exec(`
  create schema extensions; create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  grant usage on schema public, extensions, auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`);

const ADMIN = '00000000-0000-0000-0000-00000000000a';
const UA = '00000000-0000-0000-0000-0000000000a1';
const UB = '00000000-0000-0000-0000-0000000000b1';
const US = '00000000-0000-0000-0000-0000000000c1'; // usuario de empresa suspendida
const UX = '00000000-0000-0000-0000-0000000000d1'; // usuario suspendido de empresa activa

async function as(role, uid, sql, params = []) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role ${role};`);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec('reset role;');
  }
}
const rows = async (role, uid, sql, params) => (await as(role, uid, sql, params)).rows;
/** Pasa si la consulta falla (permiso/RLS) o no devuelve filas. */
async function blocked(label, role, uid, sql, params) {
  try {
    const r = await as(role, uid, sql, params);
    ok(label, r.rows.length === 0, `devolvió ${r.rows.length} fila(s)`);
  } catch (e) {
    ok(label, true);
  }
}
async function mustFail(label, role, uid, sql, params) {
  try {
    const r = await as(role, uid, sql, params);
    // un UPDATE/DELETE bloqueado por RLS no falla: afecta 0 filas
    ok(label, (r.affectedRows ?? r.rows.length) === 0 && /^\s*(update|delete)/i.test(sql), 'la operación se ejecutó');
  } catch (e) {
    ok(label, true);
  }
}
const vec = (i) => '[' + Array.from({ length: 768 }, (_, k) => (k === i ? 1 : 0)).join(',') + ']';

// ── 1. Migraciones: v1 → v2 ──
await db.exec(`insert into auth.users values ('${ADMIN}', 'admin@gmail.coom'), ('${UA}', 'a@x.com'), ('${UB}', 'b@x.com'), ('${US}', 's@x.com'), ('${UX}', 'x@x.com');`);
for (const f of migrations) {
  if (f.startsWith('20261112')) {
    // Antes de v2 la base está en el esquema v1: se crea una empresa como la que ya existe en producción.
    await db.exec(`insert into public.companies (id, slug, name, type, google_link) values ('d625abdd-56cd-4e6d-951b-3a82889ea8b0', 'org-ia', 'cafetería', 'hotel', '');`);
  }
  try {
    await db.exec(readFileSync(join(dir, f), 'utf8'));
    ok(`migración ${f}`, true);
  } catch (e) {
    ok(`migración ${f}`, false, e.message);
    process.exit(1);
  }
}
const mig = (await db.query(`select (select business_name from companies where id = 'd625abdd-56cd-4e6d-951b-3a82889ea8b0') n, (select role from profiles where user_id = '${ADMIN}') r`)).rows[0];
ok('v1→v2 conserva la empresa existente', mig.n === 'cafetería');
ok('v1→v2 convierte al administrador en ADMINISTRADOR_GENERAL', mig.r === 'ADMINISTRADOR_GENERAL');

// ── 2. Datos de prueba ──
await db.exec(`
  insert into profiles (user_id, role, email) values ('${UA}','EMPRESA','a@x.com'), ('${UB}','EMPRESA','b@x.com'), ('${US}','EMPRESA','s@x.com');
  insert into profiles (user_id, role, email, status) values ('${UX}','EMPRESA','x@x.com','suspended');
`);
const ins = async (sql) => (await as('authenticated', ADMIN, sql)).rows[0];
const A = (await ins(`insert into companies (business_name, review_url) values ('Café A', 'https://g.page/r/AAA/review') returning id`)).id;
const B = (await ins(`insert into companies (business_name, review_url) values ('Ferre B', 'https://g.page/r/BBB/review') returning id`)).id;
const S = (await ins(`insert into companies (business_name) values ('Suspendida S') returning id`)).id;
ok('el administrador crea empresas', !!A && !!B && !!S);
ok('al crear con enlace se genera ubicación y enlace de redirección', (await db.query(`select count(*)::int n from review_links where company_id in ('${A}','${B}')`)).rows[0].n === 2);
await db.exec(`
  insert into company_users (company_id, user_id) values ('${A}','${UA}'), ('${B}','${UB}'), ('${S}','${US}'), ('${A}','${UX}');
  update companies set status = 'suspended' where id = '${S}';
`);
const linkA = (await db.query(`select id, slug, location_id from review_links where company_id = '${A}'`)).rows[0];
const linkB = (await db.query(`select id, slug, location_id from review_links where company_id = '${B}'`)).rows[0];
await db.exec(`
  insert into qr_codes (id, company_id, review_link_id, name, design_data) values ('pA','${A}','${linkA.id}','Cartel A','{}'), ('pB','${B}','${linkB.id}','Cartel B','{}');
  insert into nfc_tags (company_id, review_link_id, tag_identifier) values ('${A}','${linkA.id}','04:AA'), ('${B}','${linkB.id}','04:BB');
  insert into scan_events (company_id, review_link_id, event_type) values ('${A}','${linkA.id}','qr'), ('${A}','${linkA.id}','nfc'), ('${B}','${linkB.id}','qr');
  insert into google_connections (company_id, connection_status) values ('${A}','connected'), ('${B}','connected');
  insert into google_review_cache (company_id, location_id, google_review_id, rating, comment) values ('${A}','${linkA.location_id}','gA',5,'Google A'), ('${B}','${linkB.location_id}','gB',1,'Google B');
  insert into google_location_summary (location_id, company_id, average_rating, total_reviews) values ('${linkA.location_id}','${A}',4.5,10), ('${linkB.location_id}','${B}',3.1,7);
  insert into first_party_feedback (id, company_id, rating, comment) values
    ('10000000-0000-0000-0000-00000000000a','${A}',5,'Excelente café'), ('10000000-0000-0000-0000-00000000000b','${B}',1,'Mala atención en B');
  insert into company_documents (id, company_id, title, content) values ('20000000-0000-0000-0000-00000000000a','${A}','Menú A','Menú de A'), ('20000000-0000-0000-0000-00000000000b','${B}','Menú B','Menú de B');
  insert into review_embeddings (company_id, feedback_id, content, embedding, model_name) values
    ('${A}','10000000-0000-0000-0000-00000000000a','Excelente café','${vec(0)}','test'),
    ('${B}','10000000-0000-0000-0000-00000000000b','Mala atención en B','${vec(0)}','test');
  insert into chat_sessions (id, company_id, user_id) values ('30000000-0000-0000-0000-00000000000a','${A}','${UA}'), ('30000000-0000-0000-0000-00000000000b','${B}','${UB}');
  insert into chat_messages (session_id, company_id, role, content) values ('30000000-0000-0000-0000-00000000000a','${A}','user','hola A'), ('30000000-0000-0000-0000-00000000000b','${B}','user','hola B');
`);

// ── 3. Aislamiento: la empresa A solo ve lo suyo ──
const only = async (label, table, expectedCompany, expectedCount = 1, col = 'company_id') => {
  const r = await rows('authenticated', UA, `select ${col} from ${table}`);
  ok(label, r.length === expectedCount && r.every((x) => x[col] === expectedCompany), `filas: ${JSON.stringify(r)}`);
};
await only('A ve solo su empresa', 'companies', A, 1, 'id');
await only('A ve solo sus ubicaciones', 'company_locations', A);
await only('A ve solo sus enlaces de reseñas', 'review_links', A);
await only('A ve solo sus carteles', 'qr_codes', A);
await only('A ve solo sus etiquetas NFC', 'nfc_tags', A);
await only('A ve solo sus escaneos', 'scan_events', A, 2);
await only('A ve solo su conexión de Google', 'google_connections', A);
await only('A ve solo su caché de Google', 'google_review_cache', A);
await only('A ve solo su resumen de Google', 'google_location_summary', A);
await only('A ve solo sus comentarios', 'first_party_feedback', A);
await only('A ve solo sus documentos', 'company_documents', A);
await only('A ve solo sus vectores', 'review_embeddings', A);
await only('A ve solo sus conversaciones', 'chat_sessions', A);
await only('A ve solo sus mensajes de chat', 'chat_messages', A);
await blocked('A no lee la tabla de auditoría', 'authenticated', UA, `select * from audit_logs`);
await blocked('A no lee perfiles ajenos', 'authenticated', UA, `select * from profiles where user_id = '${UB}'`);
await blocked('A no lee usuarios de otras empresas', 'authenticated', UA, `select * from company_users where company_id = '${B}'`);
await blocked('A no accede a los tokens OAuth', 'authenticated', UA, `select * from private.google_tokens`);
await blocked('A no puede leer tokens vía función', 'authenticated', UA, `select public.get_google_token('${A}')`);

// ── 4. Aislamiento: escrituras ──
await mustFail('A no crea comentarios manuales en B', 'authenticated', UA, `insert into first_party_feedback (company_id, rating, source) values ('${B}', 5, 'manual')`);
await mustFail('A no crea documentos en B', 'authenticated', UA, `insert into company_documents (company_id, title, content) values ('${B}', 'x', 'y')`);
await mustFail('A no modifica documentos de B', 'authenticated', UA, `update company_documents set title = 'hack' where company_id = '${B}'`);
await mustFail('A no borra comentarios de B', 'authenticated', UA, `delete from first_party_feedback where company_id = '${B}'`);
await mustFail('A no modifica la empresa B', 'authenticated', UA, `update companies set business_name = 'hack' where id = '${B}'`);
await mustFail('A no crea empresas', 'authenticated', UA, `insert into companies (business_name) values ('x')`);
await mustFail('A no crea enlaces', 'authenticated', UA, `insert into review_links (company_id, destination_url) values ('${A}', 'https://evil.example')`);
await mustFail('A no crea carteles', 'authenticated', UA, `insert into qr_codes (id, company_id, design_data) values ('zz','${A}','{}')`);
await mustFail('A no falsifica escaneos', 'authenticated', UA, `insert into scan_events (company_id, event_type) values ('${A}', 'qr')`);
await mustFail('A no escribe vectores', 'authenticated', UA, `insert into review_embeddings (company_id, document_id, content, embedding, model_name) values ('${A}','20000000-0000-0000-0000-00000000000a','x','${vec(1)}','t')`);
await mustFail('A no escribe en la caché de Google', 'authenticated', UA, `insert into google_review_cache (company_id, location_id, google_review_id, rating) values ('${A}','${linkA.location_id}','forged',5)`);
await mustFail('A no cambia su conexión de Google', 'authenticated', UA, `update google_connections set connection_status = 'error' where company_id = '${A}'`);
await mustFail('A no escribe mensajes en la conversación de B', 'authenticated', UA, `insert into chat_messages (session_id, company_id, role, content) values ('30000000-0000-0000-0000-00000000000b','${B}','user','x')`);
await mustFail('A no crea conversaciones en B', 'authenticated', UA, `insert into chat_sessions (company_id, user_id) values ('${B}','${UA}')`);
await as('authenticated', UA, `update companies set status = 'suspended', tax_id = 'X', phone = '555' where id = '${A}'`);
const cA = (await db.query(`select status, tax_id, phone from companies where id = '${A}'`)).rows[0];
ok('A puede editar su teléfono', cA.phone === '555');
ok('A no puede cambiar su estado ni su dato fiscal', cA.status === 'active' && cA.tax_id === null, JSON.stringify(cA));

// ── 5. Búsqueda vectorial ──
const mA = await rows('authenticated', UA, `select content from match_review_embeddings('${A}', '${vec(0)}', 10)`);
ok('búsqueda vectorial de A devuelve solo vectores de A', mA.length === 1 && mA[0].content === 'Excelente café');
const mAB = await rows('authenticated', UA, `select content from match_review_embeddings('${B}', '${vec(0)}', 10)`);
ok('A no obtiene vectores de B ni indicando el id de B', mAB.length === 0);
const mAdmin = await rows('authenticated', ADMIN, `select content from match_review_embeddings('${B}', '${vec(0)}', 10)`);
ok('el administrador consulta la empresa indicada', mAdmin.length === 1 && mAdmin[0].content === 'Mala atención en B');
await blocked('anónimo no consulta vectores', 'anon', null, `select * from match_review_embeddings('${A}', '${vec(0)}', 10)`);
try {
  await db.query(`insert into review_embeddings (company_id, feedback_id, content, embedding, model_name) values ('${A}','10000000-0000-0000-0000-00000000000b','x','${vec(2)}','t')`);
  ok('un vector no puede asociarse a la fuente de otra empresa', false);
} catch (e) {
  ok('un vector no puede asociarse a la fuente de otra empresa', /no pertenece/.test(e.message));
}

// ── 6. Vectores: actualización y eliminación ──
const count = async (w) => (await db.query(`select count(*)::int n from review_embeddings where ${w}`)).rows[0].n;
await db.exec(`update first_party_feedback set indexed_at = now() where id = '10000000-0000-0000-0000-00000000000a'`);
ok('indexar no borra el vector', (await count(`feedback_id = '10000000-0000-0000-0000-00000000000a'`)) === 1);
await db.exec(`update first_party_feedback set comment = 'Café excelente (editado)' where id = '10000000-0000-0000-0000-00000000000a'`);
ok('editar un comentario elimina sus vectores', (await count(`feedback_id = '10000000-0000-0000-0000-00000000000a'`)) === 0);
ok('…y lo marca pendiente de reindexar', (await db.query(`select indexed_at is null as p from first_party_feedback where id = '10000000-0000-0000-0000-00000000000a'`)).rows[0].p);
await db.exec(`insert into review_embeddings (company_id, feedback_id, content, embedding, model_name) values ('${A}','10000000-0000-0000-0000-00000000000a','x','${vec(0)}','test'); update first_party_feedback set indexed_at = now() where id = '10000000-0000-0000-0000-00000000000a'`);
await db.exec(`update first_party_feedback set consent_status = 'revoked' where id = '10000000-0000-0000-0000-00000000000a'`);
ok('revocar el consentimiento elimina los vectores', (await count(`feedback_id = '10000000-0000-0000-0000-00000000000a'`)) === 0);
await db.exec(`insert into review_embeddings (company_id, document_id, content, embedding, model_name) values ('${A}','20000000-0000-0000-0000-00000000000a','x','${vec(0)}','test')`);
await db.exec(`update company_documents set content = 'nuevo' where id = '20000000-0000-0000-0000-00000000000a'`);
ok('editar un documento elimina sus vectores', (await count(`document_id = '20000000-0000-0000-0000-00000000000a'`)) === 0);
await db.exec(`insert into review_embeddings (company_id, document_id, content, embedding, model_name) values ('${B}','20000000-0000-0000-0000-00000000000b','x','${vec(0)}','test')`);
await db.exec(`delete from company_documents where id = '20000000-0000-0000-0000-00000000000b'`);
ok('borrar el documento elimina sus vectores', (await count(`document_id = '20000000-0000-0000-0000-00000000000b'`)) === 0);
await db.exec(`delete from first_party_feedback where id = '10000000-0000-0000-0000-00000000000b'`);
ok('borrar el comentario elimina sus vectores', (await count(`feedback_id = '10000000-0000-0000-0000-00000000000b'`)) === 0);

// ── 7. Cuentas suspendidas ──
await blocked('usuario de empresa suspendida no ve su empresa', 'authenticated', US, `select * from companies`);
await blocked('usuario de empresa suspendida no ve comentarios', 'authenticated', US, `select * from first_party_feedback`);
await blocked('usuario suspendido no ve datos de su empresa activa', 'authenticated', UX, `select * from first_party_feedback`);
const st = await rows('authenticated', US, `select * from my_account_state()`);
ok('my_account_state informa de la suspensión de la empresa', st[0]?.company_status === 'suspended');
const stX = await rows('authenticated', UX, `select * from my_account_state()`);
ok('my_account_state informa de la suspensión del usuario', stX[0]?.status === 'suspended');

// ── 8. Administrador ──
ok('el administrador ve todas las empresas', (await rows('authenticated', ADMIN, `select 1 from companies`)).length >= 4);
ok('el administrador lee la auditoría', (await rows('authenticated', ADMIN, `select * from audit_logs`)).length > 0);
await blocked('el administrador no lee el contenido de la caché de Google', 'authenticated', ADMIN, `select * from google_review_cache`);
const dashA = await rows('authenticated', ADMIN, `select admin_dashboard_stats() s`);
ok('estadísticas del administrador', dashA[0].s.companies_total >= 4 && dashA[0].s.scans_total === 3, JSON.stringify(dashA[0].s).slice(0, 200));
await blocked('una empresa no ejecuta las estadísticas de administrador', 'authenticated', UA, `select admin_dashboard_stats()`);
await blocked('A no ve las estadísticas de B', 'authenticated', UA, `select company_dashboard_stats('${B}')`);
const dsh = await rows('authenticated', UA, `select company_dashboard_stats('${A}') s`);
ok('estadísticas de A correctas', dsh[0].s.scans_total === 2 && dsh[0].s.scans_nfc === 1 && dsh[0].s.google.status === 'connected');

// ── 9. Público (clientes) ──
await blocked('anónimo no lee empresas', 'anon', null, `select * from companies`);
await blocked('anónimo no lee comentarios', 'anon', null, `select * from first_party_feedback`);
await blocked('anónimo no lee escaneos', 'anon', null, `select * from scan_events`);
await blocked('anónimo no lee enlaces', 'anon', null, `select * from review_links`);
const form = await rows('anon', null, `select * from get_feedback_form($1)`, [linkA.slug]);
ok('anónimo obtiene el formulario público', form.length === 1 && form[0].company_name === 'Café A' && form[0].review_url.startsWith('https://'));
const id1 = (await rows('anon', null, `select submit_feedback($1, 4, 'Muy bien', 'Ana', true) id`, [linkA.slug]))[0].id;
ok('anónimo envía comentario con consentimiento', !!id1);
for (const [label, sql, p] of [
  ['sin consentimiento', `select submit_feedback($1, 4, 'x', null, false)`, [linkA.slug]],
  ['puntuación inválida', `select submit_feedback($1, 9, 'x', null, true)`, [linkA.slug]],
  ['enlace inexistente', `select submit_feedback('no-existe', 5, 'x', null, true)`, []],
  ['empresa suspendida', `select submit_feedback($1, 5, 'x', null, true)`, [(await db.query(`select slug from review_links where company_id='${S}'`)).rows[0]?.slug ?? 'sin-enlace']],
]) {
  try { await as('anon', null, sql, p); ok(`anónimo rechazado: ${label}`, false); } catch { ok(`anónimo rechazado: ${label}`, true); }
}
await mustFail('anónimo no inserta comentarios directamente', 'anon', null, `insert into first_party_feedback (company_id, rating) values ('${A}', 5)`);
await db.exec(`update review_links set is_active = false where id = '${linkB.id}'`);
ok('enlace desactivado no ofrece formulario', (await rows('anon', null, `select * from get_feedback_form($1)`, [linkB.slug])).length === 0);

// ── 10. Caché de Google: máximo 30 días ──
try {
  await db.exec(`insert into google_review_cache (company_id, location_id, google_review_id, rating, expires_at) values ('${A}','${linkA.location_id}','long',5, now() + interval '90 days')`);
  ok('la caché de Google no admite más de 30 días', false);
} catch { ok('la caché de Google no admite más de 30 días', true); }
await db.exec(`insert into google_review_cache (company_id, location_id, google_review_id, rating, fetched_at, expires_at) values ('${A}','${linkA.location_id}','old',5, now() - interval '40 days', now() - interval '10 days')`);
ok('la caché caducada no es visible', (await rows('authenticated', UA, `select * from google_review_cache where google_review_id = 'old'`)).length === 0);
await db.exec(`select purge_expired_google_cache()`);
ok('la purga elimina la caché caducada', (await db.query(`select count(*)::int n from google_review_cache where google_review_id = 'old'`)).rows[0].n === 0);

// ── 11. Funciones restringidas al servidor ──
await blocked('anónimo no ejecuta funciones de tokens', 'anon', null, `select public.get_google_token('${A}')`);
const tok = await rows('service_role', null, `select public.store_google_token('${A}', 'cifrado') x`);
ok('service_role guarda tokens', tok.length === 1);
ok('service_role lee tokens', (await rows('service_role', null, `select public.get_google_token('${A}') t`))[0].t === 'cifrado');

// ── 12. Eliminación coherente ──
await db.exec(`delete from companies where id = '${A}'`);
const left = (await db.query(`select (select count(*) from review_links where company_id='${A}')::int l, (select count(*) from first_party_feedback where company_id='${A}')::int f, (select count(*) from review_embeddings where company_id='${A}')::int e, (select count(*) from private.google_tokens where company_id='${A}')::int t, (select count(*) from chat_messages where company_id='${A}')::int m`)).rows[0];
ok('borrar una empresa elimina todos sus datos (incluidos tokens y vectores)', Object.values(left).every((v) => v === 0), JSON.stringify(left));

console.log(failures ? `\n✘ ${failures} PRUEBA(S) FALLARON` : '\n✔ TODAS LAS PRUEBAS DE AISLAMIENTO PASARON');
process.exit(failures ? 1 : 0);
