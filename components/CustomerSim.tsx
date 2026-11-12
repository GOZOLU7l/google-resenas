import React, { useEffect, useMemo, useState } from 'react';
import { Lock, Nfc, Pause, Play, QrCode, Star } from 'lucide-react';
import type { Design } from '../types';
import PosterSVG, { qrPayload } from './PosterSVG';
import { Card, cx } from './ui';
export default function CustomerSim({ design }: { design: Design }) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const link = qrPayload(design).text;
  const host = useMemo(() => {
    try {
      return link ? new URL(link).hostname : 'enlace pendiente';
    } catch {
      return 'enlace pendiente';
    }
  }, [link]);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setStep((s) => (s + 1) % 4), 3200);
    return () => clearInterval(t);
  }, [playing]);

  const steps = [
    { t: 'Ve el cartel', d: 'El cliente encuentra el cartel en la mesa o el mostrador.' },
    { t: 'Escanea o acerca el celular', d: 'La cámara detecta el QR o el teléfono lee la etiqueta NFC.' },
    { t: 'Se abre tu enlace', d: 'El navegador abre el enlace oficial de reseñas de Google.' },
    { t: 'Deja su reseña', d: 'Elige libremente su calificación y escribe su opinión.' },
  ];

  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-slate-900">Experiencia del cliente</h3>
        <button onClick={() => setPlaying(!playing)} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800">
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />} {playing ? 'Pausar' : 'Reproducir'}
        </button>
      </div>
      <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row sm:items-start">
        {/* Teléfono */}
        <div className="relative h-[420px] w-[210px] shrink-0 rounded-[34px] bg-slate-900 p-2.5 shadow-2xl">
          <div className="absolute left-1/2 top-3 z-20 h-4 w-20 -translate-x-1/2 rounded-full bg-black" />
          <div className="relative h-full w-full overflow-hidden rounded-[26px] bg-white">
            {step <= 1 && (
              <div className="relative h-full w-full" style={{ background: 'radial-gradient(circle at 50% 70%, #8b6b4a, #3b2a1c)' }}>
                <div className="absolute left-1/2 top-[48%] w-[62%] -translate-x-1/2 -translate-y-1/2" style={{ transform: 'translate(-50%,-50%) perspective(600px) rotateX(18deg)' }}>
                  <PosterSVG design={design} mode="export" className="block h-auto w-full shadow-xl" />
                </div>
                <div className="absolute inset-[16%] rounded-2xl border-2 border-white/70">
                  <div className="scan-line absolute left-2 right-2 h-0.5 bg-emerald-400 shadow-[0_0_8px_2px_rgba(52,211,153,.7)]" />
                </div>
                <div className="absolute bottom-4 left-1/2 h-12 w-12 -translate-x-1/2 rounded-full border-4 border-white/80" />
                {step === 1 && (
                  <div className="absolute left-3 right-3 top-9 z-10 rounded-2xl bg-white/95 p-2.5 shadow-lg">
                    <div className="flex items-center gap-2 text-[10px] font-semibold text-slate-500">
                      <QrCode className="h-3 w-3" /> Código QR · <Nfc className="h-3 w-3" /> NFC
                    </div>
                    <div className="mt-0.5 truncate text-[11px] font-bold text-slate-800">Abrir {host}</div>
                  </div>
                )}
              </div>
            )}
            {step >= 2 && (
              <div className="flex h-full w-full flex-col bg-slate-50">
                <div className="mx-2 mt-8 flex items-center gap-1.5 rounded-full bg-slate-200/80 px-3 py-1.5 text-[10px] text-slate-600">
                  <Lock className="h-3 w-3" />
                  <span className="truncate">{host}</span>
                </div>
                <div className="m-3 flex-1 rounded-2xl bg-white p-3 shadow-sm">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-slate-100">
                      {design.logo ? <img src={design.logo} className="h-full w-full object-contain" alt="" /> : <span className="text-xs font-bold text-slate-500">{(design.businessName || 'N')[0]}</span>}
                    </div>
                    <div className="min-w-0 text-[11px] font-bold text-slate-800">{design.businessName || 'Tu negocio'}</div>
                  </div>
                  <div className="mt-4 text-[10px] text-slate-500">Califica tu experiencia</div>
                  <div className="mt-1 flex gap-1">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <Star key={i} className={cx('h-5 w-5', step === 3 && i < 4 ? 'fill-amber-400 text-amber-400' : 'text-slate-300')} />
                    ))}
                  </div>
                  <div className="mt-3 h-20 rounded-lg border border-slate-200 p-2 text-[10px] text-slate-400">
                    {step === 3 ? <span className="text-slate-700">Muy buena atención y todo muy limpio…</span> : 'Comparte detalles de tu experiencia'}
                  </div>
                  <div className={cx('mt-3 rounded-full py-1.5 text-center text-[10px] font-bold text-white', step === 3 ? 'bg-brand-600' : 'bg-slate-300')}>Publicar</div>
                  <p className="mt-3 text-center text-[8px] leading-tight text-slate-400">Simulación ilustrativa. La página real la muestra Google y el cliente elige libremente.</p>
                </div>
              </div>
            )}
          </div>
        </div>
        <ol className="w-full space-y-2">
          {steps.map((s, i) => (
            <li key={i}>
              <button onClick={() => { setStep(i); setPlaying(false); }} className={cx('flex w-full items-start gap-3 rounded-xl p-3 text-left transition', step === i ? 'bg-brand-50 ring-1 ring-brand-200' : 'hover:bg-slate-50')}>
                <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold', step === i ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500')}>{i + 1}</span>
                <span>
                  <span className="block text-sm font-semibold text-slate-800">{s.t}</span>
                  <span className="block text-xs text-slate-500">{s.d}</span>
                </span>
              </button>
            </li>
          ))}
          {!link && <li className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">Tu diseño aún no tiene un enlace válido: añádelo para que el QR funcione.</li>}
        </ol>
      </div>
    </Card>
  );
}
