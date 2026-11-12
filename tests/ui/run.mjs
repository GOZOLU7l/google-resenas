// Recorrido automatizado de la interfaz (administrador, empresa, formulario público y móvil).
// Levanta su propio servidor de la app apuntando a un Supabase SIMULADO (tests/ui/mock.mjs): no toca tu proyecto real.
// Requisito: Microsoft Edge o Google Chrome instalado (o define BROWSER_PATH).  Ejecutar:  npm run test:ui
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from './mock.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(dirname(fileURLToPath(import.meta.url)), 'shots');
mkdirSync(OUT, { recursive: true });
const PORT = 3100;
const MOCK_PORT = 54399;
const APP = `http://localhost:${PORT}`;
const MOCK = `http://localhost:${MOCK_PORT}`;

const browserPath = [process.env.BROWSER_PATH, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p));
if (!browserPath) { console.error('No se encontró Edge/Chrome. Define BROWSER_PATH.'); process.exit(2); }

const mock = await start(MOCK_PORT);
const vite = spawn(process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(PORT), '--strictPort'], {
  cwd: root, env: { ...process.env, VITE_SUPABASE_URL: MOCK, VITE_SUPABASE_ANON_KEY: 'anon-de-prueba' }, stdio: 'ignore',
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 80; i++) { try { if ((await fetch(APP)).ok) break; } catch { /* aún arrancando */ } await sleep(500); }
await fetch(`${APP}/index.tsx`).catch(() => null); // calienta Vite
await sleep(4000);

const browser = await puppeteer.launch({ executablePath: browserPath, headless: 'new', args: ['--no-sandbox', '--disable-gpu'], defaultViewport: { width: 1280, height: 860 } });
const errors = [];
const IGNORE = /tailwindcss|DevTools|favicon|fonts\.g|ERR_BLOCKED|net::ERR_(INTERNET|NAME|CONNECTION)|status of (404|406|502|503)/i;

