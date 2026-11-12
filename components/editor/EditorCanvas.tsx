import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Design, DesignElement } from '../../types';
import PosterSVG from '../PosterSVG';
import { ASPECT_LOCKED, starsAspect } from '../../lib/elements';
import { SAFE_MARGIN } from '../../lib/checks';
import { layoutText } from '../../lib/text';

type Dir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
const DIRS: Record<Dir, [number, number]> = { nw: [-1, -1], n: [0, -1], ne: [1, -1], e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0] };
const CURSORS: Record<Dir, string> = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };

type DragState =
  | { mode: 'move'; start: { x: number; y: number }; orig: Map<string, { x: number; y: number }>; before: Design; moved: boolean }
  | { mode: 'resize'; dir: Dir; start: { x: number; y: number }; el: DesignElement; before: Design; moved: boolean }
  | { mode: 'rotate'; el: DesignElement; before: Design; moved: boolean };

interface Props {
  design: Design;
  selected: string[];
  setSelected: (ids: string[]) => void;
  onLive: (d: Design) => void;
  onCommit: (before: Design, after: Design) => void;
  zoom: number;
  showGuides: boolean;
  onEditText: (id: string) => void;
}

function rot(x: number, y: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  return { x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) };
}

export default function EditorCanvas({ design, selected, setSelected, onLive, onCommit, zoom, showGuides, onEditText }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<DragState | null>(null);
  const live = useRef<Design>(design);
  const [fit, setFit] = useState(3);
  const [pad, setPad] = useState(64);
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});
  live.current = design;

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const p = el.clientWidth < 640 ? 28 : 64;
      setPad(p);
      const f = Math.min((el.clientWidth - p) / design.width, (el.clientHeight - p) / design.height);
      setFit(Math.max(0.5, f));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [design.width, design.height]);

  const scale = fit * zoom; // px por mm
  const W = design.width;
  const H = design.height;

  const toMM = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const m = svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const r = pt.matrixTransform(m.inverse());
    return { x: r.x, y: r.y };
  };

  const capture = (e: React.PointerEvent) => {
    try {
      svgRef.current?.setPointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
  };

  const onElementDown = (e: React.PointerEvent, el: DesignElement) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    let sel = selected;
    if (e.shiftKey) {
      sel = selected.includes(el.id) ? selected.filter((s) => s !== el.id) : [...selected, el.id];
      setSelected(sel);
      return;
    }
    if (!selected.includes(el.id)) {
      sel = [el.id];
      setSelected(sel);
    }
    const orig = new Map<string, { x: number; y: number }>();
    for (const it of design.elements) if (sel.includes(it.id) && !it.locked) orig.set(it.id, { x: it.x, y: it.y });
    drag.current = { mode: 'move', start: toMM(e), orig, before: design, moved: false };
    capture(e);
  };

  const startResize = (e: React.PointerEvent, dir: Dir, el: DesignElement) => {
    e.stopPropagation();
    drag.current = { mode: 'resize', dir, start: toMM(e), el, before: design, moved: false };
    capture(e);
  };

  const startRotate = (e: React.PointerEvent, el: DesignElement) => {
    e.stopPropagation();
    drag.current = { mode: 'rotate', el, before: design, moved: false };
    capture(e);
  };

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = toMM(e);
    if (d.mode === 'move') {
      let dx = p.x - d.start.x;
      let dy = p.y - d.start.y;
      if (!d.moved && Math.hypot(dx, dy) * scale < 3) return;
      d.moved = true;
      // Ajuste magnético
      const g: { x?: number; y?: number } = {};
      if (!e.altKey) {
        const movers = d.before.elements.filter((it) => d.orig.has(it.id));
        if (movers.length) {
          const x1 = Math.min(...movers.map((m) => m.x)) + dx;
          const x2 = Math.max(...movers.map((m) => m.x + m.w)) + dx;
          const y1 = Math.min(...movers.map((m) => m.y)) + dy;
          const y2 = Math.max(...movers.map((m) => m.y + m.h)) + dy;
          const thr = 6 / scale;
          const others = d.before.elements.filter((it) => !d.orig.has(it.id) && !it.hidden && it.w < W * 0.95);
          const xT = [0, W / 2, W, SAFE_MARGIN, W - SAFE_MARGIN, ...others.flatMap((o) => [o.x, o.x + o.w / 2, o.x + o.w])];
          const yT = [0, H / 2, H, SAFE_MARGIN, H - SAFE_MARGIN, ...others.flatMap((o) => [o.y, o.y + o.h / 2, o.y + o.h])];
          let bx = thr;
          for (const t of xT) for (const m of [x1, (x1 + x2) / 2, x2]) if (Math.abs(t - m) < bx) { bx = Math.abs(t - m); g.x = t; dx += t - m; }
          let by = thr;
          for (const t of yT) for (const m of [y1, (y1 + y2) / 2, y2]) if (Math.abs(t - m) < by) { by = Math.abs(t - m); g.y = t; dy += t - m; }
        }
      }
      setGuides(g);
      onLive({
        ...d.before,
        elements: d.before.elements.map((it) => {
          const o = d.orig.get(it.id);
          return o ? { ...it, x: o.x + dx, y: o.y + dy } : it;
        }),
      });
    } else if (d.mode === 'resize') {
      d.moved = true;
      const el = d.el;
      const [hx, hy] = DIRS[d.dir];
      const local = rot(p.x - d.start.x, p.y - d.start.y, -el.rotation);
      let nw = hx ? el.w + hx * local.x : el.w;
      let nh = hy ? el.h + hy * local.y : el.h;
      const locked = ASPECT_LOCKED.includes(el.type) || (el.type === 'image' && e.shiftKey) || (el.type === 'shape' && e.shiftKey);
      const isCorner = hx !== 0 && hy !== 0;
      let s = 1;
      if (el.type === 'text') {
        if (isCorner) {
          s = Math.max(0.1, Math.max(nw / el.w, nh / el.h));
          nw = el.w * s;
          nh = el.h * s;
        } else {
          nw = Math.max(4, nw);
          nh = el.h;
        }
      } else if (locked) {
        s = Math.max(0.05, hx && hy ? Math.max(nw / el.w, nh / el.h) : hx ? nw / el.w : nh / el.h);
        nw = el.w * s;
        nh = el.h * s;
      }
      nw = Math.max(2, nw);
      nh = Math.max(el.type === 'shape' ? 0.2 : 2, nh);
      if (el.type === 'stars') nh = nw / starsAspect((el as { count: number }).count);
      const c = { x: el.x + el.w / 2, y: el.y + el.h / 2 };
      const anchorLocal = { x: -hx * (el.w / 2), y: -hy * (el.h / 2) };
      const aw = rot(anchorLocal.x, anchorLocal.y, el.rotation);
      const anchor = { x: c.x + aw.x, y: c.y + aw.y };
      const off = rot(hx * (nw / 2), hy * (nh / 2), el.rotation);
      const nc = { x: anchor.x + off.x, y: anchor.y + off.y };
      let next: DesignElement = { ...el, w: nw, h: nh, x: nc.x - nw / 2, y: nc.y - nh / 2 } as DesignElement;
      if (el.type === 'text' && isCorner) next = { ...next, fontSize: (el as { fontSize: number }).fontSize * s, letterSpacing: (el as { letterSpacing: number }).letterSpacing * s } as DesignElement;
      if (el.type === 'text' && !isCorner) {
        const t = next as Extract<DesignElement, { type: 'text' }>;
        const th = layoutText(t, design.businessName).height;
        next = { ...t, h: th, y: hy === 0 ? el.y : t.y };
        if (hx !== 0) next = { ...next, x: hx > 0 ? el.x : el.x + el.w - nw } as DesignElement;
      }
      onLive({ ...d.before, elements: d.before.elements.map((it) => (it.id === el.id ? next : it)) });
    } else if (d.mode === 'rotate') {
      d.moved = true;
      const el = d.el;
      const c = { x: el.x + el.w / 2, y: el.y + el.h / 2 };
      let ang = (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI + 90;
      if (e.shiftKey) ang = Math.round(ang / 15) * 15;
      else for (const snap of [-180, -90, 0, 90, 180, 270]) if (Math.abs(ang - snap) < 4) ang = snap;
      ang = ((ang % 360) + 540) % 360 - 180;
      onLive({ ...d.before, elements: d.before.elements.map((it) => (it.id === el.id ? { ...it, rotation: Math.round(ang * 10) / 10 } : it)) });
    }
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    setGuides({});
    if (d && d.moved) onCommit(d.before, live.current);
  };

  useEffect(() => {
    const cancel = () => {
      if (drag.current) onUp();
    };
    window.addEventListener('blur', cancel);
    return () => window.removeEventListener('blur', cancel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selEls = design.elements.filter((e) => selected.includes(e.id) && !e.hidden);
  const single = selEls.length === 1 ? selEls[0] : null;
  const hs = 9 / scale;
  const stroke = 1.5;

  const handleDirs: Dir[] = single
    ? single.type === 'text'
      ? ['nw', 'ne', 'se', 'sw', 'e', 'w']
      : ASPECT_LOCKED.includes(single.type)
        ? ['nw', 'ne', 'se', 'sw']
        : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
    : [];

  return (
    <div ref={wrapRef} className="relative h-full w-full overflow-auto scroll-thin bg-[#e9ebf2]" onPointerDown={() => setSelected([])}>
      <div className="flex items-center justify-center" style={{ width: W * scale + pad, height: H * scale + pad, minWidth: '100%', minHeight: '100%' }}>
        <div className="relative shadow-[0_20px_50px_-12px_rgba(15,23,42,.35)]" style={{ width: W * scale, height: H * scale }} onPointerDown={(e) => e.stopPropagation()}>
          <PosterSVG
            svgRef={svgRef}
            design={design}
            mode="edit"
            className="block h-full w-full touch-none select-none"
            onElementPointerDown={onElementDown}
            onElementDoubleClick={(el) => el.type === 'text' && onEditText(el.id)}
            onBackgroundPointerDown={() => setSelected([])}
          >
            {/* Las capas de edición no se exportan */}
            <g style={{ pointerEvents: 'none' }}>
              {showGuides && (
                <rect x={SAFE_MARGIN} y={SAFE_MARGIN} width={W - SAFE_MARGIN * 2} height={H - SAFE_MARGIN * 2} fill="none" stroke="#ec4899" strokeWidth={1} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" opacity={0.7} />
              )}
              {guides.x !== undefined && <line x1={guides.x} x2={guides.x} y1={-5} y2={H + 5} stroke="#f43f5e" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
              {guides.y !== undefined && <line y1={guides.y} y2={guides.y} x1={-5} x2={W + 5} stroke="#f43f5e" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
              {selEls.length > 1 &&
                selEls.map((el) => (
                  <rect
                    key={el.id}
                    x={el.x}
                    y={el.y}
                    width={el.w}
                    height={el.h}
                    fill="none"
                    stroke="#6366f1"
                    strokeWidth={stroke}
                    vectorEffect="non-scaling-stroke"
                    transform={el.rotation ? `rotate(${el.rotation} ${el.x + el.w / 2} ${el.y + el.h / 2})` : undefined}
                  />
                ))}
            </g>
            {single && (
              <g transform={single.rotation ? `rotate(${single.rotation} ${single.x + single.w / 2} ${single.y + single.h / 2})` : undefined}>
                <rect x={single.x} y={single.y} width={single.w} height={single.h} fill="none" stroke={single.locked ? '#94a3b8' : '#6366f1'} strokeWidth={stroke} vectorEffect="non-scaling-stroke" style={{ pointerEvents: 'none' }} />
                {!single.locked && (
                  <>
                    <line x1={single.x + single.w / 2} x2={single.x + single.w / 2} y1={single.y} y2={single.y - 22 / scale} stroke="#6366f1" strokeWidth={stroke} vectorEffect="non-scaling-stroke" />
                    <circle
                      cx={single.x + single.w / 2}
                      cy={single.y - 22 / scale}
                      r={6 / scale}
                      fill="#fff"
                      stroke="#6366f1"
                      strokeWidth={stroke}
                      vectorEffect="non-scaling-stroke"
                      style={{ cursor: 'grab' }}
                      onPointerDown={(e) => startRotate(e, single)}
                    />
                    {handleDirs.map((dir) => {
                      const [hx, hy] = DIRS[dir];
                      const cx = single.x + single.w / 2 + (hx * single.w) / 2;
                      const cy = single.y + single.h / 2 + (hy * single.h) / 2;
                      return (
                        <rect
                          key={dir}
                          x={cx - hs / 2}
                          y={cy - hs / 2}
                          width={hs}
                          height={hs}
                          rx={hs * 0.25}
                          fill="#fff"
                          stroke="#6366f1"
                          strokeWidth={stroke}
                          vectorEffect="non-scaling-stroke"
                          style={{ cursor: CURSORS[dir] }}
                          onPointerDown={(e) => startResize(e, dir, single)}
                        />
                      );
                    })}
                  </>
                )}
              </g>
            )}
          </PosterSVG>
          {/* captura de movimiento global */}
          <div className="pointer-events-none absolute inset-0" />
        </div>
      </div>
      {/* Escucha de movimiento sobre el SVG a través de la captura de puntero */}
      <PointerBridge svgRef={svgRef} onMove={onMove} onUp={onUp} />
      <div className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-white/80 px-2 py-0.5 text-[10px] font-medium text-slate-500 backdrop-blur">
        {W} × {H} mm · {Math.round(zoom * 100)}%
      </div>
    </div>
  );
}

/** Conecta los eventos de puntero capturados por el SVG con la lógica del lienzo. */
function PointerBridge({ svgRef, onMove, onUp }: { svgRef: React.RefObject<SVGSVGElement>; onMove: (e: React.PointerEvent) => void; onUp: () => void }) {
  const moveRef = useRef(onMove);
  const upRef = useRef(onUp);
  moveRef.current = onMove;
  upRef.current = onUp;
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const m = (e: PointerEvent) => moveRef.current(e as unknown as React.PointerEvent);
    const u = () => upRef.current();
    svg.addEventListener('pointermove', m);
    svg.addEventListener('pointerup', u);
    svg.addEventListener('pointercancel', u);
    return () => {
      svg.removeEventListener('pointermove', m);
      svg.removeEventListener('pointerup', u);
      svg.removeEventListener('pointercancel', u);
    };
  });
  return null;
}
