import React, { useEffect, useMemo, useState } from 'react';
import { Download, ExternalLink, Copy, Loader2, CircleCheck, TriangleAlert, QrCode, WandSparkles as Wand2, ScanLine } from 'lucide-react';
import { useStore } from '../store';
import { analyzeReviewLink } from '../lib/link';
import { assessQRColors, qrToPNGBlob, qrToSVGString, verifyQR, buildQR, type QRRenderOptions } from '../lib/qr';
import type { QRErrorLevel, QRModuleStyle, QRElement } from '../types';
import { copyText, downloadBlob, slugify } from '../lib/utils';
import { createDesign } from '../lib/templates';
import { getBusinessType } from '../lib/catalog';
import { mkQR } from '../lib/elements';
import { QrDestination } from '../components/BusinessForm';
import { Alert, Badge, Button, Card, ColorField, Field, LinkChecks, PageHeader, Segmented, Select, Slider, TextInput, Toggle, cx } from '../components/ui';

const PRESETS: { name: string; fg: string; bg: string }[] = [
  { name: 'Clásico', fg: '#000000', bg: '#ffffff' },
  { name: 'Grafito', fg: '#1f2937', bg: '#ffffff' },
  { name: 'Azul Google', fg: '#174ea6', bg: '#ffffff' },
  { name: 'Marino', fg: '#0b2545', bg: '#f8fafc' },
  { name: 'Café', fg: '#3f2a1d', bg: '#fff8ef' },
  { name: 'Verde', fg: '#14532d', bg: '#f0fdf4' },
];

