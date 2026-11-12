// Gráficos SVG ligeros e interactivos (sin dependencias). Marcas finas, tooltip al pasar el cursor,
// leyenda cuando hay 2+ series y vista de tabla accesible. Paleta categórica validada (azul, naranja, …).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { cx } from './ui';

export const VIZ = {
  s1: '#2a78d6', // azul
  s2: '#eb6834', // naranja
  s3: '#1baf7a', // aqua
  neutral: '#898781',
  negative: '#e34948',
  grid: '#e1e0d9',
  axis: '#c3c2b7',
  ink: '#0b0b0b',
  ink2: '#52514e',
  muted: '#898781',
  surface: '#ffffff',
  seq: ['#cde2fb', '#9ec5f4', '#6da7ec', '#3987e5', '#2a78d6', '#1c5cab'],
};

export interface Series {
  key: string;
  name: string;
  color: string;
}
export interface Point {
  x: string; // etiqueta del eje (YYYY-MM-DD, YYYY-MM…)
  v: Record<string, number>;
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export function fmtX(x: string) {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(x);
  if (!m) return x;
  return m[3] ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : `${MONTHS[Number(m[2]) - 1]} ${m[1].slice(2)}`;
}
export const fmtNum = (n: number, d = 0) => n.toLocaleString('es', { maximumFractionDigits: d, minimumFractionDigits: 0 });

/** Tope del eje: 4 intervalos de un tamaño «redondo» (1, 2, 5, 10 × 10ⁿ) para que las marcas sean enteros limpios. */
function niceMax(max: number) {
  if (max <= 4) return 4;
  const raw = max / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? 10 * p;
  return step * 4;
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.floor(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export function Legend({ series }: { series: Series[] }) {
  if (series.length < 2) return null;
  return (
    <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      {series.map((s) => (
        <span key={s.key} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} /> {s.name}
        </span>
      ))}
    </div>
  );
}

/** Línea/columnas en el tiempo. Un eje, leyenda si hay 2+ series, tooltip con cruz al pasar el cursor. */
export function SeriesChart({
  points, series, type = 'line', stacked = false, height = 220, yMin = 0, yMax, decimals = 0, emptyText = 'Sin datos todavía.',
}: {
  points: Point[]; series: Series[]; type?: 'line' | 'column'; stacked?: boolean; height?: number; yMin?: number; yMax?: number; decimals?: number; emptyText?: string;
}) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const m = { l: 38, r: 12, t: 10, b: 24 };
  const iw = W - m.l - m.r;
  const ih = height - m.t - m.b;
  const totals = points.map((p) => (stacked ? series.reduce((a, s) => a + (p.v[s.key] ?? 0), 0) : Math.max(...series.map((s) => p.v[s.key] ?? 0))));
  const hasData = points.some((p) => series.some((s) => (p.v[s.key] ?? 0) > 0));
  const top = yMax ?? niceMax(Math.max(...totals, 1));
  const y = (v: number) => m.t + ih - ((v - yMin) / (top - yMin)) * ih;
  const n = points.length;
  const step = type === 'column' ? iw / Math.max(n, 1) : iw / Math.max(n - 1, 1);
  const cx0 = (i: number) => (type === 'column' ? m.l + step * (i + 0.5) : n === 1 ? m.l + iw / 2 : m.l + step * i);
  const ticks = [0, 1, 2, 3, 4].map((k) => yMin + ((top - yMin) * k) / 4);
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 70))));

  const table = useMemo(() => points.map((p) => ({ x: p.x, ...Object.fromEntries(series.map((s) => [s.name, p.v[s.key] ?? 0])) })), [points, series]);
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left - m.l;
    const i = type === 'column' ? Math.floor(px / step) : Math.round(px / step);
    setHover(i >= 0 && i < n ? i : null);
  };
  const barW = Math.min(24, Math.max(3, step - 2));

  return (
    <div ref={ref} className="relative w-full">
      <Legend series={series} />
      {!hasData ? (
        <div className="flex items-center justify-center rounded-xl bg-slate-50 text-sm text-slate-400" style={{ height }}>{emptyText}</div>
      ) : (
        <>
          <svg width={W} height={height} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={series.map((s) => s.name).join(', ')} className="touch-pan-y">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} stroke={t === yMin ? VIZ.axis : VIZ.grid} strokeWidth={1} />
                <text x={m.l - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill={VIZ.muted}>{fmtNum(t, decimals)}</text>
              </g>
            ))}
            {points.map((p, i) => (i % every === 0 || i === n - 1 ? <text key={p.x} x={cx0(i)} y={height - 6} textAnchor={i === n - 1 && n > 1 && cx0(i) > W - m.r - 26 ? 'end' : 'middle'} fontSize={11} fill={VIZ.muted}>{fmtX(p.x)}</text> : null))}

            {type === 'column' &&
              points.map((p, i) => {
                let acc = 0;
                return (
                  <g key={p.x} opacity={hover === null || hover === i ? 1 : 0.55}>
                    {series.map((s, si) => {
                      const v = p.v[s.key] ?? 0;
                      if (!v) return null;
                      const w = stacked ? barW : barW / series.length;
                      const x = stacked ? cx0(i) - barW / 2 : cx0(i) - barW / 2 + si * w;
                      const y0 = stacked ? y(acc + v) : y(v);
                      const h = (stacked ? y(acc) : y(0)) - y0 - (stacked ? 2 : 0);
                      acc += v;
                      const last = stacked ? si === series.length - 1 || series.slice(si + 1).every((q) => !(p.v[q.key] ?? 0)) : true;
                      return <path key={s.key} d={roundTop(x, y0, w - (stacked ? 0 : 1), Math.max(h, 1), last ? 4 : 0)} fill={s.color} />;
                    })}
                  </g>
                );
              })}

            {type === 'line' &&
              series.map((s) => {
                const pts = points.map((p, i) => [cx0(i), y(p.v[s.key] ?? 0)] as const);
                const d = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ');
                const last = pts[pts.length - 1];
                return (
                  <g key={s.key}>
                    {series.length === 1 && n > 1 && <path d={`${d} L${last[0]},${y(yMin)} L${pts[0][0]},${y(yMin)} Z`} fill={s.color} opacity={0.1} />}
                    <path d={d} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                    <circle cx={last[0]} cy={last[1]} r={4} fill={s.color} stroke={VIZ.surface} strokeWidth={2} />
                    {hover !== null && <circle cx={pts[hover][0]} cy={pts[hover][1]} r={5} fill={s.color} stroke={VIZ.surface} strokeWidth={2} />}
                  </g>
                );
              })}

            {hover !== null && type === 'line' && <line x1={cx0(hover)} x2={cx0(hover)} y1={m.t} y2={m.t + ih} stroke={VIZ.axis} strokeWidth={1} />}
          </svg>
          {hover !== null && (
            <div
              className="pointer-events-none absolute z-10 min-w-[120px] rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs shadow-lg"
              style={{ left: Math.min(Math.max(cx0(hover) + 12, 4), W - 150), top: 18 }}
            >
              <div className="mb-1 font-semibold text-slate-800">{fmtX(points[hover].x)}</div>
              {series.map((s) => (
                <div key={s.key} className="flex items-center justify-between gap-3 text-slate-600">
                  <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />{s.name}</span>
                  <b className="tabular-nums text-slate-900">{fmtNum(points[hover].v[s.key] ?? 0, decimals)}</b>
                </div>
              ))}
            </div>
          )}
          <DataTable rows={table} />
        </>
      )}
    </div>
  );
}

