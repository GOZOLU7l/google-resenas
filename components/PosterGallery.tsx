import React, { useState } from 'react';
import { FileCode2, FileImage, FileText, Loader2, PenTool, QrCode, Rotate3d } from 'lucide-react';
import { getProduct } from '../lib/product';
import type { Design } from '../types';
import PosterSVG from './PosterSVG';
import { canvasToBlob, exportPDF, exportSVGString, renderDesignCanvas } from '../lib/exporter';
import { getFormat } from '../lib/catalog';
import { downloadBlob, formatDate, slugify } from '../lib/utils';
import { Alert, Badge, Button, Card, EmptyState } from './ui';

export interface PosterRow {
  id: string;
  name: string;
  status: 'draft' | 'active' | 'archived';
  updatedAt: string;
  design: Design;
  companyName?: string;
}

const STATUS: Record<PosterRow['status'], { label: string; tone: 'green' | 'amber' | 'slate' }> = {
  active: { label: 'Activo', tone: 'green' },
  draft: { label: 'Borrador', tone: 'amber' },
  archived: { label: 'Archivado', tone: 'slate' },
};

/** Galería de carteles con descarga en PNG (300 ppp), SVG y PDF listo para imprimir. */
export default function PosterGallery({ rows, onOpen, onPreview, emptyText }: { rows: PosterRow[]; onOpen?: (r: PosterRow) => void; onPreview?: (r: PosterRow) => void; emptyText?: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(`No se pudo generar el archivo: ${(e as Error).message}`);
    }
    setBusy(null);
  };

  if (!rows.length)
    return <EmptyState icon={<QrCode className="h-6 w-6" />} title="Aún no hay carteles" text={emptyText ?? 'Cuando el administrador diseñe tus carteles NFC + QR aparecerán aquí para descargarlos e imprimirlos.'} />;

  return (
    <div className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((r) => {
          const base = slugify(r.name || 'cartel');
          const btn = (kind: 'png' | 'svg' | 'pdf', label: string, Icon: typeof FileImage, fn: () => Promise<void>) => (
            <Button key={kind} size="sm" disabled={!!busy} onClick={() => run(`${r.id}${kind}`, fn)} icon={busy === `${r.id}${kind}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Icon className="h-3.5 w-3.5" />}>
              {label}
            </Button>
          );
          return (
            <Card key={r.id} className="flex overflow-hidden">
              <div className="flex w-32 shrink-0 items-center justify-center bg-slate-100 p-3">
                <PosterSVG design={r.design} mode="thumb" className="h-36 w-auto max-w-full rounded shadow-md" />
              </div>
              <div className="flex min-w-0 flex-1 flex-col p-3.5">
                <div className="truncate text-sm font-bold text-slate-900">{r.name || 'Sin nombre'}</div>
                {r.companyName && <div className="truncate text-xs text-slate-500">{r.companyName}</div>}
                <div className="mt-0.5 text-xs text-slate-500">{getFormat(r.design.formatId)?.name ?? `${r.design.width}×${r.design.height} mm`}</div>
                <div className="text-[11px] text-slate-400">Editado {formatDate(new Date(r.updatedAt).getTime())}</div>
                <div className="mt-1.5"><Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge></div>
                <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
                  {onOpen && <Button size="sm" variant="primary" onClick={() => onOpen(r)} icon={<PenTool className="h-3.5 w-3.5" />}>Editar</Button>}
                  {onPreview && <Button size="sm" data-testid={`preview3d-${r.id}`} onClick={() => onPreview(r)} icon={<Rotate3d className="h-3.5 w-3.5" />}>Vista 3D{r.design.product ? ` · ${getProduct(r.design.product.model).label}` : ''}</Button>}
                  {btn('png', 'PNG', FileImage, async () => downloadBlob(await canvasToBlob((await renderDesignCanvas(r.design, 300, 0)).canvas), `${base}.png`))}
                  {btn('svg', 'SVG', FileCode2, async () => downloadBlob(new Blob([(await exportSVGString(r.design, 0)).svg], { type: 'image/svg+xml' }), `${base}.svg`))}
                  {btn('pdf', 'PDF', FileText, async () => downloadBlob((await exportPDF(r.design, { dpi: 300, bleed: 3, cropMarks: true, sheet: 'single' })).blob, `${base}.pdf`))}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

/** Convierte filas de `qr_codes` en filas de la galería (ignorando diseños corruptos). */
export function toPosterRows(data: { id: string; name: string; status: string; updated_at: string; design_data: unknown; companies?: { business_name: string } | null }[]): PosterRow[] {
  return data
    .filter((r) => r.design_data && typeof r.design_data === 'object' && Array.isArray((r.design_data as Design).elements))
    .map((r) => ({ id: r.id, name: r.name, status: r.status as PosterRow['status'], updatedAt: r.updated_at, design: { ...(r.design_data as Design), id: r.id }, companyName: r.companies?.business_name }));
}
