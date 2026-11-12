import React, { useCallback, useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { errMsg, supabase } from '../lib/supabase';
import { Alert, Card } from './ui';
import { HBars, SCAN_SERIES, SegmentedBar, SeriesChart, StatTile, VIZ, fmtNum } from './charts';

export interface CompanyStats {
  scans_total: number;
  scans_30d: number;
  scans_qr: number;
  scans_nfc: number;
  scans_by_day: { day: string; qr: number; nfc: number; link: number }[];
  posters: number;
  links: number;
  nfc_tags: number;
  feedback_total: number;
  feedback_avg: number | null;
  feedback_dist: Record<'1' | '2' | '3' | '4' | '5', number>;
  sentiment: { positive: number; neutral: number; negative: number };
  feedback_by_week: { week: string; avg: number; n: number }[];
  google: { status: string; last_sync_at?: string | null; last_error?: string | null };
}

export function useCompanyStats(companyId: string) {
  const [stats, setStats] = useState<CompanyStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('company_dashboard_stats', { p_company: companyId });
    if (e) setError(errMsg(e));
    else {
      setError(null);
      setStats(data as CompanyStats);
    }
  }, [companyId]);
  useEffect(() => {
    setStats(null);
    reload();
  }, [reload]);
  return { stats, error, reload };
}

export const GOOGLE_STATUS: Record<string, { label: string; tone: 'green' | 'amber' | 'red' | 'slate' }> = {
  connected: { label: 'Conectado', tone: 'green' },
  pending: { label: 'Pendiente', tone: 'amber' },
  revoked: { label: 'Autorización revocada', tone: 'red' },
  error: { label: 'Con errores', tone: 'red' },
  not_configured: { label: 'Sin conectar', tone: 'slate' },
};

export function StatsError({ error }: { error: string | null }) {
  return error ? <Alert tone="error" title="No se pudieron cargar las estadísticas">{error}</Alert> : null;
}

/** Aperturas de QR y NFC por día. Una apertura no equivale a una reseña publicada. */
export function ScansChart({ stats }: { stats: CompanyStats }) {
  return (
    <Card className="p-5">
      <h3 className="font-bold text-slate-900">Aperturas del enlace · últimos 30 días</h3>
      <p className="mb-3 text-xs text-slate-500">Cada apertura es una persona que abrió el enlace desde el QR o la etiqueta NFC. No significa que haya publicado una reseña.</p>
      <SeriesChart type="column" stacked series={SCAN_SERIES} points={stats.scans_by_day.map((d) => ({ x: d.day, v: { qr: d.qr + d.link, nfc: d.nfc } }))} emptyText="Aún no hay aperturas registradas." />
    </Card>
  );
}

export function RatingCharts({ stats }: { stats: CompanyStats }) {
  const total = stats.feedback_total;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-5">
        <h3 className="font-bold text-slate-900">Distribución de puntuaciones</h3>
        <p className="mb-4 text-xs text-slate-500">Comentarios propios con consentimiento ({total}).</p>
        {total ? (
          <HBars items={[5, 4, 3, 2, 1].map((n) => ({ label: <span className="inline-flex items-center gap-1">{n} <Star className="h-3 w-3 fill-amber-400 text-amber-400" /></span>, value: stats.feedback_dist[String(n) as '1'] ?? 0, sub: `${n} ${n === 1 ? 'estrella' : 'estrellas'}` }))} />
        ) : (
          <div className="rounded-xl bg-slate-50 py-10 text-center text-sm text-slate-400">Aún no hay comentarios.</div>
        )}
        <div className="mt-5">
          <div className="mb-2 text-xs font-semibold text-slate-600">Sentimiento orientativo <span className="font-normal text-slate-400">(según la puntuación: 4-5 positivo · 3 neutro · 1-2 negativo)</span></div>
          <SegmentedBar
            parts={[
              { key: 'p', name: 'Positivo', value: stats.sentiment.positive, color: VIZ.s1 },
              { key: 'n', name: 'Neutro', value: stats.sentiment.neutral, color: VIZ.neutral },
              { key: 'x', name: 'Negativo', value: stats.sentiment.negative, color: VIZ.negative },
            ]}
          />
        </div>
      </Card>
      <Card className="p-5">
        <h3 className="font-bold text-slate-900">Evolución de la puntuación media</h3>
        <p className="mb-3 text-xs text-slate-500">Promedio semanal de comentarios propios · últimas 12 semanas.</p>
        <SeriesChart
          type="line"
          series={[{ key: 'avg', name: 'Promedio', color: VIZ.s1 }]}
          points={stats.feedback_by_week.map((w) => ({ x: w.week, v: { avg: Number(w.avg) } }))}
          yMin={1}
          yMax={5}
          decimals={1}
          height={200}
          emptyText="Se mostrará cuando haya comentarios."
        />
      </Card>
    </div>
  );
}

export function KpiRow({ stats }: { stats: CompanyStats }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatTile label="Puntuación media (comentarios propios)" value={stats.feedback_avg ? <span className="inline-flex items-center gap-1.5">{Number(stats.feedback_avg).toFixed(1)} <Star className="h-5 w-5 fill-amber-400 text-amber-400" /></span> : '—'} sub={`${fmtNum(stats.feedback_total)} comentario(s)`} />
      <StatTile label="Aperturas · 30 días" value={fmtNum(stats.scans_30d)} sub={`${fmtNum(stats.scans_total)} en total`} />
      <StatTile label="Por QR / por NFC" value={`${fmtNum(stats.scans_qr)} / ${fmtNum(stats.scans_nfc)}`} sub="aperturas del enlace" />
      <StatTile label="Carteles · etiquetas NFC" value={`${fmtNum(stats.posters)} · ${fmtNum(stats.nfc_tags)}`} sub={`${stats.links} enlace(s) activo(s)`} />
    </div>
  );
}
