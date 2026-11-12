import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Undo2, Redo2, ZoomIn, ZoomOut, Maximize2, Rotate3d, FileDown, LayoutTemplate, PenTool, SquareDashed, SlidersHorizontal, X,
} from 'lucide-react';
import type { Design, DesignElement } from '../types';
import { useStore } from '../store';
import EditorCanvas from '../components/editor/EditorCanvas';
import LeftPanel, { LEFT_TABS, type LeftTab } from '../components/editor/LeftPanel';
import PropertiesPanel from '../components/editor/PropertiesPanel';
import type { EditorApi } from '../components/editor/types';
import { cloneElement } from '../lib/elements';
import { Button, EmptyState, IconButton, cx } from '../components/ui';

export default function Editor() {
  const { current, go } = useStore();
  if (!current) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <EmptyState
          icon={<PenTool className="h-6 w-6" />}
          title="Aún no hay un diseño abierto"
          text="Elige una plantilla para empezar. Podrás cambiar textos, colores, tipografías, logotipo, fondo y la posición de cada elemento."
          action={
            <>
              <Button variant="primary" onClick={() => go('templates')} icon={<LayoutTemplate className="h-4 w-4" />}>
                Elegir plantilla
              </Button>
              <Button onClick={() => go('history')}>Abrir del historial</Button>
            </>
          }
        />
      </div>
    );
  }
  return <EditorInner key={current.id} />;
}