export default function QRGenerator() {
  const { profile, current, updateDesign, addDesign, go, toast } = useStore();
  const analysis = useMemo(() => analyzeReviewLink(profile.link), [profile.link]);
  const text = analysis.level === 'valid' || analysis.level === 'warning' ? analysis.normalized : '';

  const [fg, setFg] = useState('#000000');
  const [bg, setBg] = useState('#ffffff');
  const [style, setStyle] = useState<QRModuleStyle>('square');
  const [ecl, setEcl] = useState<QRErrorLevel>('M');
  const [quiet, setQuiet] = useState(4);
  const [withLogo, setWithLogo] = useState(false);
  const [transparent, setTransparent] = useState(false);
  const [px, setPx] = useState('2048');
  const [verify, setVerify] = useState<'idle' | 'checking' | 'ok' | 'fail'>('idle');

  const opts: QRRenderOptions = { fg, bg, ecl, moduleStyle: style, quietZone: quiet, logo: withLogo ? profile.logo : undefined };
  const leg = assessQRColors(fg, bg, quiet);
  const svg = useMemo(() => {
    if (!text) return '';
    try {
      return qrToSVGString(text, opts, 320);
    } catch {
      return '';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, fg, bg, ecl, style, quiet, withLogo, profile.logo]);

  const info = useMemo(() => {
    if (!text) return null;
    try {
      const g = buildQR(text, ecl, style, withLogo && !!profile.logo);
      return { version: g.version, size: g.size };
    } catch {
      return null;
    }
  }, [text, ecl, style, withLogo, profile.logo]);

  useEffect(() => {
    if (!text) {
      setVerify('idle');
      return;
    }
    setVerify('checking');
    let alive = true;
    const t = setTimeout(async () => {
      const ok = await verifyQR(text, opts);
      if (alive) setVerify(ok ? 'ok' : 'fail');
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [svg]);

  const fileBase = `qr-resenas-${slugify(profile.name || 'negocio')}`;

  const downloadPNG = async () => {
    try {
      const blob = await qrToPNGBlob(text, { ...opts, transparent }, parseInt(px, 10));
      downloadBlob(blob, `${fileBase}-${px}px.png`);
      toast('PNG descargado.');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };
  const downloadSVG = () => {
    const s = qrToSVGString(text, { ...opts, transparent }, 1024);
    downloadBlob(new Blob([s], { type: 'image/svg+xml' }), `${fileBase}.svg`);
    toast('SVG descargado.');
  };

  const qrPatch: Partial<QRElement> = { fg, bg, moduleStyle: style, ecl, quietZone: quiet, logoInCenter: withLogo && !!profile.logo };

  const applyToPoster = () => {
    if (current) {
      updateDesign(current.id, (d) => {
        const hasQR = d.elements.some((e) => e.type === 'qr');
        const elements = hasQR
          ? d.elements.map((e) => (e.type === 'qr' ? ({ ...e, ...qrPatch } as QRElement) : e))
          : [...d.elements, (() => {
              const w = Math.max(25, Math.min(d.width, d.height) * 0.42);
              return { ...mkQR({ x: (d.width - w) / 2, y: (d.height - w) / 2, w }), ...qrPatch } as QRElement;
            })()];
        return { ...d, link: text, businessName: d.businessName || profile.name, elements };
      });
      toast('QR incorporado al cartel actual.');
      go('editor');
    } else {
      const d = createDesign({ templateId: getBusinessType(profile.type).suggestedTemplate, formatId: 'a6', profile });
      d.elements = d.elements.map((e) => (e.type === 'qr' ? ({ ...e, ...qrPatch } as QRElement) : e));
      addDesign(d, 'editor');
      toast('Se creó un cartel con tu QR.');
    }
  };

  return (
    <div>
      <PageHeader title="Generador de códigos QR" subtitle="Genera un QR real con el enlace permanente de la empresa: registra cada apertura y lleva al formulario oficial de reseñas de Google. Se verifica decodificándolo." />
      <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
        <div className="space-y-6">
          <Card className="space-y-4 p-5">
            <h3 className="flex items-center gap-2 font-bold text-slate-900">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-600 text-xs text-white">1</span> Datos del enlace
            </h3>
            <QrDestination />
            <LinkChecks analysis={analysis} compact />
          </Card>

          <Card className="space-y-5 p-5">
            <h3 className="flex items-center gap-2 font-bold text-slate-900">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-600 text-xs text-white">2</span> Personalización
            </h3>
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">Combinaciones seguras</span>
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((p) => (
                  <button key={p.name} onClick={() => { setFg(p.fg); setBg(p.bg); }} className={cx('flex items-center gap-2 rounded-lg border px-2 py-1.5 text-xs font-semibold', fg === p.fg && bg === p.bg ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50')}>
                    <span className="flex h-4 w-4 items-center justify-center rounded" style={{ background: p.bg, border: '1px solid rgba(0,0,0,.1)' }}>
                      <span className="h-2 w-2 rounded-sm" style={{ background: p.fg }} />
                    </span>
                    {p.name}
                  </button>
                ))}
                <button onClick={() => { setFg(profile.primary); setBg('#ffffff'); }} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">
                  <span className="h-4 w-4 rounded" style={{ background: profile.primary }} /> Mi color
                </button>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <ColorField label="Color de los módulos" value={fg} onChange={setFg} swatches={false} />
              <ColorField label="Color de fondo" value={bg} onChange={setBg} swatches={false} />
            </div>
            <div className={cx('rounded-xl p-3 text-xs', leg.level === 'good' ? 'bg-emerald-50 text-emerald-800' : leg.level === 'warn' ? 'bg-amber-50 text-amber-800' : 'bg-rose-50 text-rose-800')}>
              <div className="font-semibold">
                Legibilidad: {leg.level === 'good' ? 'óptima' : leg.level === 'warn' ? 'aceptable' : 'insuficiente'} · contraste {leg.contrast.toFixed(1)}:1
              </div>
              <ul className="mt-1 space-y-0.5">
                {leg.messages.map((m, i) => (
                  <li key={i}>• {m}</li>
                ))}
              </ul>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Forma de los módulos">
                <Segmented
                  className="w-full"
                  size="sm"
                  value={style}
                  onChange={setStyle}
                  options={[
                    { value: 'square', label: 'Cuadrado' },
                    { value: 'rounded', label: 'Redondeado' },
                    { value: 'dots', label: 'Puntos' },
                  ]}
                />
              </Field>
              <Field label="Corrección de errores">
                <Select
                  value={withLogo ? 'H' : ecl}
                  onChange={(v) => setEcl(v as QRErrorLevel)}
                  options={[
                    { value: 'L', label: 'L · 7 %' },
                    { value: 'M', label: 'M · 15 % (recomendado)' },
                    { value: 'Q', label: 'Q · 25 %' },
                    { value: 'H', label: 'H · 30 %' },
                  ]}
                />
              </Field>
            </div>
            <Slider label="Margen silencioso" value={quiet} min={1} max={8} step={1} unit=" módulos" onChange={setQuiet} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Toggle checked={withLogo} onChange={(v) => setWithLogo(v)} label="Logotipo en el centro" description={profile.logo ? 'Usa corrección H automáticamente.' : 'Sube tu logo en el panel principal.'} />
              <Toggle checked={transparent} onChange={setTransparent} label="Fondo transparente" description="Solo para los archivos descargados." />
            </div>
          </Card>
        </div>

        <div className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Vista previa</h3>
              {text &&
                (verify === 'checking' ? (
                  <Badge tone="slate">
                    <Loader2 className="h-3 w-3 animate-spin" /> Verificando…
                  </Badge>
                ) : verify === 'ok' ? (
                  <Badge tone="green">
                    <CircleCheck className="h-3 w-3" /> Escaneo verificado
                  </Badge>
                ) : verify === 'fail' ? (
                  <Badge tone="red">
                    <TriangleAlert className="h-3 w-3" /> No se pudo leer
                  </Badge>
                ) : null)}
            </div>
            <div className={cx('mx-auto flex aspect-square w-full max-w-[320px] items-center justify-center overflow-hidden rounded-2xl border border-slate-200', transparent ? 'checker' : 'bg-slate-50')}>
              {svg ? (
                <div className="h-full w-full [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg.replace(/^<\?xml[^>]*>\s*/, '') }} />
              ) : (
                <div className="px-8 text-center text-sm text-slate-400">
                  <QrCode className="mx-auto mb-2 h-10 w-10 text-slate-300" />
                  {analysis.level === 'error' ? 'Corrige el enlace para generar el QR.' : 'Pega tu enlace de reseñas para generar el QR.'}
                </div>
              )}
            </div>
            {text && (
              <div className="mt-3 space-y-1 text-center text-xs text-slate-500">
                <div className="break-all font-mono">{text}</div>
                {info && (
                  <div>
                    Versión {info.version} · {info.size}×{info.size} módulos · corrección {withLogo && profile.logo ? 'H' : ecl}
                  </div>
                )}
                {verify === 'ok' && <div className="font-semibold text-emerald-600">Decodificado con jsQR: coincide exactamente con tu enlace.</div>}
              </div>
            )}
            <div className="mt-5 grid grid-cols-[1fr_auto] gap-2">
              <Button variant="primary" disabled={!text} onClick={downloadPNG} icon={<Download className="h-4 w-4" />}>
                Descargar PNG
              </Button>
              <Select value={px} onChange={setPx} className="w-28" options={['512', '1024', '2048', '4096'].map((v) => ({ value: v, label: `${v} px` }))} />
              <Button disabled={!text} onClick={downloadSVG} icon={<Download className="h-4 w-4" />} className="col-span-2">
                Descargar SVG (vectorial)
              </Button>
              <Button
                disabled={!text}
                onClick={async () => toast((await copyText(text)) ? 'Enlace copiado.' : 'No se pudo copiar.', 'info')}
                icon={<Copy className="h-4 w-4" />}
                variant="ghost"
                className="col-span-2"
              >
                Copiar enlace
              </Button>
            </div>
          </Card>
          <Card className="p-5">
            <h3 className="font-bold text-slate-900">Incorporar al cartel</h3>
            <p className="mt-1 text-sm text-slate-500">
              {current ? (
                <>
                  Se aplicará este QR y su estilo a <b>{current.name}</b>.
                </>
              ) : (
                'Se creará un cartel con la plantilla recomendada para tu tipo de negocio.'
              )}
            </p>
            <Button variant="dark" className="mt-4 w-full" disabled={!text || leg.level === 'bad'} onClick={applyToPoster} icon={<Wand2 className="h-4 w-4" />}>
              {current ? 'Aplicar al cartel actual' : 'Crear cartel con este QR'}
            </Button>
            {leg.level === 'bad' && <p className="mt-2 text-xs text-rose-600">Mejora la legibilidad antes de incorporarlo.</p>}
          </Card>
          <Alert tone="info" title="Consejo de impresión">
            Imprime el QR con al menos 2,5 cm de lado para mesas y mostradores, y 4 cm o más si se va a escanear a más de 50 cm de distancia.
            <span className="mt-1 flex items-center gap-1"><ScanLine className="h-3.5 w-3.5" /> Prueba siempre la lectura con varios teléfonos antes de imprimir en cantidad.</span>
          </Alert>
        </div>
      </div>
    </div>
  );
}
