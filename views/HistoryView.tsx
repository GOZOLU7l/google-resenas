import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Download, FileDown, History, PenTool, Rotate3d, Search, Trash2, Upload, LayoutTemplate, Check, X, HardDriveDownload } from 'lucide-react';
import { useStore } from '../store';
import { loadLegacyDesigns } from '../lib/storage';
import PosterSVG from '../components/PosterSVG';
import { getFormat } from '../lib/catalog';
import { getTemplate } from '../lib/templates';
import { analyzeReviewLink } from '../lib/link';
import { downloadBlob, formatDate, slugify } from '../lib/utils';
import type { Design } from '../types';
import { Badge, Button, Card, EmptyState, IconButton, PageHeader, Segmented, TextInput, cx } from '../components/ui';

export default function HistoryView() {
  const { designs, openDesign, duplicateDesign, deleteDesign, importDesigns, replaceDesign, currentId, go, toast } = useStore();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'recent' | 'name' | 'created'>('recent');
  const [confirm, setConfirm] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [legacy, setLegacy] = useState<Design[]>([]);
  useEffect(() => {
    loadLegacyDesigns().then(setLegacy);
  }, []);

  const list = useMemo(() => {
    const f = designs.filter((d) => !q || `${d.name} ${d.businessName}`.toLowerCase().includes(q.toLowerCase()));
    return f.sort((a, b) => (sort === 'recent' ? b.updatedAt - a.updatedAt : sort === 'created' ? b.createdAt - a.createdAt : a.name.localeCompare(b.name, 'es')));
  }, [designs, q, sort]);

  const exportJSON = (items: Design[], name: string) => {
    downloadBlob(new Blob([JSON.stringify({ app: 'ReseñaTap', version: 1, exportedAt: new Date().toISOString(), designs: items }, null, 2)], { type: 'application/json' }), name);
  };

  return (
    <div>
      <PageHeader
        title="Historial de diseños"
        subtitle="Los diseños de esta empresa se guardan automáticamente en la nube y siguen siendo editables."
        right={
          <>
            {!!legacy.length && (
              <Button
                title="Copia a esta empresa los diseños que la versión anterior guardaba solo en este navegador"
                onClick={() => {
                  const n = importDesigns(legacy);
                  toast(`${n} diseño(s) del navegador copiados a esta empresa.`);
                }}
                icon={<HardDriveDownload className="h-4 w-4" />}
              >
                Traer del navegador ({legacy.length})
              </Button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try {
                  const data = JSON.parse(await f.text());
                  const items = Array.isArray(data) ? data : Array.isArray(data.designs) ? data.designs : [data];
                  const n = importDesigns(items);
                  toast(n ? `${n} diseño(s) importado(s).` : 'El archivo no contiene diseños válidos.', n ? 'success' : 'error');
                } catch {
                  toast('No se pudo leer el archivo JSON.', 'error');
                }
              }}
            />
            <Button onClick={() => fileRef.current?.click()} icon={<Upload className="h-4 w-4" />}>
              Importar
            </Button>
            <Button disabled={!designs.length} onClick={() => exportJSON(designs, `resenatap-respaldo-${new Date().toISOString().slice(0, 10)}.json`)} icon={<Download className="h-4 w-4" />}>
              Copia de seguridad
            </Button>
            <Button variant="primary" onClick={() => go('templates')} icon={<LayoutTemplate className="h-4 w-4" />}>
              Nuevo diseño
            </Button>
          </>
        }
      />

      {!designs.length ? (
        <EmptyState
          icon={<History className="h-6 w-6" />}
          title="Todavía no tienes diseños"
          text="Cuando crees un cartel aparecerá aquí. Puedes volver a abrirlo, duplicarlo o exportarlo cuando quieras."
          action={<Button variant="primary" onClick={() => go('templates')}>Crear mi primer cartel</Button>}
        />
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre…" className="pl-9" />
            </div>
            <Segmented value={sort} onChange={setSort} options={[{ value: 'recent', label: 'Recientes' }, { value: 'created', label: 'Creación' }, { value: 'name', label: 'Nombre' }]} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((d) => {
              const link = analyzeReviewLink(d.link);
              return (
                <Card key={d.id} className={cx('flex overflow-hidden', d.id === currentId && 'ring-2 ring-brand-400')}>
                  <button onClick={() => openDesign(d.id)} className="flex w-36 shrink-0 items-center justify-center bg-slate-100 p-3">
                    <PosterSVG design={d} mode="thumb" className="h-40 w-auto max-w-full rounded shadow-md" />
                  </button>
                  <div className="flex min-w-0 flex-1 flex-col p-4">
                    <input
                      value={d.name}
                      onChange={(e) => replaceDesign({ ...d, name: e.target.value })}
                      className="w-full rounded bg-transparent text-sm font-bold text-slate-900 outline-none focus:bg-slate-50"
                    />
                    <div className="mt-1 text-xs text-slate-500">
                      {getTemplate(d.templateId).name} · {getFormat(d.formatId)?.name ?? `${d.width}×${d.height} mm`}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">Editado {formatDate(d.updatedAt)}</div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {d.id === currentId && <Badge tone="brand">Abierto</Badge>}
                      <Badge tone={link.level === 'valid' ? 'green' : link.level === 'warning' ? 'amber' : 'red'}>
                        {link.level === 'valid' ? 'Enlace válido' : link.level === 'warning' ? 'Enlace a revisar' : link.level === 'empty' ? 'Sin enlace' : 'Enlace inválido'}
                      </Badge>
                    </div>
                    <div className="mt-auto flex flex-wrap items-center gap-1 pt-3">
                      <Button size="sm" variant="primary" onClick={() => openDesign(d.id)} icon={<PenTool className="h-3.5 w-3.5" />}>
                        Editar
                      </Button>
                      <IconButton title="Vista 3D" onClick={() => openDesign(d.id, 'preview')}>
                        <Rotate3d className="h-4 w-4" />
                      </IconButton>
                      <IconButton title="Exportar" onClick={() => openDesign(d.id, 'export')}>
                        <FileDown className="h-4 w-4" />
                      </IconButton>
                      <IconButton title="Duplicar" onClick={() => { duplicateDesign(d.id); toast('Diseño duplicado.'); }}>
                        <Copy className="h-4 w-4" />
                      </IconButton>
                      <IconButton title="Descargar como JSON editable" onClick={() => exportJSON([d], `${slugify(d.name)}.json`)}>
                        <Download className="h-4 w-4" />
                      </IconButton>
                      {confirm === d.id ? (
                        <span className="ml-auto flex items-center gap-1 rounded-lg bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700">
                          ¿Eliminar?
                          <IconButton title="Confirmar" className="h-7 w-7 text-rose-600" onClick={() => { deleteDesign(d.id); setConfirm(null); toast('Diseño eliminado.', 'info'); }}>
                            <Check className="h-4 w-4" />
                          </IconButton>
                          <IconButton title="Cancelar" className="h-7 w-7" onClick={() => setConfirm(null)}>
                            <X className="h-4 w-4" />
                          </IconButton>
                        </span>
                      ) : (
                        <IconButton title="Eliminar" className="ml-auto text-rose-500 hover:bg-rose-50" onClick={() => setConfirm(d.id)}>
                          <Trash2 className="h-4 w-4" />
                        </IconButton>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