function EditorInner() {
  const { current, replaceDesign, profile, toast, go } = useStore();
  const design = current as Design;
  const designRef = useRef(design);
  designRef.current = design;

  const [selected, setSelected] = useState<string[]>([]);
  const [zoom, setZoom] = useState(1);
  const [showGuides, setShowGuides] = useState(true);
  const [leftTab, setLeftTab] = useState<LeftTab>('add');
  const [sheet, setSheet] = useState<LeftTab | 'props' | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [focusTextId, setFocusTextId] = useState<{ id: string; n: number } | null>(null);
  const [, setHistVersion] = useState(0);
  const past = useRef<Design[]>([]);
  const future = useRef<Design[]>([]);
  const lastKey = useRef<{ key?: string; t: number }>({ t: 0 });
  const clipboard = useRef<DesignElement[]>([]);

  const commit = useCallback(
    (next: Design, key?: string) => {
      const now = Date.now();
      const coalesce = key && lastKey.current.key === key && now - lastKey.current.t < 900;
      if (!coalesce) {
        past.current.push(designRef.current);
        if (past.current.length > 120) past.current.shift();
      }
      lastKey.current = { key, t: now };
      future.current = [];
      replaceDesign(next);
      setHistVersion((v) => v + 1);
    },
    [replaceDesign],
  );

  const commitDrag = useCallback(
    (before: Design, after: Design) => {
      past.current.push(before);
      future.current = [];
      lastKey.current = { t: 0 };
      replaceDesign(after);
      setHistVersion((v) => v + 1);
    },
    [replaceDesign],
  );

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(designRef.current);
    lastKey.current = { t: 0 };
    replaceDesign(prev);
    setHistVersion((v) => v + 1);
  }, [replaceDesign]);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(designRef.current);
    lastKey.current = { t: 0 };
    replaceDesign(next);
    setHistVersion((v) => v + 1);
  }, [replaceDesign]);

  const api: EditorApi = useMemo(() => {
    const d = design;
    return {
      design: d,
      selected,
      setSelected,
      commit,
      profile,
      toast,
      focusTextId,
      updateEl: (id, patch, key) => commit({ ...designRef.current, elements: designRef.current.elements.map((e) => (e.id === id ? ({ ...e, ...patch } as DesignElement) : e)) }, key),
      updateDesign: (patch, key) => commit({ ...designRef.current, ...patch }, key),
      addElement: (el) => {
        commit({ ...designRef.current, elements: [...designRef.current.elements, el] });
        setSelected([el.id]);
        setSheet((s) => (s ? 'props' : s));
      },
      removeSelected: () => {
        const cur = designRef.current;
        commit({ ...cur, elements: cur.elements.filter((e) => !selected.includes(e.id) || e.locked) });
        setSelected([]);
      },
      duplicateSelected: () => {
        const cur = designRef.current;
        const copies = cur.elements.filter((e) => selected.includes(e.id)).map((e) => cloneElement(e));
        if (!copies.length) return;
        commit({ ...cur, elements: [...cur.elements, ...copies] });
        setSelected(copies.map((c) => c.id));
      },
      reorder: (id, how) => {
        const cur = designRef.current;
        const list = [...cur.elements];
        const i = list.findIndex((e) => e.id === id);
        if (i < 0) return;
        const [el] = list.splice(i, 1);
        const j = how === 'front' ? list.length : how === 'back' ? 0 : how === 'up' ? Math.min(list.length, i + 1) : Math.max(0, i - 1);
        list.splice(j, 0, el);
        commit({ ...cur, elements: list });
      },
    };
  }, [design, selected, commit, profile, toast, focusTextId]);

  // Atajos de teclado
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        api.duplicateSelected();
      } else if (mod && e.key.toLowerCase() === 'c') {
        clipboard.current = designRef.current.elements.filter((x) => selected.includes(x.id));
      } else if (mod && e.key.toLowerCase() === 'v') {
        if (!clipboard.current.length) return;
        e.preventDefault();
        const copies = clipboard.current.map((x) => cloneElement(x, 4));
        commit({ ...designRef.current, elements: [...designRef.current.elements, ...copies] });
        setSelected(copies.map((c) => c.id));
        clipboard.current = copies;
      } else if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelected(designRef.current.elements.filter((x) => !x.locked && !x.hidden).map((x) => x.id));
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selected.length) {
          e.preventDefault();
          api.removeSelected();
        }
      } else if (e.key === 'Escape') {
        setSelected([]);
      } else if (e.key.startsWith('Arrow') && selected.length) {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 0.5;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        commit(
          { ...designRef.current, elements: designRef.current.elements.map((x) => (selected.includes(x.id) && !x.locked ? { ...x, x: x.x + dx, y: x.y + dy } : x)) },
          `nudge-${selected.join()}`,
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [api, selected, undo, redo, commit]);

  // Si un elemento seleccionado desaparece, se limpia la selección.
  useEffect(() => {
    const ids = new Set(design.elements.map((e) => e.id));
    if (selected.some((s) => !ids.has(s))) setSelected((sel) => sel.filter((s) => ids.has(s)));
  }, [design.elements, selected]);

  const editText = (id: string) => {
    setSelected([id]);
    setFocusTextId({ id, n: Date.now() });
    if (window.innerWidth < 1024) setSheet('props');
  };

  const toolbar = (
    <div className="flex h-14 shrink-0 items-center gap-1 border-b border-slate-200 bg-white px-2 sm:px-3">
      <div className="mr-2 hidden min-w-0 flex-1 md:block">
        <div className="truncate text-sm font-bold text-slate-800">{design.name}</div>
        <div className="text-[11px] text-slate-400">
          {design.width} × {design.height} mm · se guarda automáticamente
        </div>
      </div>
      <div className="flex flex-1 items-center gap-0.5 md:flex-none">
        <IconButton title="Deshacer (Ctrl+Z)" disabled={!past.current.length} onClick={undo}>
          <Undo2 className="h-4 w-4" />
        </IconButton>
        <IconButton title="Rehacer (Ctrl+Y)" disabled={!future.current.length} onClick={redo}>
          <Redo2 className="h-4 w-4" />
        </IconButton>
        <span className="mx-1 h-6 w-px bg-slate-200" />
        <IconButton title="Alejar" onClick={() => setZoom((z) => Math.max(0.25, +(z - 0.15).toFixed(2)))}>
          <ZoomOut className="h-4 w-4" />
        </IconButton>
        <button onClick={() => setZoom(1)} className="w-12 rounded-md py-1 text-center text-xs font-semibold tabular-nums text-slate-600 hover:bg-slate-100" title="Ajustar a la pantalla">
          {Math.round(zoom * 100)}%
        </button>
        <IconButton title="Acercar" onClick={() => setZoom((z) => Math.min(4, +(z + 0.15).toFixed(2)))}>
          <ZoomIn className="h-4 w-4" />
        </IconButton>
        <IconButton title="Ajustar" onClick={() => setZoom(1)} className="hidden sm:inline-flex">
          <Maximize2 className="h-4 w-4" />
        </IconButton>
        <IconButton title="Mostrar margen de seguridad" active={showGuides} onClick={() => setShowGuides((g) => !g)}>
          <SquareDashed className="h-4 w-4" />
        </IconButton>
      </div>
      <div className="flex items-center gap-1.5">
        <IconButton title="Revisión para impresión" className="hidden lg:inline-flex xl:hidden" active={reviewOpen} onClick={() => setReviewOpen((v) => !v)}>
          <SlidersHorizontal className="h-4 w-4" />
        </IconButton>
        <Button size="sm" onClick={() => go('preview')} icon={<Rotate3d className="h-4 w-4" />} className="h-9">
          <span className="hidden sm:inline">Vista 3D</span>
        </Button>
        <Button size="sm" variant="primary" onClick={() => go('export')} icon={<FileDown className="h-4 w-4" />} className="h-9">
          <span className="hidden sm:inline">Exportar</span>
        </Button>
      </div>
    </div>
  );

  return (
    <div className="relative flex h-[calc(100dvh-7.25rem)] flex-col lg:h-screen">
      {toolbar}
      <div className="flex min-h-0 flex-1">
        {/* Riel de pestañas (escritorio) */}
        <div className="hidden w-[72px] shrink-0 flex-col items-center gap-1 border-r border-slate-200 bg-white py-3 lg:flex">
          {LEFT_TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => {
                setLeftTab(id);
                setReviewOpen(false);
                if (window.innerWidth < 1280) setSelected([]);
              }}
              className={cx('flex w-14 flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-semibold', leftTab === id ? 'bg-brand-50 text-brand-700' : 'text-slate-500 hover:bg-slate-50')}
            >
              <Icon className="h-5 w-5" />
              {label}
            </button>
          ))}
        </div>
        <aside className="hidden w-[300px] shrink-0 overflow-y-auto border-r border-slate-200 bg-white scroll-thin lg:block">
          {/* En pantallas medianas el inspector ocupa este panel cuando hay selección */}
          {(selected.length > 0 || reviewOpen) && (
            <div className="xl:hidden">
              <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-3 py-2">
                <span className="text-xs font-bold text-slate-500">{selected.length ? 'Propiedades' : 'Revisión'}</span>
                <Button size="sm" variant="ghost" onClick={() => { setSelected([]); setReviewOpen(false); }}>
                  ← Herramientas
                </Button>
              </div>
              <PropertiesPanel api={api} />
            </div>
          )}
          <div className={selected.length > 0 || reviewOpen ? 'hidden xl:block' : ''}>
            <LeftPanel api={api} tab={leftTab} />
          </div>
        </aside>

        <div className="relative min-w-0 flex-1">
          <EditorCanvas
            design={design}
            selected={selected}
            setSelected={setSelected}
            onLive={replaceDesign}
            onCommit={commitDrag}
            zoom={zoom}
            showGuides={showGuides}
            onEditText={editText}
          />
        </div>

        <aside className="hidden w-[320px] shrink-0 overflow-y-auto border-l border-slate-200 bg-white scroll-thin xl:block">
          <PropertiesPanel api={api} />
        </aside>
      </div>

      {/* Controles móviles */}
      <div className="flex shrink-0 border-t border-slate-200 bg-white lg:hidden">
        {LEFT_TABS.map(({ id, label, Icon }) => (
          <button key={id} onClick={() => setSheet(sheet === id ? null : id)} className={cx('flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] font-semibold', sheet === id ? 'text-brand-700' : 'text-slate-500')}>
            <Icon className="h-5 w-5" />
            {label}
          </button>
        ))}
        <button onClick={() => setSheet(sheet === 'props' ? null : 'props')} className={cx('relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] font-semibold', sheet === 'props' ? 'text-brand-700' : 'text-slate-500')}>
          <SlidersHorizontal className="h-5 w-5" />
          {selected.length ? 'Editar' : 'Revisión'}
          {selected.length > 0 && <span className="absolute right-3 top-1.5 h-2 w-2 rounded-full bg-brand-500" />}
        </button>
      </div>
      {sheet && (
        <div className="fixed inset-x-0 bottom-[7.1rem] z-50 max-h-[52dvh] overflow-y-auto rounded-t-2xl border-t border-slate-200 bg-white shadow-[0_-12px_40px_-12px_rgba(15,23,42,.3)] scroll-thin lg:hidden" style={{ marginBottom: 'env(safe-area-inset-bottom)' }}>
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-4 py-2">
            <span className="text-sm font-bold text-slate-800">{sheet === 'props' ? (selected.length ? 'Propiedades' : 'Revisión') : LEFT_TABS.find((t) => t.id === sheet)?.label}</span>
            <IconButton title="Cerrar" onClick={() => setSheet(null)}>
              <X className="h-4 w-4" />
            </IconButton>
          </div>
          {sheet === 'props' ? <PropertiesPanel api={api} /> : <LeftPanel api={api} tab={sheet} />}
        </div>
      )}
    </div>
  );
}