async function newPage(role, { session = true, viewport } = {}) {
  await fetch(`${MOCK}/__role?r=${role}`);
  const page = await browser.newPage();
  if (viewport) await page.setViewport(viewport);
  page.on('pageerror', (e) => errors.push(`[${role}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !IGNORE.test(m.text())) errors.push(`[${role}] console.error: ${m.text().slice(0, 300)}`); });
  if (session) {
    await page.evaluateOnNewDocument(() => {
      const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '');
      const exp = Math.floor(Date.now() / 1000) + 3600;
      const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'U1', role: 'authenticated', exp })}.sig`;
      localStorage.setItem('sb-localhost-auth-token', JSON.stringify({ access_token: token, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: 'U1', aud: 'authenticated', email: 'admin@test.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } }));
    });
  }
  return page;
}
const text = async (page) => (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').trim();
const clickText = async (page, label, scope = '') => {
  await page.evaluate((label, scope) => {
    const els = [...document.querySelectorAll(scope ? `${scope} button` : 'button')].filter((e) => e.offsetParent !== null);
    // Algunos botones (menú del editor) solo muestran un icono: se identifican por su título.
    const name = (e) => (e.innerText.trim() || e.title || e.getAttribute('aria-label') || '').toLowerCase();
    const l = label.toLowerCase();
    const el = els.find((e) => name(e).startsWith(l)) || els.find((e) => name(e).includes(l));
    el?.click();
  }, label, scope);
  await sleep(700);
};
let checks = 0, fails = 0;
const expect = (label, cond, detail = '') => { checks++; if (!cond) fails++; console.log(`${cond ? '✔' : '✘'} ${label}${!cond && detail ? '  → ' + detail.slice(0, 160) : ''}`); };
const overflowOf = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

try {
  // ── Sin sesión ──
  let page = await newPage('ADMINISTRADOR_GENERAL', { session: false });
  await page.goto(APP, { waitUntil: 'networkidle2' }); await sleep(800);
  expect('sin sesión: pantalla de inicio de sesión', /Iniciar sesión/.test(await text(page)) && /¿Olvidaste tu contraseña\?/.test(await text(page)));
  await clickText(page, '¿Olvidaste');
  expect('recuperación de contraseña disponible', /Recuperar contraseña/.test(await text(page)));
  await page.close();

  // ── Formulario público de comentarios ──
  page = await newPage('EMPRESA', { session: false });
  await page.goto(`${APP}/?f=abc123def4`, { waitUntil: 'networkidle2' }); await sleep(800);
  let t = await text(page);
  expect('formulario público: empresa, consentimiento y aviso de que no publica en Google', /Café La Esquina/.test(t) && /Acepto que/.test(t) && /no publica nada en Google/i.test(t), t);
  expect('formulario: enviar deshabilitado sin puntuación ni consentimiento', await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Enviar comentario/.test(b.innerText))?.disabled) === true);
  await page.evaluate(() => document.querySelector('button[aria-label="4 estrellas"]').click());
  await page.evaluate(() => document.querySelector('input[type=checkbox]').click());
  await sleep(200);
  await clickText(page, 'Enviar comentario'); await sleep(600);
  t = await text(page);
  expect('formulario: tras enviar agradece y ofrece Google como opción', /Gracias por tu opinión/.test(t) && /Abrir reseñas de Google/.test(t));
  await page.screenshot({ path: join(OUT, 'public-done.png') });
  await page.close();

  // ── Administrador ──
  page = await newPage('ADMINISTRADOR_GENERAL');
  await page.goto(APP, { waitUntil: 'networkidle2' }); await sleep(1200);
  t = await text(page);
  expect('admin: dashboard general con KPIs', /Dashboard general/.test(t) && /Empresas registradas/.test(t) && /Aperturas/.test(t), t);
  await page.screenshot({ path: join(OUT, 'admin-dashboard.png') });
  for (const [label, re] of [['Gestión de empresas', /Café La Esquina/], ['Enlaces de reseñas', /abc123def4|apertura/], ['Carteles NFC', /Gestión de carteles[\s\S]*Cartel mostrador A6/], ['Vista previa 3D', /Vista previa 3D[\s\S]*1 · Producto[\s\S]*Placa acrílica[\s\S]*Soporte de mostrador[\s\S]*Tarjeta PVC[\s\S]*Cartel de pared[\s\S]*Placa de madera[\s\S]*Información NFC/], ['Gestión de usuarios', /gerente@esquina\.test/], ['Estadísticas', /Estadísticas de la plataforma/], ['Integraciones', /Configuración de integraciones[\s\S]*Pendiente/], ['Auditoría', /Auditoría del sistema/]]) {
    await clickText(page, label); await sleep(500);
    t = await text(page);
    expect(`admin: sección «${label}»`, re.test(t), t.slice(0, 200));
  }
  // La vista previa 3D del administrador: el cambio de material debe responder y no exponer un botón muerto al editor.
  await clickText(page, 'Vista previa 3D'); await sleep(900);
  await clickText(page, 'Soporte de mostrador', 'main'); await sleep(600);
  t = await text(page);
  expect('admin: vista previa 3D cambia de material y no muestra «Volver al editor»', /Atril en «L»/.test(t) && !/Volver al editor/.test(t), t.slice(0, 200));
  await page.screenshot({ path: join(OUT, 'admin-preview3d.png') });
  await clickText(page, 'Gestión de empresas'); await sleep(500);
  await clickText(page, 'Café La Esquina'); await sleep(900);
  t = await text(page);
  expect('admin: ficha de la empresa con sus pestañas', /Información/.test(t) && /Reseñas de Google/.test(t) && /Usuarios y accesos/.test(t) && /Nombre comercial/.test(t), t.slice(0, 200));
  for (const [label, re] of [['Reseñas de Google', /Ubicaciones y enlaces[\s\S]*URL del QR[\s\S]*URL del NFC/], ['Carteles NFC + QR', /Aún no hay carteles|Editar/], ['Usuarios y accesos', /Invitar a un usuario/], ['Comentarios', /Distribución de puntuaciones[\s\S]*Excelente café/], ['Asistente IA', /Chat[\s\S]*Análisis inteligente[\s\S]*Base de conocimiento/]]) {
    await clickText(page, label, 'main'); await sleep(900);
    t = await text(page);
    expect(`admin: pestaña «${label}»`, re.test(t), t.slice(0, 240));
  }
  await clickText(page, 'Base de conocimiento', 'main'); await sleep(900);
  t = await text(page);
  expect('admin: base vectorial muestra su estado y avisa si falta configurar la IA', /Base de datos vectorial/.test(t) && /Integración de IA incompleta/.test(t));
  await clickText(page, 'Chat', 'main'); await sleep(500);
  await page.type('input[aria-label="Pregunta"]', '¿Cuáles son las quejas?'); await page.keyboard.press('Enter'); await sleep(1500);
  expect('admin: chat sin DeepSeek configurado muestra un aviso claro (no se rompe)', /Falta configurar la inteligencia artificial/.test(await text(page)), (await text(page)).slice(-300));

  await clickText(page, 'Reseñas de Google', 'main'); await sleep(500);
  await clickText(page, 'Crear cartel', 'main'); await sleep(1800);
  expect('admin: «Crear cartel» abre el taller en Plantillas', /Plantillas/.test(await text(page)));
  const picked = await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /Usar|Elegir|Seleccionar|Crear/i.test(x.innerText) && x.offsetParent); if (b) { b.click(); return true; } return false; });
  await sleep(1800);
  expect('taller: se crea un diseño desde una plantilla', picked);
  const calls = await (await fetch(`${MOCK}/__calls`)).json();
  expect('taller: el diseño se guarda en qr_codes', calls.some((c) => c.startsWith('POST /rest/v1/qr_codes')), calls.filter((c) => /qr_codes/.test(c)).join(' | '));
  for (const [label, re] of [['Generador QR', /Generador de códigos QR[\s\S]*functions\/v1\/go\/abc123def4/], ['Configuración NFC', /NFC[\s\S]*(NDEF|etiqueta)/i], ['Vista previa 3D', /Vista previa|3D/], ['Exportar e imprimir', /Exportar[\s\S]*(PDF|PNG)/], ['Historial de diseños', /Historial de diseños/], ['Panel principal', /Mi negocio/]]) {
    await clickText(page, label); await sleep(1200);
    t = await text(page);
    expect(`taller: pantalla «${label}» con su contenido`, re.test(t), t.slice(0, 200));
  }
  await page.close();

  // ── Empresa ──
  page = await newPage('EMPRESA');
  await page.goto(APP, { waitUntil: 'networkidle2' }); await sleep(1300);
  t = await text(page);
  expect('empresa: dashboard con su nombre y estado de Google', /Café La Esquina/.test(t) && /Conexión con Google/.test(t) && /Sin conectar/.test(t), t.slice(0, 240));
  expect('empresa: NO ve menús de administrador', !/Gestión de empresas|Auditoría|Integraciones/.test(t));
  expect('empresa: alerta por comentarios negativos recientes', /1-2 estrellas en los últimos 7 días/.test(t));
  for (const [label, re] of [['Mis reseñas', /Integración con Google pendiente/], ['Historial y puntuaciones', /Formulario para recoger comentarios propios[\s\S]*Excelente café/], ['Estadísticas', /Aperturas del enlace/], ['Mis carteles', /Cartel mostrador A6[\s\S]*PNG[\s\S]*SVG[\s\S]*PDF/], ['Asistente inteligente', /Chat/], ['Reportes', /Descargar PDF/], ['Configuración', /Mi cuenta/]]) {
    await clickText(page, label); await sleep(900);
    t = await text(page);
    expect(`empresa: sección «${label}»`, re.test(t), t.slice(0, 240));
  }
  await clickText(page, 'Reportes'); await sleep(500);
  await clickText(page, 'Descargar Excel'); await sleep(1800);
  expect('empresa: el reporte Excel se genera', /Reporte generado|sin el análisis/.test(await text(page)), (await text(page)).slice(-200));
  await page.close();

  // ── Móvil ──
  const mobile = { width: 390, height: 800, isMobile: true, hasTouch: true };
  page = await newPage('EMPRESA', { viewport: mobile });
  await page.goto(APP, { waitUntil: 'networkidle2' }); await sleep(1300);
  expect('móvil: empresa sin desplazamiento horizontal (dashboard)', (await overflowOf(page)) <= 1, `exceso ${await overflowOf(page)}px`);
  await clickText(page, 'Historial'); await sleep(900);
  expect('móvil: empresa sin desplazamiento horizontal (historial)', (await overflowOf(page)) <= 1, `exceso ${await overflowOf(page)}px`);
  await page.close();
  page = await newPage('ADMINISTRADOR_GENERAL', { viewport: mobile });
  await page.goto(APP, { waitUntil: 'networkidle2' }); await sleep(1300);
  expect('móvil: administrador sin desplazamiento horizontal', (await overflowOf(page)) <= 1, `exceso ${await overflowOf(page)}px`);
  await page.close();
} catch (e) {
  fails++;
  console.log('✘ EXCEPCIÓN del recorrido:', e.message);
}

console.log('\nErrores de consola/ejecución:', errors.length ? '' : 'ninguno');
for (const e of [...new Set(errors)]) console.log(' •', e);
console.log(`\n${checks - fails}/${checks} comprobaciones correctas`);
await browser.close();
vite.kill();
mock.close();
process.exit(fails || errors.length ? 1 : 0);