/** Rectángulo con esquinas superiores redondeadas (el extremo del dato) y base cuadrada. */
function roundTop(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h} L${x},${y + rr} Q${x},${y} ${x + rr},${y} L${x + w - rr},${y} Q${x + w},${y} ${x + w},${y + rr} L${x + w},${y + h} Z`;
}

export function DataTable({ rows }: { rows: Record<string, string | number>[] }) {
  if (!rows.length) return null;
  const cols = Object.keys(rows[0]);
  return (
    <details className="mt-1 text-xs text-slate-500">
      <summary className="cursor-pointer select-none py-1 font-semibold">Ver como tabla</summary>
      <div className="max-h-48 overflow-auto rounded-lg border border-slate-200">
        <table className="w-full text-left">
          <thead className="sticky top-0 bg-slate-50 text-slate-600">
            <tr>{cols.map((c) => <th key={c} className="px-2 py-1 font-semibold">{c === 'x' ? 'Fecha' : c}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-slate-100">{cols.map((c) => <td key={c} className="px-2 py-1 tabular-nums">{c === 'x' ? fmtX(String(r[c])) : r[c]}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** Barras horizontales finas: etiqueta, barra con extremo redondeado desde la línea base y valor en la punta. */
export function HBars({ items, unit = '', color = VIZ.s1, labelWidth = 'w-14' }: { items: { label: React.ReactNode; value: number; sub?: string; color?: string }[]; unit?: string; color?: string; labelWidth?: string }) {
  const max = Math.max(...items.map((i) => i.value), 1);
  const total = items.reduce((a, i) => a + i.value, 0);
  const [tip, setTip] = useState<number | null>(null);
  return (
    <div className="space-y-2" onMouseLeave={() => setTip(null)}>
      {items.map((it, i) => (
        <div key={i} className="relative flex items-center gap-3 text-sm" onMouseEnter={() => setTip(i)} onFocus={() => setTip(i)} tabIndex={0} onBlur={() => setTip(null)}>
          <div className={cx(labelWidth, 'shrink-0 text-slate-600')}>{it.label}</div>
          <div className="relative h-4 flex-1">
            <div className="absolute inset-y-0 left-0 rounded-r" style={{ width: `${(it.value / max) * 100}%`, minWidth: it.value ? 3 : 0, background: it.color ?? color, borderRadius: '0 4px 4px 0', opacity: tip === null || tip === i ? 1 : 0.6 }} />
          </div>
          <div className="w-10 shrink-0 text-right tabular-nums font-semibold text-slate-800">{fmtNum(it.value)}</div>
          {tip === i && (
            <div className="pointer-events-none absolute -top-8 right-0 z-10 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs shadow-lg">
              {it.sub ?? `${fmtNum(it.value)}${unit}`} · {total ? Math.round((it.value / total) * 100) : 0}%
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** Una totalidad dividida en partes (p. ej. sentimiento). Barra fina; la leyenda nombra las partes. */
export function SegmentedBar({ parts }: { parts: { key: string; name: string; value: number; color: string }[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  const [tip, setTip] = useState<string | null>(null);
  if (!total) return <div className="h-2 rounded-full bg-slate-100" />;
  return (
    <div>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.name}: ${p.value}`).join(', ')}>
        {parts.filter((p) => p.value > 0).map((p) => (
          <div key={p.key} style={{ width: `${(p.value / total) * 100}%`, background: p.color, opacity: tip === null || tip === p.key ? 1 : 0.55 }} onMouseEnter={() => setTip(p.key)} onMouseLeave={() => setTip(null)} title={`${p.name}: ${p.value} (${Math.round((p.value / total) * 100)}%)`} />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        {parts.map((p) => (
          <span key={p.key} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} /> {p.name}
            <b className="tabular-nums text-slate-900">{p.value}</b>
            <span className="text-slate-400">({Math.round((p.value / total) * 100)}%)</span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function StatTile({ label, value, sub, className }: { label: string; value: React.ReactNode; sub?: React.ReactNode; className?: string }) {
  return (
    <div className={cx('rounded-2xl border border-slate-200/80 bg-white p-4 shadow-soft', className)}>
      <div className="text-xs font-semibold text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export const SCAN_SERIES: Series[] = [
  { key: 'qr', name: 'QR', color: VIZ.s1 },
  { key: 'nfc', name: 'NFC', color: VIZ.s2 },
];
