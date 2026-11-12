import React, { useEffect, useMemo, useState } from 'react';
import { FileImage, FileCode2, FileText, Loader2, Printer, ScanLine, CircleCheck, TriangleAlert, LayoutTemplate, Ruler, Scissors, Grid3x3 } from 'lucide-react';
import { useStore } from '../store';
import PosterSVG from '../components/PosterSVG';
import { checkDesign, SAFE_MARGIN } from '../lib/checks';
import { canvasToBlob, exportPDF, exportSVGString, pixelSize, renderDesignCanvas, verifyDesignQR } from '../lib/exporter';
import { FORMATS, getFormat } from '../lib/catalog';
import { scaleDesign } from '../lib/templates';
import { downloadBlob, slugify, clamp } from '../lib/utils';
import { Alert, Badge, Button, Card, EmptyState, NumberField, PageHeader, Segmented, Select, Toggle, cx } from '../components/ui';

type VerifyState = { s: 'idle' | 'checking' } | { s: 'done'; status: string; decoded?: string };

export default function ExportView() {
  const { current, go, replaceDesign, toast } = useStore();
  const [dpi, setDpi] = useState<'150' | '300' | '600'>('300');
  const [bleed, setBleed] = useState<'0' | '2' | '3' | '5'>('3');
  const [marks, setMarks] = useState(true);
  const [sheet, setSheet] = useState<'single' | 'a4'>('single');
  const [busy, setBusy] = useState<string | null>(null);
  const [verify, setVerify] = useState<VerifyState>({ s: 'idle' });
  const [fmt, setFmt] = useState(current?.formatId ?? 'a6');
  const [cw, setCw] = useState(current?.width ?? 105);
  const [ch, setCh] = useState(current?.height ?? 148);
  const [showGuides, setShowGuides] = useState(true);

  const issues = useMemo(() => (current ? checkDesign(current) : []), [current]);
  const errors = issues.filter((i) => i.level === 'error');

  const runVerify = async () => {
    if (!current) return;
    setVerify({ s: 'checking' });
    try {
      const r = await verifyDesignQR(current);
      setVerify({ s: 'done', status: r.status, decoded: r.decoded });
    } catch {
      setVerify({ s: 'done', status: 'unreadable' });
    }
  };

  useEffect(() => {
    const t = setTimeout(runVerify, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.updatedAt]);

  if (!current) {
    return (
      <EmptyState
        icon={<Printer className="h-6 w-6" />}
        title="No hay un diseño para exportar"
        text="Crea o abre un diseño para descargarlo en PNG, SVG o PDF listo para imprimir."
        action={<Button variant="primary" onClick={() => go('templates')} icon={<LayoutTemplate className="h-4 w-4" />}>Elegir plantilla</Button>}
      />
    );
  }

  const b = Number(bleed);
  const px = pixelSize(current, Number(dpi), b);
  const base = `${slugify(current.businessName || 'resenas')}-${slugify(getFormat(current.formatId)?.name ?? `${current.width}x${current.height}`)}`;
  const target = fmt === 'custom' ? { w: cw, h: ch } : { w: getFormat(fmt)?.width ?? current.width, h: getFormat(fmt)?.height ?? current.height };
  const sizeChanged = Math.abs(target.w - current.width) > 0.01 || Math.abs(target.h - current.height) > 0.01;

  const run = async (kind: string, fn: () => Promise<void>) => {
    setBusy(kind);
    try {
      await fn();
    } catch (e) {
      toast((e as Error).message || 'Error al exportar.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const doPNG = () =>
    run('png', async () => {
      if (px.tooLarge) throw new Error('La imagen sería demasiado grande para el navegador. Baja la resolución.');
      const { canvas, fontsEmbedded } = await renderDesignCanvas(current, Number(dpi), b);
      const blob = await canvasToBlob(canvas);
      downloadBlob(blob, `${base}-${dpi}ppp${b ? `-sangrado${b}mm` : ''}.png`);
      toast(fontsEmbedded ? `PNG de ${px.w}×${px.h} px descargado.` : 'PNG descargado (no se pudieron incrustar algunas fuentes; revisa tu conexión).', fontsEmbedded ? 'success' : 'warning');
    });

  const doSVG = () =>
    run('svg', async () => {
      const { svg, fontsEmbedded } = await exportSVGString(current, b);
      downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `${base}${b ? `-sangrado${b}mm` : ''}.svg`);
      toast(fontsEmbedded ? 'SVG con fuentes incrustadas descargado.' : 'SVG descargado (algunas fuentes no se pudieron incrustar).', fontsEmbedded ? 'success' : 'warning');
    });

  const doPDF = () =>
    run('pdf', async () => {
      if (px.tooLarge) throw new Error('Resolución demasiado alta para este tamaño. Usa 300 ppp.');
      const { blob, copies, fontsEmbedded } = await exportPDF(current, { dpi: Number(dpi), bleed: b, cropMarks: marks, sheet });
      downloadBlob(blob, `${base}${sheet === 'a4' ? `-A4x${copies}` : ''}.pdf`);
      toast(`PDF listo para imprimir${sheet === 'a4' ? ` (${copies} copias en A4)` : ''}.${fontsEmbedded ? '' : ' Algunas fuentes no se incrustaron.'}`, fontsEmbedded ? 'success' : 'warning');
    });

  const blocked = errors.length > 0;

  return (
    <div>
      <PageHeader
        title="Exportar para impresión"
        subtitle="Archivos a escala real con sangrado, marcas de corte y el QR verificado."
        right={<Button onClick={() => go('editor')}>Volver al editor</Button>}
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_1.05fr]">
        <div className="space-y-6">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">{current.name}</h3>
              <Toggle checked={showGuides} onChange={setShowGuides} label="Guías" />
            </div>
            <div className="mt-4 flex justify-center rounded-xl bg-slate-100 p-4 sm:p-6">
              <div className="flex h-[300px] w-full justify-center sm:h-[440px]">
                <PosterSVG
                  design={current}
                  mode="export"
                  bleed={b}
                  className="h-full w-auto max-w-full shadow-xl"
                >
                  {showGuides && (
                    <g style={{ pointerEvents: 'none' }}>
                      {b > 0 && <rect x={0} y={0} width={current.width} height={current.height} fill="none" stroke="#0ea5e9" strokeWidth={0.3} strokeDasharray="1.5 1" />}
                      <rect x={SAFE_MARGIN} y={SAFE_MARGIN} width={current.width - SAFE_MARGIN * 2} height={current.height - SAFE_MARGIN * 2} fill="none" stroke="#ec4899" strokeWidth={0.3} strokeDasharray="1.5 1" />
                    </g>
                  )}
                </PosterSVG>
              </div>
            </div>
            {showGuides && (
              <div className="mt-3 flex flex-wrap gap-4 text-[11px] text-slate-500">
                {b > 0 && <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-sky-500" /> Línea de corte (sangrado {b} mm fuera)</span>}
                <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-pink-500" /> Margen de seguridad {SAFE_MARGIN} mm</span>
              </div>
            )}
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Verificación previa</h3>
              <Button size="sm" onClick={runVerify} disabled={verify.s === 'checking'} icon={verify.s === 'checking' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ScanLine className="h-3.5 w-3.5" />}>
                Volver a verificar QR
              </Button>
            </div>
            <div className="mt-3">
              {verify.s === 'checking' && <Alert tone="info">Renderizando a 300 ppp y decodificando el QR del diseño final…</Alert>}
              {verify.s === 'done' && verify.status === 'ok' && <Alert tone="success" title="QR verificado en el diseño final">Se decodificó correctamente y abre exactamente tu enlace de reseñas.</Alert>}
              {verify.s === 'done' && verify.status === 'mismatch' && <Alert tone="error" title="El QR apunta a otro destino">{verify.decoded}</Alert>}
              {verify.s === 'done' && verify.status === 'unreadable' && <Alert tone="error" title="No se pudo leer el QR">Aumenta el contraste, el tamaño o el margen silencioso, o evita que otros elementos lo tapen.</Alert>}
              {verify.s === 'done' && verify.status === 'nolink' && <Alert tone="error" title="Falta el enlace">Añade un enlace de reseñas válido en el editor (pestaña «Diseño»).</Alert>}
              {verify.s === 'done' && verify.status === 'noqr' && <Alert tone="error" title="Sin código QR">Añade un código QR al diseño.</Alert>}
            </div>
            <ul className="mt-4 space-y-1.5">
              {issues.map((i, k) => (
                <li key={k} className="flex items-start gap-2 text-xs text-slate-600">
                  <span className={cx('mt-1 h-2 w-2 shrink-0 rounded-full', i.level === 'error' ? 'bg-rose-500' : i.level === 'warning' ? 'bg-amber-500' : 'bg-emerald-500')} />
                  {i.text}
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-5">
            <h3 className="flex items-center gap-2 font-bold text-slate-900"><Ruler className="h-4 w-4 text-slate-400" /> Tamaño físico</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto]">
              <Select value={fmt} onChange={(v) => { setFmt(v); const f = getFormat(v); if (f) { setCw(f.width); setCh(f.height); } }} options={[...FORMATS.map((f) => ({ value: f.id, label: `${f.name} · ${f.width} × ${f.height} mm` })), { value: 'custom', label: 'Personalizado' }]} />
              <Button disabled={!sizeChanged} onClick={() => { replaceDesign(scaleDesign(current, fmt, target.w, target.h)); toast('Tamaño físico actualizado.'); }}>
                Aplicar tamaño
              </Button>
            </div>
            {fmt === 'custom' && (
              <div className="mt-3 grid max-w-xs grid-cols-2 gap-2">
                <NumberField label="Ancho" value={cw} onChange={(v) => setCw(clamp(v, 30, 600))} />
                <NumberField label="Alto" value={ch} onChange={(v) => setCh(clamp(v, 30, 600))} />
              </div>
            )}
            <p className="mt-2 text-xs text-slate-500">
              Tamaño actual: <b>{current.width} × {current.height} mm</b>. Para reorganizar la maquetación en lugar de escalarla, usa «Reorganizar» en el editor.
            </p>
          </Card>

          <Card className="space-y-5 p-5">
            <h3 className="flex items-center gap-2 font-bold text-slate-900"><Printer className="h-4 w-4 text-slate-400" /> Opciones de impresión</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-600">Resolución</span>
                <Segmented className="w-full" value={dpi} onChange={setDpi} options={[{ value: '150', label: '150 ppp' }, { value: '300', label: '300 ppp' }, { value: '600', label: '600 ppp' }]} />
              </div>
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-600">Sangrado</span>
                <Segmented className="w-full" value={bleed} onChange={setBleed} options={[{ value: '0', label: '0' }, { value: '2', label: '2 mm' }, { value: '3', label: '3 mm' }, { value: '5', label: '5 mm' }]} />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Toggle checked={marks} onChange={setMarks} label="Marcas de corte" description="Se añaden en el PDF fuera del área de sangrado." />
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-600">Hoja del PDF</span>
                <Segmented className="w-full" size="sm" value={sheet} onChange={setSheet} options={[{ value: 'single', label: 'Página individual' }, { value: 'a4', label: <><Grid3x3 className="h-3.5 w-3.5" /> Varias en A4</> }]} />
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              Salida: <b>{(current.width + b * 2).toFixed(1)} × {(current.height + b * 2).toFixed(1)} mm</b> · {px.w.toLocaleString('es')} × {px.h.toLocaleString('es')} px a {dpi} ppp
              {px.tooLarge && <span className="block font-semibold text-rose-600">Demasiado grande para el navegador: elige menos resolución.</span>}
            </div>

            {blocked && (
              <Alert tone="error" title="Corrige los errores antes de exportar">
                {errors.map((e) => e.text).join(' ')}
              </Alert>
            )}

            <div className="grid gap-2 sm:grid-cols-3">
              <Button variant="primary" size="lg" disabled={!!busy || blocked || px.tooLarge} onClick={doPDF} icon={busy === 'pdf' ? <Loader2 className="h-5 w-5 animate-spin" /> : <FileText className="h-5 w-5" />}>
                PDF
              </Button>
              <Button size="lg" disabled={!!busy || blocked || px.tooLarge} onClick={doPNG} icon={busy === 'png' ? <Loader2 className="h-5 w-5 animate-spin" /> : <FileImage className="h-5 w-5" />}>
                PNG
              </Button>
              <Button size="lg" disabled={!!busy || blocked} onClick={doSVG} icon={busy === 'svg' ? <Loader2 className="h-5 w-5 animate-spin" /> : <FileCode2 className="h-5 w-5" />}>
                SVG
              </Button>
            </div>
            <ul className="space-y-1 text-[11px] text-slate-500">
              <li>• <b>PDF</b>: a escala real, ideal para imprentas (con sangrado y marcas de corte).</li>
              <li>• <b>PNG</b>: imagen de alta resolución para imprimir o compartir.</li>
              <li>• <b>SVG</b>: vectorial y editable, con las fuentes incrustadas; las medidas están en milímetros.</li>
            </ul>
          </Card>

          <Card className="p-5 text-sm text-slate-600">
            <h3 className="flex items-center gap-2 font-bold text-slate-900"><Scissors className="h-4 w-4 text-slate-400" /> Recomendaciones de producción</h3>
            <ul className="mt-2 space-y-1.5 text-[13px]">
              <li className="flex gap-2"><CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" /> Imprime una prueba a tamaño real y escanea el QR con al menos dos teléfonos.</li>
              <li className="flex gap-2"><CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" /> Papel o cartulina de 300 g, plastificado mate para evitar reflejos sobre el QR.</li>
              <li className="flex gap-2"><CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" /> Pega la etiqueta NFC (NTAG213/215) detrás del símbolo NFC y pruébala con el cartel ya montado.</li>
              <li className="flex gap-2"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" /> Evita soportes metálicos detrás de la etiqueta: bloquean la señal NFC.</li>
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              <Badge tone="blue">Margen de seguridad {SAFE_MARGIN} mm</Badge>
              <Badge tone="blue">Escala 1:1 en mm</Badge>
              <Badge tone="blue">Color RGB (sRGB)</Badge>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
