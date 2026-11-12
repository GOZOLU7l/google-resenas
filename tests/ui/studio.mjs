// Pruebas de la Vista previa 3D (WebGL real): arranque sin datos, 5 productos, interacción, empresa, guardado y exportación.
// Usa un Supabase simulado (tests/ui/mock.mjs). Ejecutar:  npm run test:ui:3d
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from './mock.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(dirname(fileURLToPath(import.meta.url)), 'shots');
mkdirSync(OUT, { recursive: true });
const PORT = 3101;
const MOCK_PORT = 54398;
const APP = `http://localhost:${PORT}`;
const MOCK = `http://localhost:${MOCK_PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browserPath = [process.env.BROWSER_PATH, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome'].find((p) => p && existsSync(p));
if (!browserPath) { console.error('No se encontró Edge/Chrome. Define BROWSER_PATH.'); process.exit(2); }

const mock = await start(MOCK_PORT);
const vite = spawn(process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(PORT), '--strictPort'], { cwd: root, env: { ...process.env, VITE_SUPABASE_URL: MOCK, VITE_SUPABASE_ANON_KEY: 'anon-de-prueba' }, stdio: 'ignore' });
for (let i = 0; i < 80; i++) { try { if ((await fetch(APP)).ok) break; } catch { /* arrancando */ } await sleep(500); }
await fetch(`${APP}/index.tsx`).catch(() => null);
await sleep(4000);

const downloads = join(tmpdir(), `rt-studio-dl-${Date.now()}`);
mkdirSync(downloads, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: browserPath, headless: 'new', defaultViewport: { width: 1600, height: 1000 },
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
});
const errors = [];
const IGNORE = /tailwindcss|DevTools|favicon|fonts\.g|ERR_BLOCKED|net::ERR_(INTERNET|NAME|CONNECTION)|status of (404|406|502|503)|GPU stall|swiftshader|WebGL: INVALID|Automatic fallback/i;
let checks = 0, fails = 0;
const expect = (label, cond, detail = '') => { checks++; if (!cond) fails++; console.log(`${cond ? '✔' : '✘'} ${label}${!cond && detail ? '  → ' + String(detail).slice(0, 200) : ''}`); };

const page = await browser.newPage();
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error' && !IGNORE.test(m.text())) errors.push(`console.error: ${m.text().slice(0, 300)}`); });
await page.evaluateOnNewDocument(() => {
  const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '');
  const exp = Math.floor(Date.now() / 1000) + 3600;
  localStorage.setItem('sb-localhost-auth-token', JSON.stringify({ access_token: `${b64({ alg: 'HS256' })}.${b64({ sub: 'U1', exp })}.s`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: 'U1', aud: 'authenticated', email: 'admin@test.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } }));
});
const cdp = await page.createCDPSession();
await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });

const text = async () => (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').trim();
const click = async (sel) => { await page.evaluate((s) => document.querySelector(s)?.click(), sel); await sleep(500); };
const clickText = async (label, scope = '') => {
  await page.evaluate((label, scope) => {
    const els = [...document.querySelectorAll(scope ? `${scope} button` : 'button')].filter((e) => e.offsetParent !== null);
    const name = (e) => (e.innerText.trim() || e.title || e.getAttribute('aria-label') || '').toLowerCase();
    const l = label.toLowerCase();
    (els.find((e) => name(e).startsWith(l)) || els.find((e) => name(e).includes(l)))?.click();
  }, label, scope);
  await sleep(700);
};
/** Estadísticas de los píxeles del lienzo WebGL (media, desviación y huella): detectan lienzo vacío y cambios reales. */
const canvasStats = () => page.evaluate(() => {
  const c = document.querySelector('[data-testid=studio-viewer] canvas');
  if (!c) return null;
  const t = document.createElement('canvas');
  t.width = 160; t.height = 120;
  const x = t.getContext('2d');
  x.drawImage(c, 0, 0, 160, 120);
  const d = x.getImageData(0, 0, 160, 120).data;
  let s = 0, s2 = 0, n = 0, h = 0, colors = new Set();
  for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; s += l; s2 += l * l; n++; colors.add(((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4)); }
  for (let i = 0; i < d.length; i += 12) h = (h * 31 + d[i] + d[i + 1] * 3) | 0;
  const mean = s / n;
  return { mean: Math.round(mean), sd: Math.round(Math.sqrt(s2 / n - mean * mean)), hash: h, colors: colors.size, w: c.width, h: c.height };
});
const diff = (a, b) => !!a && !!b && a.hash !== b.hash;
const settle = async (ms = 2500) => { await sleep(ms); };
/** Espera (con renderizado por software todo es lento) a que el texto de la página cumpla una condición. */
const waitText = async (re, ms = 40000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (re.test(await text())) return true; await sleep(700); } return false; };

try {
  await page.goto(APP, { waitUntil: 'networkidle2' });
  await sleep(1200);
  await clickText('Vista previa 3D');
  await settle(5000);
  let t = await text();
  await page.screenshot({ path: join(OUT, '3d-01-inicio.png') });

  // ── 1. Arranque inmediato sin elegir nada ──
  expect('no muestra «Aún no hay carteles»', !/Aún no hay carteles para previsualizar/.test(t), t.slice(0, 200));
  expect('hay un visor WebGL (canvas) desde el primer momento', !!(await page.$('[data-testid=studio-viewer] canvas')));
  expect('muestra la insignia MODO DEMOSTRACIÓN', await page.$eval('[data-testid=demo-badge]', (e) => /DEMOSTRACI/.test(e.innerText)).catch(() => false));
  expect('hay tres secciones: producto/personalización, visor y propiedades/exportación', /1 · Producto/.test(t) && /Cara frontal/.test(t) && /Propiedades/.test(t) && /Exportar/.test(t) && /Información NFC/.test(t));
  const products = await page.$$eval('[data-testid=product-gallery] button', (b) => b.map((x) => x.innerText.trim()));
  expect('galería con los 5 productos pedidos', ['Placa acrílica', 'Soporte de mostrador', 'Tarjeta PVC', 'Cartel de pared', 'Placa de madera'].every((p) => products.includes(p)), products.join(' | '));
  const first = await canvasStats();
  expect('la escena 3D se dibuja (no está en blanco)', !!first && first.sd > 6 && first.colors > 12, JSON.stringify(first));
  expect('el QR es ilustrativo y está identificado como demostración', /QR ILUSTRATIVO/.test(t) || /DEMOSTRACI/.test(t));

  // ── 2. Cada producto cambia el modelo ──
  const seen = new Map();
  for (const [id, label] of [['acrylic', 'Placa acrílica'], ['stand', 'Soporte de mostrador'], ['card', 'Tarjeta PVC'], ['wall', 'Cartel de pared'], ['wood', 'Placa de madera']]) {
    await click(`[data-testid=product-${id}]`);
    await settle(4500);
    const s = await canvasStats();
    await page.screenshot({ path: join(OUT, `3d-02-${id}.png`) });
    const pressed = await page.$eval(`[data-testid=product-${id}]`, (e) => e.getAttribute('aria-pressed'));
    expect(`producto «${label}»: seleccionado y dibujado`, pressed === 'true' && !!s && s.sd > 6 && s.colors > 12, JSON.stringify(s));
    seen.set(id, s);
  }
  const hashes = new Set([...seen.values()].map((s) => s.hash));
  expect('los 5 productos producen imágenes 3D distintas', hashes.size === 5, [...seen.entries()].map(([k, v]) => `${k}:${v.hash}`).join(' '));

  // ── 3. Interacción: rotar 360°, zoom, caras, materiales, tamaños ──
  await click('[data-testid=product-acrylic]');
  await settle(4000);
  const base = await canvasStats();
  const box = await (await page.$('[data-testid=studio-viewer] canvas')).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 220, box.y + box.height / 2 + 30, { steps: 12 });
  await page.mouse.up();
  await sleep(1500);
  const rotated = await canvasStats();
  await page.screenshot({ path: join(OUT, '3d-03-rotado.png') });
  expect('arrastrar el ratón rota el modelo', diff(base, rotated));

  await click('[data-testid=zoom-in]'); await click('[data-testid=zoom-in]'); await sleep(1200);
  const zoomed = await canvasStats();
  expect('el zoom acerca el modelo', diff(rotated, zoomed));
  await clickText('Reiniciar'); await sleep(1500);

  await clickText('Cara trasera'); await settle(2500);
  const backS = await canvasStats();
  await page.screenshot({ path: join(OUT, '3d-04-trasera.png') });
  expect('la cara trasera se muestra (distinta del frente)', diff(base, backS));
  await clickText('Ambas caras'); await settle(3000);
  const both = await canvasStats();
  await page.screenshot({ path: join(OUT, '3d-05-ambas.png') });
  expect('«Ambas caras» muestra las dos a la vez', diff(backS, both) && diff(base, both));
  await clickText('Cara frontal'); await settle(2000);

  const beforeMat = await canvasStats();
  await page.evaluate(() => [...document.querySelectorAll('[data-testid=materials] button')][3].click());
  await settle(2500);
  const afterMat = await canvasStats();
  await page.screenshot({ path: join(OUT, '3d-06-material.png') });
  expect('cambiar el material (tinte) cambia el modelo', diff(beforeMat, afterMat));

  const w0 = await page.$eval('[data-testid=measures]', (e) => e.innerText);
  await page.evaluate(() => { const i = [...document.querySelectorAll('input[type=number]')].find((x) => x.closest('label')?.innerText.includes('Ancho')); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '160'); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); });
  await settle(2500);
  const w1 = await page.$eval('[data-testid=measures]', (e) => e.innerText);
  const sized = await canvasStats();
  expect('ajustar el ancho actualiza las medidas y el modelo', w0 !== w1 && /160/.test(w1) && diff(afterMat, sized), `${w0} → ${w1}`);
  await page.screenshot({ path: join(OUT, '3d-07-tamano.png') });

  for (const scene of ['Mostrador', 'Pared']) {
    const b = await canvasStats();
    await clickText(scene); await settle(2500);
    expect(`la escena «${scene}» cambia el entorno`, diff(b, await canvasStats()));
  }
  await page.screenshot({ path: join(OUT, '3d-08-pared.png') });

  // ── 4. Demostración: no se puede guardar como dato real ──
  await clickText('Guardar diseño'); await sleep(800);
  t = await text();
  expect('sin empresa NO guarda: avisa que la demostración no es información real', /Elige una empresa para guardar/.test(t));
  expect('no se escribió nada en la base durante la demostración', !(await (await fetch(`${MOCK}/__writes`)).json()).some((w) => /qr_codes/.test(w.path)));

  // ── 5. Empresa: carga nombre, logotipo, enlace y QR ──
  await page.select('select', '11111111-1111-1111-1111-111111111111').catch(() => null);
  const selects = await page.$$('select');
  for (const s of selects) {
    const opts = await s.evaluate((el) => [...el.options].map((o) => o.value));
    if (opts.includes('11111111-1111-1111-1111-111111111111')) { await s.select('11111111-1111-1111-1111-111111111111'); break; }
  }
  await waitText(/Enlace de reseñas cargado/);
  await settle(2500);
  t = await text();
  await page.screenshot({ path: join(OUT, '3d-09-empresa.png') });
  expect('al elegir la empresa desaparece la insignia de demostración', !(await page.$('[data-testid=demo-badge]')));
  expect('carga el nombre de la empresa', /Café La Esquina/.test(t));
  expect('carga el enlace de reseñas (URL de seguimiento NFC)', /functions\/v1\/go\/abc123def4\?s=nfc/.test(t), t.slice(t.indexOf('Información NFC'), t.indexOf('Información NFC') + 300));
  expect('muestra el QR real de la empresa (sin marcas de demostración)', !/QR ILUSTRATIVO/.test(t));
  expect('lista los diseños guardados de la empresa', await page.evaluate(() => [...document.querySelectorAll('select')].some((s) => [...s.options].some((o) => /Cartel mostrador A6/.test(o.text)))));

  // ── 6. Guardar en Supabase ──
  await clickText('Guardar diseño'); await sleep(1500);
  t = await text();
  const writes = await (await fetch(`${MOCK}/__writes`)).json();
  const w = writes.filter((x) => /qr_codes/.test(x.path)).pop();
  const row = Array.isArray(w?.body) ? w.body[0] : w?.body;
  expect('«Guardar diseño» escribe en qr_codes de la empresa', !!row && row.company_id === '11111111-1111-1111-1111-111111111111', JSON.stringify(writes).slice(0, 200));
  expect('guarda el modelo, dimensiones y materiales del producto', !!row?.design_data?.product && row.design_data.product.model && row.design_data.width > 0 && !!row.design_data.product.material && typeof row.design_data.product.thickness === 'number', JSON.stringify(row?.design_data?.product));
  expect('el QR guardado usa el enlace de seguimiento de la empresa', /functions\/v1\/go\/abc123def4/.test(row?.qr_content ?? ''), row?.qr_content);
  expect('confirma el guardado y lo sincroniza con «Carteles NFC + QR»', /Diseño guardado en «Carteles NFC \+ QR»/.test(t), t.slice(0, 300));

  // ── 7. Exportación ──
  for (const [id, ext] of [['export-svg', 'svg'], ['export-pdf', 'pdf'], ['export-3d', 'png']]) {
    await click(`[data-testid=${id}]`);
    for (let i = 0; i < 40 && !readdirSync(downloads).some((f) => f.endsWith(`.${ext}`)); i++) await sleep(500);
  }
  const files = readdirSync(downloads);
  const read = (ext) => { const f = files.find((x) => x.endsWith(`.${ext}`)); return f ? readFileSync(join(downloads, f)) : null; };
  const svg = read('svg'), pdf = read('pdf'), png = read('png');
  expect('exporta el arte plano en SVG', !!svg && svg.toString('utf8', 0, 400).includes('<svg'), files.join(','));
  expect('exporta el arte plano en PDF', !!pdf && pdf.toString('latin1', 0, 5) === '%PDF-', files.join(','));
  expect('exporta la imagen PNG del modelo 3D', !!png && png.subarray(0, 4).toString('hex') === '89504e47' && png.length > 5000, `${png?.length} bytes`);

  // ── 8. Sincronización con «Carteles NFC + QR» y reapertura ──
  await clickText('Carteles NFC + QR'); await sleep(1500);
  t = await text();
  expect('«Carteles NFC + QR» ofrece abrir cada cartel en Vista 3D', /Vista 3D/.test(t));
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.dataset.testid?.startsWith('preview3d-'))?.click());
  await waitText(/Abrir en el editor 2D/);
  await settle(2500);
  t = await text();
  await page.screenshot({ path: join(OUT, '3d-10-reabrir.png') });
  expect('al abrir un cartel guardado se carga su empresa y su diseño', /Café La Esquina/.test(t) && !(await page.$('[data-testid=demo-badge]')));
  expect('el diseño reabierto se puede editar de nuevo (botón de editor 2D)', /Abrir en el editor 2D/.test(t) && /Guardar como copia nueva/.test(t));
  const reopened = await canvasStats();
  expect('el modelo reabierto se dibuja', !!reopened && reopened.sd > 6, JSON.stringify(reopened));

  // ── 9. Dentro del taller de la empresa ──
  await clickText('Gestión de empresas'); await sleep(800);
  await clickText('Café La Esquina'); await sleep(900);
  await clickText('Abrir editor de carteles', 'main'); await sleep(1800);
  await clickText('Vista previa 3D'); await waitText(/1 · Producto/);
  await settle(3000);
  t = await text();
  await page.screenshot({ path: join(OUT, '3d-11-taller.png') });
  expect('la Vista previa 3D también funciona dentro del taller de la empresa', !!(await page.$('[data-testid=studio-viewer] canvas')) && /1 · Producto/.test(t) && /Propiedades/.test(t), t.slice(0, 200));
  const ws = await canvasStats();
  expect('el taller dibuja el modelo 3D', !!ws && ws.sd > 6, JSON.stringify(ws));
} catch (e) {
  fails++;
  console.log('✘ EXCEPCIÓN:', e.message);
  await page.screenshot({ path: join(OUT, '3d-error.png') }).catch(() => null);
}

console.log('\nErrores de consola/ejecución:', errors.length ? '' : 'ninguno');
for (const e of [...new Set(errors)]) console.log(' •', e);
console.log(`\n${checks - fails}/${checks} comprobaciones correctas`);
await browser.close();
vite.kill();
mock.close();
rmSync(downloads, { recursive: true, force: true });
void statSync;
process.exit(fails || errors.length ? 1 : 0);
