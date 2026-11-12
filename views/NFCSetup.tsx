import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Nfc, Smartphone, ShieldCheck, Globe, AppWindow, CircleCheck, TriangleAlert, Loader2, Radio, ScanLine, Copy, Download, Lock, Apple, Info, X,
} from 'lucide-react';
import { useStore } from '../store';
import { analyzeReviewLink } from '../lib/link';
import { slugOfTracked, supabase, withSource } from '../lib/supabase';
import { detectNfcSupport, nfcErrorMessage, planNdefUrl, scanTag, toHex, writeUrlToTag, type TagReading } from '../lib/nfc';
import { qrToSVGString } from '../lib/qr';
import { qrPayload } from '../components/PosterSVG';
import { copyText, downloadBlob, slugify } from '../lib/utils';
import { Alert, Badge, Button, Card, LinkChecks, PageHeader, Segmented, SectionTitle, cx } from '../components/ui';

type WriteState = { s: 'idle' } | { s: 'waiting' } | { s: 'done'; locked: boolean } | { s: 'error'; msg: string };
type ReadState = { s: 'idle' } | { s: 'scanning' } | { s: 'read'; r: TagReading } | { s: 'error'; msg: string };

export default function NFCSetup() {
  const store = useStore();
  const { profile, current, toast, go } = store;
  const support = useMemo(() => detectNfcSupport(), []);
  const [source, setSource] = useState<'profile' | 'design'>(current?.link ? 'design' : 'profile');
  // La etiqueta NFC usa el mismo enlace de seguimiento pero con origen «nfc», para distinguir las aperturas por NFC de las del QR.
  const rawLink = withSource(source === 'design' && current ? current.link : profile.link, 'nfc');
  const analysis = useMemo(() => analyzeReviewLink(rawLink), [rawLink]);
  const url = analysis.level === 'valid' || analysis.level === 'warning' ? analysis.normalized : '';
  const plan = useMemo(() => (url ? planNdefUrl(url) : null), [url]);
  const designQR = current ? qrPayload(current).text : null;

  const [lock, setLock] = useState(false);
  const [lockConfirm, setLockConfirm] = useState(false);
  const [ws, setWs] = useState<WriteState>({ s: 'idle' });
  const [rs, setRs] = useState<ReadState>({ s: 'idle' });
  const abortW = useRef<AbortController | null>(null);
  const abortR = useRef<AbortController | null>(null);

  useEffect(() => () => {
    abortW.current?.abort();
    abortR.current?.abort();
  }, []);

  const write = async () => {
    if (!url) return;
    abortR.current?.abort();
    const ac = new AbortController();
    abortW.current = ac;
    setWs({ s: 'waiting' });
    const timer = setTimeout(() => ac.abort(), 45000);
    try {
      await writeUrlToTag(url, { signal: ac.signal, lock: lock && lockConfirm });
      setWs({ s: 'done', locked: lock && lockConfirm });
      // Registro de la etiqueta programada en la empresa (el identificador físico se puede completar luego).
      const slug = slugOfTracked(url);
      const link = store.links.find((l) => l.slug === slug) ?? store.activeLink;
      if (link) {
        const { error } = await supabase.from('nfc_tags').insert({ company_id: store.company.id, review_link_id: link.id, status: 'programmed' });
        if (error) toast(`La etiqueta se grabó, pero no se pudo registrar: ${error.message}`, 'warning');
      }
      toast('Etiqueta NFC grabada y registrada correctamente.');
      if ('vibrate' in navigator) navigator.vibrate?.(120);
    } catch (e) {
      setWs({ s: 'error', msg: (e as Error).name === 'AbortError' ? 'Tiempo agotado o cancelado. Vuelve a intentarlo acercando la etiqueta.' : nfcErrorMessage(e) });
    } finally {
      clearTimeout(timer);
    }
  };

  const read = async () => {
    abortW.current?.abort();
    const ac = new AbortController();
    abortR.current = ac;
    setRs({ s: 'scanning' });
    try {
      await scanTag({
        signal: ac.signal,
        onReading: (r) => {
          setRs({ s: 'read', r });
          ac.abort();
        },
        onError: (msg) => setRs({ s: 'error', msg }),
      });
    } catch (e) {
      setRs({ s: 'error', msg: nfcErrorMessage(e) });
    }
  };

  const here = typeof window !== 'undefined' ? window.location.href : '';
  const hereIsHttps = here.startsWith('https://') && support.topLevel;
  const hereQR = useMemo(() => {
    try {
      return hereIsHttps ? qrToSVGString(here, { fg: '#0f172a', bg: '#ffffff', ecl: 'M', moduleStyle: 'square', quietZone: 2 }, 160) : '';
    } catch {
      return '';
    }
  }, [here, hereIsHttps]);

  const chips = [
    { ok: support.apiAvailable, label: 'API Web NFC', Icon: Nfc },
    { ok: support.secureContext, label: 'Conexión HTTPS', Icon: ShieldCheck },
    { ok: support.topLevel, label: 'Pestaña propia', Icon: AppWindow },
    { ok: support.android, label: 'Android', Icon: Smartphone },
  ];

  return (
    <div>
      <PageHeader title="Configuración NFC" subtitle="Prepara el registro NDEF con tu enlace de reseñas y grábalo en etiquetas NFC directamente desde Chrome para Android, o con una app externa." />

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-6">
          {/* Compatibilidad */}
          <Card className="p-5">
            <SectionTitle
              icon={<Radio className="h-5 w-5" />}
              title="Compatibilidad de este dispositivo"
              right={support.canUse ? <Badge tone="green"><CircleCheck className="h-3 w-3" /> Listo para grabar</Badge> : <Badge tone="amber"><TriangleAlert className="h-3 w-3" /> Grabación no disponible aquí</Badge>}
            />
            <div className="mt-4 grid grid-cols-2 gap-2 2xl:grid-cols-4">
              {chips.map(({ ok, label, Icon }) => (
                <div key={label} className={cx('flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold', ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-slate-50 text-slate-500')}>
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{label}</span>
                  {ok ? <CircleCheck className="h-3.5 w-3.5 shrink-0" /> : <X className="h-3.5 w-3.5 shrink-0" />}
                </div>
              ))}
            </div>
            {!support.canUse && (
              <Alert tone="warning" className="mt-4" title="Por qué no se puede grabar desde aquí">
                <ul className="ml-4 list-disc space-y-0.5">
                  {support.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
                <p className="mt-2">Puedes preparar todo aquí y grabar la etiqueta con una app externa (instrucciones abajo) o abrir la app desplegada en Chrome para Android.</p>
              </Alert>
            )}
          </Card>

          {/* Enlace */}
          <Card className="p-5">
            <SectionTitle icon={<Globe className="h-5 w-5" />} title="Enlace que se grabará" subtitle="El QR y la etiqueta NFC deben llevar exactamente al mismo destino." />
            {current && (
              <Segmented
                className="mt-4"
                size="sm"
                value={source}
                onChange={setSource}
                options={[
                  { value: 'design', label: 'Enlace del diseño actual' },
                  { value: 'profile', label: 'Enlace de mi negocio' },
                ]}
              />
            )}
            <div className="mt-3 rounded-xl bg-slate-50 p-3 font-mono text-xs break-all text-slate-700">{rawLink || <span className="text-slate-400">Sin enlace todavía</span>}</div>
            <LinkChecks analysis={analysis} compact />
            {analysis.level === 'empty' && (
              <Button size="sm" className="mt-3" onClick={() => go('dashboard')}>
                Añadir enlace de reseñas
              </Button>
            )}
            {url && current && (
              <div className={cx('mt-3 flex items-start gap-2 rounded-xl p-3 text-xs', designQR === url ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800')}>
                {designQR === url ? <CircleCheck className="h-4 w-4 shrink-0" /> : <TriangleAlert className="h-4 w-4 shrink-0" />}
                {designQR === url
                  ? 'El QR de tu diseño actual apunta al mismo enlace. QR y NFC coinciden.'
                  : designQR
                    ? 'Atención: el QR de tu diseño actual apunta a un enlace distinto. Unifica ambos antes de imprimir.'
                    : 'Tu diseño actual aún no tiene un enlace válido para el QR.'}
              </div>
            )}
          </Card>

          {/* Registro NDEF */}
          {plan && (
            <Card className="p-5">
              <SectionTitle icon={<Info className="h-5 w-5" />} title="Registro NDEF preparado" subtitle="Registro URI (NFC Forum RTD «U») con compresión de prefijo." />
              <dl className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                {[
                  ['Tipo', 'URI · TNF 0x01'],
                  ['Prefijo', `0x${plan.prefixCode.toString(16).padStart(2, '0').toUpperCase()} ${plan.prefix ? `(${plan.prefix})` : '(ninguno)'}`],
                  ['Carga útil', `${plan.payloadBytes} bytes`],
                  ['Total con TLV', `${plan.tlvBytes} bytes`],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-slate-50 p-2.5">
                    <dt className="text-slate-400">{k}</dt>
                    <dd className="mt-0.5 font-semibold text-slate-800">{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-3">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600">Bytes del mensaje (hex)</span>
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" icon={<Copy className="h-3.5 w-3.5" />} onClick={async () => toast((await copyText(toHex(plan.bytes))) ? 'Hex copiado.' : 'No se pudo copiar.', 'info')}>
                      Copiar
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Download className="h-3.5 w-3.5" />}
                      onClick={() => {
                        const msg = plan.bytes.slice(plan.bytes[1] === 0xff ? 4 : 2, -1);
                        downloadBlob(new Blob([new Uint8Array(msg)], { type: 'application/octet-stream' }), `ndef-${slugify(profile.name || 'resenas')}.ndef`);
                      }}
                    >
                      .ndef
                    </Button>
                  </div>
                </div>
                <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-emerald-300 scroll-thin">{toHex(plan.bytes)}</pre>
              </div>
              <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Etiqueta</th>
                      <th className="px-3 py-2 font-semibold">Memoria</th>
                      <th className="px-3 py-2 font-semibold">¿Cabe?</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.tags.map((t) => (
                      <tr key={t.name} className="border-t border-slate-100">
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-800">{t.name}</div>
                          <div className="text-[11px] text-slate-400">{t.note}</div>
                        </td>
                        <td className="px-3 py-2 tabular-nums text-slate-600">{t.capacity} B</td>
                        <td className="px-3 py-2">{t.fits ? <Badge tone="green">Sí</Badge> : <Badge tone="red">No</Badge>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          {/* Grabar */}
          <Card className="p-5">
            <h3 className="font-bold text-slate-900">Grabar etiqueta desde este navegador</h3>
            <div className="relative mx-auto my-6 flex h-36 w-36 items-center justify-center">
              {ws.s === 'waiting' && (
                <>
                  <span className="nfc-pulse absolute inset-0 rounded-full bg-brand-400/30" />
                  <span className="nfc-pulse absolute inset-0 rounded-full bg-brand-400/30" style={{ animationDelay: '.8s' }} />
                </>
              )}
              <div className={cx('relative flex h-24 w-24 items-center justify-center rounded-full', ws.s === 'done' ? 'bg-emerald-500' : ws.s === 'error' ? 'bg-rose-500' : 'bg-brand-600')}>
                {ws.s === 'done' ? <CircleCheck className="h-11 w-11 text-white" /> : ws.s === 'error' ? <TriangleAlert className="h-11 w-11 text-white" /> : <Nfc className="h-11 w-11 text-white" />}
              </div>
            </div>
            <p className="text-center text-sm text-slate-600">
              {ws.s === 'waiting'
                ? 'Acerca la etiqueta NFC a la parte trasera del teléfono y mantenla quieta…'
                : ws.s === 'done'
                  ? ws.locked
                    ? 'Etiqueta grabada y bloqueada como solo lectura.'
                    : 'Etiqueta grabada. Verifícala leyéndola a continuación.'
                  : ws.s === 'error'
                    ? ws.msg
                    : 'Pulsa «Grabar» y acerca una etiqueta NTAG213/215/216.'}
            </p>

            <div className="mt-4 space-y-2 rounded-xl border border-slate-200 p-3">
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1 accent-brand-600" checked={lock} onChange={(e) => { setLock(e.target.checked); setLockConfirm(false); }} />
                <span>
                  <span className="flex items-center gap-1 font-semibold text-slate-700"><Lock className="h-3.5 w-3.5" /> Bloquear la etiqueta (solo lectura)</span>
                  <span className="block text-xs text-slate-500">Evita que terceros la reescriban. Es <b>permanente</b>.</span>
                </span>
              </label>
              {lock && (
                <label className="ml-6 flex items-start gap-2 text-xs text-rose-700">
                  <input type="checkbox" className="mt-0.5 accent-rose-600" checked={lockConfirm} onChange={(e) => setLockConfirm(e.target.checked)} />
                  Entiendo que no podré volver a modificar esta etiqueta.
                </label>
              )}
            </div>

            <div className="mt-4 flex gap-2">
              {ws.s === 'waiting' ? (
                <Button className="flex-1" onClick={() => { abortW.current?.abort(); setWs({ s: 'idle' }); }}>
                  Cancelar
                </Button>
              ) : (
                <Button variant="primary" className="flex-1" disabled={!support.canUse || !url || (lock && !lockConfirm)} onClick={write} icon={<Nfc className="h-4 w-4" />}>
                  {ws.s === 'done' ? 'Grabar otra etiqueta' : 'Grabar etiqueta'}
                </Button>
              )}
            </div>
            {!support.canUse && <p className="mt-2 text-center text-xs text-slate-400">Disponible en Chrome para Android abriendo la app desplegada (HTTPS).</p>}
          </Card>

          {/* Verificar */}
          <Card className="p-5">
            <h3 className="font-bold text-slate-900">Verificar una etiqueta</h3>
            <p className="mt-1 text-sm text-slate-500">Lee la etiqueta y compara su enlace con el de tu cartel.</p>
            <Button className="mt-4 w-full" disabled={!support.canUse || rs.s === 'scanning'} onClick={read} icon={rs.s === 'scanning' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanLine className="h-4 w-4" />}>
              {rs.s === 'scanning' ? 'Acerca la etiqueta…' : 'Leer etiqueta'}
            </Button>
            {rs.s === 'scanning' && (
              <button className="mt-2 w-full text-xs font-semibold text-slate-500 hover:underline" onClick={() => { abortR.current?.abort(); setRs({ s: 'idle' }); }}>
                Cancelar lectura
              </button>
            )}
            {rs.s === 'error' && <Alert tone="error" className="mt-3">{rs.msg}</Alert>}
            {rs.s === 'read' && (
              <div className="mt-3 space-y-2 text-xs">
                <div className="text-slate-500">Número de serie: <span className="font-mono text-slate-700">{rs.r.serialNumber}</span></div>
                {rs.r.records.length === 0 && <div className="text-slate-500">La etiqueta está vacía.</div>}
                {rs.r.records.map((rec, i) => (
                  <div key={i} className="rounded-lg bg-slate-50 p-2">
                    <span className="font-semibold text-slate-700">{rec.recordType}</span>
                    <div className="break-all font-mono text-slate-600">{rec.value}</div>
                  </div>
                ))}
                {url && (
                  <Alert tone={rs.r.urls.includes(url) ? 'success' : 'warning'}>
                    {rs.r.urls.includes(url) ? 'La etiqueta contiene exactamente tu enlace de reseñas.' : 'El enlace de la etiqueta no coincide con el enlace seleccionado.'}
                  </Alert>
                )}
              </div>
            )}
          </Card>

          {/* Procedimiento alternativo */}
          <Card className="p-5">
            <h3 className="font-bold text-slate-900">Procedimiento alternativo con app externa</h3>
            <div className="mt-3 space-y-4 text-sm text-slate-600">
              <div>
                <div className="flex items-center gap-2 font-semibold text-slate-800"><Smartphone className="h-4 w-4" /> Android o iPhone · app «NFC Tools»</div>
                <ol className="ml-5 mt-1 list-decimal space-y-0.5 text-[13px]">
                  <li>Instala NFC Tools (wakdev) desde Google Play o App Store.</li>
                  <li>Abre la pestaña <b>Escribir</b> → <b>Añadir un registro</b> → <b>URL / URI</b>.</li>
                  <li>
                    Pega tu enlace:
                    <button className="ml-1 font-semibold text-brand-700 hover:underline disabled:text-slate-400" disabled={!url} onClick={async () => toast((await copyText(url)) ? 'Enlace copiado.' : 'No se pudo copiar.', 'info')}>
                      copiar enlace
                    </button>
                  </li>
                  <li>Pulsa <b>Escribir</b> y acerca la etiqueta al teléfono.</li>
                  <li>Opcional: en <b>Otros</b> → <b>Bloquear etiqueta</b> (irreversible).</li>
                </ol>
              </div>
              <div>
                <div className="flex items-center gap-2 font-semibold text-slate-800"><Apple className="h-4 w-4" /> Notas para iPhone</div>
                <p className="mt-1 text-[13px]">
                  Desde el iPhone XS, la lectura de etiquetas con URL funciona en segundo plano con la pantalla desbloqueada. La grabación requiere una app como NFC Tools; Safari no permite grabar.
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 text-[13px]">
                <b className="text-slate-800">Colocación:</b> pega la etiqueta detrás del símbolo NFC del cartel. Funciona a través de papel, PVC, madera y acrílico de hasta ~5 mm. Sobre metal usa etiquetas
                «anti-metal». Prueba la lectura con Android e iPhone antes de instalarla.
              </div>
            </div>
          </Card>

          {hereQR && !support.android && (
            <Card className="flex items-center gap-4 p-5">
              <div className="h-24 w-24 shrink-0 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: hereQR.replace(/^<\?xml[^>]*>\s*/, '') }} />
              <div className="text-sm text-slate-600">
                <div className="font-semibold text-slate-800">Abrir en tu Android</div>
                Escanea este código con tu teléfono Android para abrir esta herramienta en Chrome y grabar la etiqueta desde allí. Tus diseños se guardan por navegador.
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
