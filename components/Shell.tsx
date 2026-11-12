import React from 'react';
import {
  LayoutDashboard, LayoutTemplate, PenTool, QrCode, Nfc, Rotate3d, FileDown, History, CircleCheck, TriangleAlert, Info, X, Cloud, CloudOff, Loader2, ArrowLeft,
} from 'lucide-react';
import type { View } from '../types';
import { useStore } from '../store';
import { cx } from './ui';
import PosterSVG from './PosterSVG';

export const NAV: { id: View; label: string; short: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Panel principal', short: 'Inicio', Icon: LayoutDashboard },
  { id: 'templates', label: 'Plantillas', short: 'Plantillas', Icon: LayoutTemplate },
  { id: 'editor', label: 'Editor visual', short: 'Editor', Icon: PenTool },
  { id: 'qr', label: 'Generador QR', short: 'QR', Icon: QrCode },
  { id: 'nfc', label: 'Configuración NFC', short: 'NFC', Icon: Nfc },
  { id: 'preview', label: 'Vista previa 3D', short: '3D', Icon: Rotate3d },
  { id: 'export', label: 'Exportar e imprimir', short: 'Exportar', Icon: FileDown },
  { id: 'history', label: 'Historial de diseños', short: 'Historial', Icon: History },
];

export function Logo({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-violet-600 text-white shadow-lg shadow-brand-600/30">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
          <path d="M12 3.2l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.5l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" />
        </svg>
        <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-white bg-emerald-400" />
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className="text-[15px] font-extrabold tracking-tight text-slate-900">ReseñaTap</div>
          <div className="text-[11px] font-medium text-slate-500">Carteles NFC + QR</div>
        </div>
      )}
    </div>
  );
}

function SaveIndicator() {
  const { saveState } = useStore();
  if (saveState === 'saving')
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
        <Loader2 className="h-3 w-3 animate-spin" /> Guardando…
      </span>
    );
  if (saveState === 'error')
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-rose-500" title="No se pudo guardar en Supabase. Revisa tu conexión; exporta tus diseños como JSON desde el historial si persiste.">
        <CloudOff className="h-3 w-3" /> Sin guardar
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
      <Cloud className="h-3 w-3" /> Guardado en la nube
    </span>
  );
}

function Toasts() {
  const { toasts, dismissToast } = useStore();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[100] flex flex-col items-center gap-2 px-4 lg:bottom-6 lg:left-auto lg:right-6 lg:items-end">
      {toasts.map((t) => {
        const Icon = t.kind === 'success' ? CircleCheck : t.kind === 'info' ? Info : TriangleAlert;
        const color = t.kind === 'success' ? 'text-emerald-400' : t.kind === 'info' ? 'text-sky-400' : t.kind === 'warning' ? 'text-amber-400' : 'text-rose-400';
        return (
          <div key={t.id} className="pointer-events-auto flex max-w-md items-start gap-3 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-2xl">
            <Icon className={cx('mt-0.5 h-4 w-4 shrink-0', color)} />
            <span className="flex-1">{t.text}</span>
            <button onClick={() => dismissToast(t.id)} className="text-slate-400 hover:text-white" aria-label="Cerrar">
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export default function Shell({ children, onBack }: { children: React.ReactNode; onBack?: () => void }) {
  const { view, go, current, company } = useStore();
  const isEditor = view === 'editor';
  return (
    <div className="flex min-h-full">
      {/* Barra lateral escritorio */}
      <aside className={cx('fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-slate-200 bg-white lg:flex', isEditor ? 'w-[72px]' : 'w-64')}>
        <div className={isEditor ? 'flex justify-center py-4' : 'px-5 py-5'}>
          <Logo compact={isEditor} />
        </div>
        {onBack &&
          (isEditor ? (
            <button title="Volver a empresas" onClick={onBack} className="mx-2 mb-2 flex justify-center rounded-xl py-2 text-slate-500 hover:bg-slate-50">
              <ArrowLeft className="h-[18px] w-[18px]" />
            </button>
          ) : (
            <div className="mx-3 mb-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
              <button onClick={onBack} className="flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:underline">
                <ArrowLeft className="h-3 w-3" /> Empresas
              </button>
              <div className="mt-1 truncate text-sm font-bold text-slate-900">{company.business_name}</div>
            </div>
          ))}
        <nav className={cx('flex-1 space-y-0.5 overflow-y-auto scroll-thin', isEditor ? 'px-2' : 'px-3')}>
          {NAV.map(({ id, label, Icon }) => (
            <button
              key={id}
              title={label}
              onClick={() => go(id)}
              className={cx(
                'flex w-full items-center gap-3 rounded-xl py-2.5 text-sm font-semibold transition-colors',
                isEditor ? 'justify-center px-0' : 'px-3',
                view === id ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
              )}
            >
              <Icon className={cx('h-[18px] w-[18px]', view === id ? 'text-brand-600' : 'text-slate-400')} />
              {!isEditor && label}
            </button>
          ))}
        </nav>
        {current && !isEditor && (
          <button onClick={() => go('editor')} className="m-3 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-left hover:border-brand-300 hover:bg-brand-50/40">
            <div className="flex h-14 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-white shadow-sm ring-1 ring-slate-200">
              <PosterSVG design={current} mode="thumb" className="h-full w-full" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Diseño actual</div>
              <div className="truncate text-xs font-semibold text-slate-700">{current.name}</div>
              <SaveIndicator />
            </div>
          </button>
        )}
        {!isEditor && (
          <div className="border-t border-slate-100 px-5 py-3 text-[11px] leading-relaxed text-slate-400">
            Solo reseñas auténticas. Las estrellas del cartel son decorativas y no representan una calificación.
          </div>
        )}
      </aside>

      {/* Barra superior móvil */}
      <header className="fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-slate-200 bg-white/90 px-4 backdrop-blur lg:hidden">
        {onBack ? (
          <button onClick={onBack} className="flex min-w-0 items-center gap-1.5 text-sm font-bold text-slate-900">
            <ArrowLeft className="h-4 w-4 shrink-0 text-brand-600" />
            <span className="truncate">{company.business_name}</span>
          </button>
        ) : (
          <Logo />
        )}
        <SaveIndicator />
      </header>

      <main className={cx('min-w-0 flex-1 pt-14 lg:pt-0 lg:pb-0', isEditor ? 'pb-[3.75rem] lg:pl-[72px]' : 'pb-20 lg:pl-64')}>
        {isEditor ? children : <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10">{children}</div>}
      </main>

      {/* Navegación inferior móvil */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="no-scrollbar flex overflow-x-auto">
          {NAV.map(({ id, short, Icon }) => (
            <button
              key={id}
              onClick={() => go(id)}
              className={cx('flex min-w-[68px] flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[10px] font-semibold', view === id ? 'text-brand-700' : 'text-slate-500')}
            >
              <Icon className={cx('h-5 w-5', view === id ? 'text-brand-600' : 'text-slate-400')} />
              {short}
            </button>
          ))}
        </div>
      </nav>
      <Toasts />
    </div>
  );
}

