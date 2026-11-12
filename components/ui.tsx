import React, { useRef } from 'react';
import { CircleCheck, Info, TriangleAlert, X, Upload, Trash2 } from 'lucide-react';
import type { LinkAnalysis } from '../lib/link';
import { SWATCHES } from '../lib/catalog';
import { isHexColor } from '../lib/utils';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dark' | 'success';

export function Button({
  variant = 'secondary', size = 'md', className, children, icon, ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' | 'lg'; icon?: React.ReactNode }) {
  const v: Record<BtnVariant, string> = {
    primary: 'bg-brand-600 text-white hover:bg-brand-700 shadow-sm shadow-brand-600/20 disabled:bg-brand-300',
    secondary: 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 hover:border-slate-300 disabled:text-slate-400',
    ghost: 'text-slate-600 hover:bg-slate-100 disabled:text-slate-300',
    danger: 'bg-white text-rose-600 border border-rose-200 hover:bg-rose-50 disabled:text-rose-300',
    dark: 'bg-slate-900 text-white hover:bg-slate-800 disabled:bg-slate-400',
    success: 'bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-emerald-300',
  };
  const s = { sm: 'h-8 px-2.5 text-xs gap-1.5 rounded-lg', md: 'h-10 px-3.5 text-sm gap-2 rounded-xl', lg: 'h-12 px-5 text-[15px] gap-2 rounded-xl' }[size];
  return (
    <button
      type="button"
      className={cx('inline-flex items-center justify-center font-semibold transition-colors disabled:cursor-not-allowed whitespace-nowrap select-none', v[variant], s, className)}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

export function IconButton({ className, title, children, active, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      className={cx(
        'inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed',
        active ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx('rounded-2xl border border-slate-200/80 bg-white shadow-soft', className)} {...rest}>
      {children}
    </div>
  );
}

export function SectionTitle({ title, subtitle, right, icon }: { title: string; subtitle?: string; right?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0">
        {icon && <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">{icon}</div>}
        <div className="min-w-0">
          <h2 className="text-base font-bold text-slate-900">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
        </div>
      </div>
      {right}
    </div>
  );
}

export function PageHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-sm text-slate-500 sm:text-[15px]">{subtitle}</p>}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

export function Field({ label, hint, children, className }: { label: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1.5 block text-xs font-semibold text-slate-600">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-400">{hint}</span>}
    </label>
  );
}

export const inputCls =
  'w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-brand-400 focus:ring-4 focus:ring-brand-100';

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(inputCls, props.className)} />;
}

export function Select({ options, value, onChange, className }: { options: { value: string; label: string }[]; value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={cx(inputCls, 'pr-8', className)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Segmented<T extends string>({ value, onChange, options, className, size = 'md' }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode; title?: string }[]; className?: string; size?: 'sm' | 'md' }) {
  return (
    <div className={cx('inline-flex rounded-xl bg-slate-100 p-1', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cx(
            'flex-1 rounded-lg font-semibold transition-all whitespace-nowrap inline-flex items-center justify-center gap-1.5',
            size === 'sm' ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-sm',
            value === o.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="flex w-full items-start gap-3 text-left">
      <span className={cx('mt-0.5 relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors', checked ? 'bg-brand-600' : 'bg-slate-300')}>
        <span className={cx('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all', checked ? 'left-[18px]' : 'left-0.5')} />
      </span>
      <span>
        <span className="block text-sm font-semibold text-slate-700">{label}</span>
        {description && <span className="block text-xs text-slate-500">{description}</span>}
      </span>
    </button>
  );
}

export function Slider({ label, value, min, max, step = 1, onChange, unit = '', format }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; unit?: string; format?: (v: number) => string }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="font-semibold text-slate-600">{label}</span>
        <span className="tabular-nums text-slate-500">{format ? format(value) : `${Number.isInteger(step) ? value : value.toFixed(step < 0.1 ? 2 : 1)}${unit}`}</span>
      </div>
      <input type="range" className="w-full" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} />
    </div>
  );
}

export function NumberField({ label, value, onChange, step = 0.5, min, max, unit = 'mm' }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; unit?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-semibold text-slate-500">{label}</span>
      <div className="flex h-9 items-center rounded-lg border border-slate-200 bg-white pr-2 focus-within:border-brand-400 focus-within:ring-2 focus-within:ring-brand-100">
        <input
          type="number"
          className="h-full w-full min-w-0 rounded-lg bg-transparent px-2 text-sm tabular-nums outline-none"
          value={Number.isFinite(value) ? Math.round(value * 10) / 10 : 0}
          step={step}
          min={min}
          max={max}
          onChange={(e) => {
            const v = parseFloat(e.target.value);
            if (!Number.isNaN(v)) onChange(v);
          }}
        />
        <span className="text-[11px] text-slate-400">{unit}</span>
      </div>
    </label>
  );
}

export function ColorField({ label, value, onChange, allowNone, swatches = true }: { label?: string; value: string; onChange: (v: string) => void; allowNone?: boolean; swatches?: boolean }) {
  const none = value === 'none' || value === 'transparent';
  return (
    <div>
      {label && <span className="mb-1.5 block text-xs font-semibold text-slate-600">{label}</span>}
      <div className="flex items-center gap-2">
        <div className={cx('relative h-9 w-11 shrink-0 overflow-hidden rounded-lg border border-slate-200', none && 'checker')}>
          <input type="color" value={none || !isHexColor(value) ? '#ffffff' : value} onChange={(e) => onChange(e.target.value)} className="absolute -inset-1 h-12 w-14 cursor-pointer opacity-100" style={{ opacity: none ? 0 : 1 }} />
        </div>
        <input
          className={cx(inputCls, 'h-9 font-mono text-xs uppercase')}
          value={none ? 'NINGUNO' : value}
          onChange={(e) => {
            const v = e.target.value.trim();
            if (isHexColor(v)) onChange(v);
          }}
          onBlur={(e) => {
            if (!isHexColor(e.target.value) && !none) e.target.value = value;
          }}
        />
        {allowNone && (
          <button type="button" title="Sin color" onClick={() => onChange('none')} className={cx('h-9 w-9 shrink-0 rounded-lg border checker', none ? 'border-brand-500 ring-2 ring-brand-200' : 'border-slate-200')} />
        )}
      </div>
      {swatches && (
        <div className="mt-2 flex flex-wrap gap-1">
          {SWATCHES.map((c) => (
            <button
              key={c}
              type="button"
              title={c}
              onClick={() => onChange(c)}
              className={cx('h-5 w-5 rounded-md border transition-transform hover:scale-110', value.toLowerCase() === c ? 'border-brand-500 ring-2 ring-brand-200' : 'border-black/10')}
              style={{ background: c }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function Badge({ children, tone = 'slate', className }: { children: React.ReactNode; tone?: 'slate' | 'green' | 'amber' | 'red' | 'brand' | 'blue'; className?: string }) {
  const t = {
    slate: 'bg-slate-100 text-slate-600',
    green: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
    amber: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
    red: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
    brand: 'bg-brand-50 text-brand-700 ring-1 ring-brand-200',
    blue: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200',
  }[tone];
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold', t, className)}>{children}</span>;
}

export function Alert({ tone = 'info', title, children, className }: { tone?: 'info' | 'warning' | 'error' | 'success'; title?: string; children?: React.ReactNode; className?: string }) {
  const map = {
    info: { cls: 'bg-sky-50 border-sky-200 text-sky-900', Icon: Info, ic: 'text-sky-500' },
    warning: { cls: 'bg-amber-50 border-amber-200 text-amber-900', Icon: TriangleAlert, ic: 'text-amber-500' },
    error: { cls: 'bg-rose-50 border-rose-200 text-rose-900', Icon: TriangleAlert, ic: 'text-rose-500' },
    success: { cls: 'bg-emerald-50 border-emerald-200 text-emerald-900', Icon: CircleCheck, ic: 'text-emerald-500' },
  }[tone];
  const { Icon } = map;
  return (
    <div className={cx('flex gap-3 rounded-xl border p-3 text-sm', map.cls, className)}>
      <Icon className={cx('mt-0.5 h-4 w-4 shrink-0', map.ic)} />
      <div className="min-w-0">
        {title && <div className="font-semibold">{title}</div>}
        {children && <div className={cx(title && 'mt-0.5', 'opacity-90 [&_a]:underline')}>{children}</div>}
      </div>
    </div>
  );
}

export function LinkChecks({ analysis, compact }: { analysis: LinkAnalysis; compact?: boolean }) {
  if (analysis.level === 'empty') return null;
  const tone = analysis.level === 'valid' ? 'green' : analysis.level === 'warning' ? 'amber' : 'red';
  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={tone}>
          {analysis.level === 'valid' ? <CircleCheck className="h-3 w-3" /> : <TriangleAlert className="h-3 w-3" />}
          {analysis.summary}
        </Badge>
        <span className="text-xs text-slate-500">{analysis.kind}</span>
      </div>
      {!compact && (
        <ul className="space-y-1">
          {analysis.checks.map((c, i) => (
            <li key={i} className="flex items-start gap-2 text-xs">
              <span className={cx('mt-0.5 inline-block h-3.5 w-3.5 shrink-0 rounded-full text-center text-[9px] font-bold leading-[14px] text-white', c.status === 'pass' ? 'bg-emerald-500' : c.status === 'warn' ? 'bg-amber-500' : 'bg-rose-500')}>
                {c.status === 'pass' ? '✓' : '!'}
              </span>
              <span className="text-slate-600">
                <span className="font-semibold text-slate-700">{c.label}</span>
                {c.detail && <span className="break-all"> — {c.detail}</span>}
              </span>
            </li>
          ))}
          {analysis.suggestion && <li className="text-xs text-slate-500">💡 {analysis.suggestion}</li>}
        </ul>
      )}
    </div>
  );
}

export function FileDrop({ onFile, accept = 'image/*', label, preview, onClear, small }: { onFile: (f: File) => void; accept?: string; label: string; preview?: string; onClear?: () => void; small?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer.files?.[0];
        if (f) onFile(f);
      }}
      className={cx('group relative flex items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-3 transition hover:border-brand-400 hover:bg-brand-50/40', small && 'p-2')}
    >
      <input ref={ref} type="file" accept={accept} className="hidden" onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) onFile(f);
        e.target.value = '';
      }} />
      <div className={cx('flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white ring-1 ring-slate-200 checker', small ? 'h-10 w-10' : 'h-14 w-14')}>
        {preview ? <img src={preview} alt="" className="h-full w-full object-contain" /> : <Upload className="h-5 w-5 text-slate-400" />}
      </div>
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => ref.current?.click()} className="text-sm font-semibold text-brand-700 hover:underline">
          {preview ? 'Cambiar archivo' : label}
        </button>
        <p className="text-xs text-slate-500">PNG, JPG, SVG o WebP · arrastra y suelta</p>
      </div>
      {preview && onClear && (
        <IconButton title="Quitar" onClick={onClear}>
          <Trash2 className="h-4 w-4" />
        </IconButton>
      )}
    </div>
  );
}

export function EmptyState({ icon, title, text, action }: { icon: React.ReactNode; title: string; text: string; action?: React.ReactNode }) {
  return (
    <Card className="flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">{icon}</div>
      <h3 className="text-lg font-bold text-slate-900">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-slate-500">{text}</p>
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </Card>
  );
}

export function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <IconButton title="Cerrar" onClick={onClick}>
      <X className="h-4 w-4" />
    </IconButton>
  );
}
