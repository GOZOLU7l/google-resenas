import React, { useId } from 'react';
import type {
  Background, Design, DesignElement, GoogleElement, IconElement, ImageElement, NfcElement, QRElement, ShapeElement, StarsElement, TextElement,
} from '../types';
import { buildQR } from '../lib/qr';
import { layoutText, measureText } from '../lib/text';
import { nearestWeight } from '../lib/catalog';
import { POSTER_ICONS } from '../lib/icons';
import { STAR_GAP } from '../lib/elements';
import { analyzeReviewLink } from '../lib/link';

export type PosterMode = 'edit' | 'export' | 'thumb';

interface Props {
  design: Design;
  mode?: PosterMode;
  bleed?: number;
  className?: string;
  style?: React.CSSProperties;
  svgRef?: React.Ref<SVGSVGElement>;
  onElementPointerDown?: (e: React.PointerEvent, el: DesignElement) => void;
  onElementDoubleClick?: (el: DesignElement) => void;
  onBackgroundPointerDown?: (e: React.PointerEvent) => void;
  children?: React.ReactNode;
  widthAttr?: string | number;
  heightAttr?: string | number;
}

export const GOOGLE_COLORS = ['#4285F4', '#EA4335', '#FBBC05', '#4285F4', '#34A853', '#EA4335'];

function gradientCoords(angle: number) {
  const a = (angle * Math.PI) / 180;
  const sx = Math.sin(a) * 0.5;
  const cy = Math.cos(a) * 0.5;
  return { x1: 0.5 - sx, y1: 0.5 + cy, x2: 0.5 + sx, y2: 0.5 - cy };
}

export function qrPayload(design: Design): { text: string | null; reason?: string } {
  const a = analyzeReviewLink(design.link || '');
  if (a.level === 'empty') return { text: null, reason: 'Añade tu enlace de reseñas' };
  if (a.level === 'error') return { text: null, reason: 'Enlace no válido' };
  return { text: a.normalized };
}

function starPath(cx: number, cy: number, r: number) {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.43;
    const ang = (Math.PI / 5) * i - Math.PI / 2;
    pts.push(`${(cx + rad * Math.cos(ang)).toFixed(3)},${(cy + rad * Math.sin(ang)).toFixed(3)}`);
  }
  return `M${pts.join('L')}Z`;
}

function arc(cx: number, cy: number, r: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  const x1 = cx + r * Math.cos(-a);
  const y1 = cy + r * Math.sin(-a);
  const x2 = cx + r * Math.cos(a);
  const y2 = cy + r * Math.sin(a);
  return `M${x1.toFixed(2)},${y1.toFixed(2)}A${r},${r} 0 0 1 ${x2.toFixed(2)},${y2.toFixed(2)}`;
}

/** Símbolo genérico de lectura sin contacto (ondas), en una caja de 24×24. */
export function NfcGlyph({ variant, color, bg }: { variant: NfcElement['variant']; color: string; bg: string }) {
  if (variant === 'badge') {
    const inner = bg && bg !== 'transparent' ? bg : '#ffffff';
    return (
      <g>
        <circle cx={12} cy={12} r={12} fill={color} />
        <g fill="none" stroke={inner} strokeWidth={1.9} strokeLinecap="round">
          <circle cx={7.2} cy={12} r={1.3} fill={inner} stroke="none" />
          <path d={arc(7.2, 12, 4.4, 48)} />
          <path d={arc(7.2, 12, 8, 48)} />
          <path d={arc(7.2, 12, 11.6, 42)} />
        </g>
      </g>
    );
  }
  if (variant === 'phone') {
    return (
      <g fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round">
        {bg && bg !== 'transparent' && <rect x={0} y={0} width={24} height={24} rx={6} fill={bg} stroke="none" />}
        <rect x={2.2} y={3} width={9.6} height={18} rx={2.2} strokeWidth={1.7} />
        <path d="M5.8 18h2.4" strokeWidth={1.5} />
        <path d={arc(12.6, 12, 3.6, 48)} strokeWidth={1.7} />
        <path d={arc(12.6, 12, 6.8, 48)} strokeWidth={1.7} />
        <path d={arc(12.6, 12, 10, 44)} strokeWidth={1.7} />
      </g>
    );
  }
  return (
    <g fill="none" stroke={color} strokeWidth={2.1} strokeLinecap="round">
      {bg && bg !== 'transparent' && <rect x={0} y={0} width={24} height={24} rx={6} fill={bg} stroke="none" />}
      <circle cx={4.2} cy={12} r={1.6} fill={color} stroke="none" />
      <path d={arc(4.2, 12, 5.2, 50)} />
      <path d={arc(4.2, 12, 10.2, 50)} />
      <path d={arc(4.2, 12, 15.2, 46)} />
    </g>
  );
}

function BackgroundLayer({ bg, W, H, b, pid }: { bg: Background; W: number; H: number; b: number; pid: string }) {
  const g = gradientCoords(bg.angle);
  const u = W / 100;
  const pc = bg.patternColor;
  let pattern: React.ReactNode = null;
  let size = 5 * u;
  switch (bg.pattern) {
    case 'dots':
      size = 4.5 * u;
      pattern = <circle cx={size / 2} cy={size / 2} r={0.55 * u} fill={pc} />;
      break;
    case 'grid':
      size = 6 * u;
      pattern = <path d={`M${size} 0H0V${size}`} fill="none" stroke={pc} strokeWidth={0.18 * u} />;
      break;
    case 'diagonal':
      size = 4 * u;
      pattern = <path d={`M-1 ${size + 1}L${size + 1} -1M${-1} 1L1 -1M${size - 1} ${size + 1}L${size + 1} ${size - 1}`} stroke={pc} strokeWidth={0.45 * u} />;
      break;
    case 'waves':
      size = 8 * u;
      pattern = <path d={`M0 ${size / 2}Q${size / 4} ${size / 4} ${size / 2} ${size / 2}T${size} ${size / 2}`} fill="none" stroke={pc} strokeWidth={0.35 * u} />;
      break;
    case 'confetti':
      size = 18 * u;
      pattern = (
        <g fill={pc}>
          <circle cx={2 * u} cy={3 * u} r={0.8 * u} />
          <rect x={9 * u} y={2 * u} width={2.4 * u} height={0.9 * u} rx={0.45 * u} transform={`rotate(30 ${10 * u} ${2.5 * u})`} />
          <path d={starPath(14 * u, 10 * u, 1.3 * u)} />
          <circle cx={6 * u} cy={13 * u} r={0.6 * u} />
          <rect x={3 * u} y={8 * u} width={2.2 * u} height={0.8 * u} rx={0.4 * u} transform={`rotate(-35 ${4 * u} ${8.4 * u})`} />
          <circle cx={15 * u} cy={16 * u} r={0.9 * u} />
        </g>
      );
      break;
  }
  return (
    <g>
      <defs>
        <linearGradient id={`${pid}-grad`} x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2}>
          <stop offset="0" stopColor={bg.color} />
          <stop offset="1" stopColor={bg.color2} />
        </linearGradient>
        {pattern && (
          <pattern id={`${pid}-pat`} patternUnits="userSpaceOnUse" width={size} height={size}>
            {pattern}
          </pattern>
        )}
      </defs>
      <rect x={-b} y={-b} width={W + 2 * b} height={H + 2 * b} fill={bg.type === 'gradient' ? `url(#${pid}-grad)` : bg.color} />
      {bg.type === 'image' && bg.image && (
        <image href={bg.image} x={-b} y={-b} width={W + 2 * b} height={H + 2 * b} preserveAspectRatio="xMidYMid slice" opacity={bg.imageOpacity} />
      )}
      {pattern && <rect x={-b} y={-b} width={W + 2 * b} height={H + 2 * b} fill={`url(#${pid}-pat)`} opacity={bg.patternOpacity} />}
    </g>
  );
}

function TextView({ el, design }: { el: TextElement; design: Design }) {
  const lay = layoutText(el, design.businessName);
  const ls = el.letterSpacing || 0;
  const ax = el.align === 'start' ? el.x : el.align === 'end' ? el.x + el.w + ls : el.x + el.w / 2 + ls / 2;
  return (
    <text
      x={ax}
      fontFamily={`'${el.fontFamily}', sans-serif`}
      fontSize={el.fontSize}
      fontWeight={nearestWeight(el.fontFamily, el.fontWeight)}
      fontStyle={el.italic ? 'italic' : 'normal'}
      fill={el.color}
      textAnchor={el.align}
      letterSpacing={ls || undefined}
      style={{ whiteSpace: 'pre' }}
    >
      {lay.lines.map((line, i) => (
        <tspan key={i} x={ax} y={el.y + lay.baselines[i]}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

function ImageView({ el, design, mode, pid }: { el: ImageElement; design: Design; mode: PosterMode; pid: string }) {
  const src = el.bind === 'logo' ? design.logo : el.src;
  if (!src) {
    if (mode === 'export') return null;
    const fs = Math.min(el.h * 0.28, el.w * 0.14);
    return (
      <g>
        <rect x={el.x} y={el.y} width={el.w} height={el.h} rx={Math.min(el.radius || el.h * 0.12, el.h / 2)} fill="rgba(99,102,241,0.08)" stroke="rgba(99,102,241,0.6)" strokeWidth={Math.max(0.2, el.h * 0.012)} strokeDasharray={`${el.h * 0.05} ${el.h * 0.04}`} />
        <text x={el.x + el.w / 2} y={el.y + el.h / 2 + fs * 0.35} textAnchor="middle" fontFamily="Inter, sans-serif" fontWeight={600} fontSize={fs} fill="#6366f1">
          {el.bind === 'logo' ? 'Tu logotipo' : 'Imagen'}
        </text>
      </g>
    );
  }
  const clipId = `${pid}-clip-${el.id}`;
  return (
    <g>
      {el.radius > 0 && (
        <defs>
          <clipPath id={clipId}>
            <rect x={el.x} y={el.y} width={el.w} height={el.h} rx={el.radius} />
          </clipPath>
        </defs>
      )}
      <image
        href={src}
        x={el.x}
        y={el.y}
        width={el.w}
        height={el.h}
        preserveAspectRatio={el.fit === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet'}
        clipPath={el.radius > 0 ? `url(#${clipId})` : undefined}
      />
    </g>
  );
}

function QRView({ el, design, mode }: { el: QRElement; design: Design; mode: PosterMode }) {
  const payload = qrPayload(design);
  const size = el.w;
  let geo: ReturnType<typeof buildQR> | null = null;
  let error = payload.reason;
  if (payload.text) {
    try {
      geo = buildQR(payload.text, el.ecl, el.moduleStyle, !!(el.logoInCenter && design.logo));
    } catch {
      error = 'Enlace demasiado largo';
    }
  }
  if (!geo) {
    const cells = 21;
    const m = size / (cells + 8);
    const blocks: React.ReactNode[] = [];
    // Patrón ilustrativo (no escaneable) para indicar dónde irá el QR.
    for (const [cx, cy] of [[4, 4], [cells - 3, 4], [4, cells - 3]] as const) {
      blocks.push(
        <g key={`${cx}-${cy}`} transform={`translate(${el.x + (cx + 1) * m} ${el.y + (cy + 1) * m})`}>
          <rect x={-3.5 * m} y={-3.5 * m} width={7 * m} height={7 * m} fill="none" stroke="#cbd5e1" strokeWidth={m} />
          <rect x={-1.5 * m} y={-1.5 * m} width={3 * m} height={3 * m} fill="#cbd5e1" />
        </g>,
      );
    }
    return (
      <g>
        <rect x={el.x} y={el.y} width={size} height={size} rx={el.radius} fill={el.bg} stroke="#cbd5e1" strokeWidth={size * 0.01} strokeDasharray={`${size * 0.03} ${size * 0.02}`} />
        {blocks}
        {mode !== 'export' && (
          <g>
            <rect x={el.x + size * 0.12} y={el.y + size * 0.62} width={size * 0.76} height={size * 0.16} rx={size * 0.08} fill="#4f46e5" />
            <text x={el.x + size / 2} y={el.y + size * 0.725} textAnchor="middle" fontFamily="Inter, sans-serif" fontWeight={700} fontSize={size * 0.065} fill="#fff">
              {error ?? 'Añade tu enlace'}
            </text>
          </g>
        )}
      </g>
    );
  }
  const total = geo.size + el.quietZone * 2;
  const m = size / total;
  const q = el.quietZone * m;
  const logo = el.logoInCenter && design.logo && geo.logoBox;
  return (
    <g>
      <rect x={el.x} y={el.y} width={size} height={size} rx={el.radius} fill={el.bg} />
      <path
        transform={`translate(${el.x + q} ${el.y + q}) scale(${m})`}
        d={geo.path}
        fill={el.fg}
        fillRule="evenodd"
        shapeRendering={el.moduleStyle === 'square' ? 'crispEdges' : undefined}
      />
      {logo && geo.logoBox && (
        <g>
          <rect
            x={el.x + q + (geo.logoBox.x + 0.4) * m}
            y={el.y + q + (geo.logoBox.y + 0.4) * m}
            width={(geo.logoBox.s - 0.8) * m}
            height={(geo.logoBox.s - 0.8) * m}
            rx={geo.logoBox.s * m * 0.18}
            fill={el.bg}
          />
          <image
            href={design.logo}
            x={el.x + q + (geo.logoBox.x + 0.9) * m}
            y={el.y + q + (geo.logoBox.y + 0.9) * m}
            width={(geo.logoBox.s - 1.8) * m}
            height={(geo.logoBox.s - 1.8) * m}
            preserveAspectRatio="xMidYMid meet"
          />
        </g>
      )}
    </g>
  );
}

function StarsView({ el }: { el: StarsElement }) {
  const n = Math.max(1, Math.round(el.count));
  const s = el.h;
  const gap = s * STAR_GAP;
  const totalW = n * s + (n - 1) * gap;
  const x0 = el.x + (el.w - totalW) / 2;
  let d = '';
  for (let i = 0; i < n; i++) d += starPath(x0 + i * (s + gap) + s / 2, el.y + s * 0.53, s / 2);
  return <path d={d} fill={el.color} />;
}

function GoogleView({ el }: { el: GoogleElement }) {
  const word = 'Google';
  const labelSize = el.h * 0.6;
  const wordSize = el.h * 0.82;
  const labelW = el.label ? measureText(el.label, { family: el.fontFamily, size: labelSize, weight: 500 }) : 0;
  const gap = el.label ? el.h * 0.32 : 0;
  const wordW = measureText(word, { family: el.fontFamily, size: wordSize, weight: 600 });
  const total = labelW + gap + wordW;
  const k = Math.min(1, el.w / total);
  const x0 = el.x + (el.w - total * k) / 2;
  const base = el.y + el.h * 0.74;
  const fam = `'${el.fontFamily}', sans-serif`;
  return (
    <g transform={`translate(${x0} ${base}) scale(${k}) translate(${-x0} ${-base})`}>
      {el.label && (
        <text x={x0} y={base} fontFamily={fam} fontSize={labelSize} fontWeight={nearestWeight(el.fontFamily, 500)} fill={el.color}>
          {el.label}
        </text>
      )}
      <text x={x0 + labelW + gap} y={base} fontFamily={fam} fontSize={wordSize} fontWeight={nearestWeight(el.fontFamily, 600)} fill={el.color}>
        {el.variant === 'color'
          ? word.split('').map((ch, i) => (
              <tspan key={i} fill={GOOGLE_COLORS[i]}>
                {ch}
              </tspan>
            ))
          : word}
      </text>
    </g>
  );
}

function IconView({ el }: { el: IconElement }) {
  const def = POSTER_ICONS[el.icon] ?? POSTER_ICONS.star;
  const C = def.C;
  return <C x={el.x} y={el.y} width={el.w} height={el.h} color={el.color} strokeWidth={el.strokeWidth} />;
}

function ShapeView({ el, W, H, b }: { el: ShapeElement; W: number; H: number; b: number }) {
  let { x, y, w, h } = el;
  // Las formas que tocan el borde se extienden al sangrado.
  if (b > 0 && el.shape === 'rect' && el.rotation === 0) {
    if (x <= 0.05) { w += x + b; x = -b; }
    if (y <= 0.05) { h += y + b; y = -b; }
    if (x + w >= W - 0.05) w = W + b - x;
    if (y + h >= H - 0.05) h = H + b - y;
  }
  const fill = el.fill === 'none' ? 'none' : el.fill;
  const stroke = el.stroke && el.stroke !== 'none' && el.strokeWidth > 0 ? el.stroke : undefined;
  if (el.shape === 'ellipse') {
    return <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} fill={fill} stroke={stroke} strokeWidth={stroke ? el.strokeWidth : undefined} />;
  }
  if (el.shape === 'line') {
    return <line x1={x} y1={y + h / 2} x2={x + w} y2={y + h / 2} stroke={el.stroke !== 'none' ? el.stroke : el.fill} strokeWidth={Math.max(el.strokeWidth, h)} strokeLinecap="round" />;
  }
  const sw = stroke ? el.strokeWidth : 0;
  return (
    <rect
      x={x + sw / 2}
      y={y + sw / 2}
      width={Math.max(0, w - sw)}
      height={Math.max(0, h - sw)}
      rx={Math.max(0, el.radius - sw / 2)}
      fill={fill}
      stroke={stroke}
      strokeWidth={stroke ? el.strokeWidth : undefined}
    />
  );
}

export function renderElement(el: DesignElement, design: Design, mode: PosterMode, pid: string, b: number) {
  switch (el.type) {
    case 'text': return <TextView el={el} design={design} />;
    case 'image': return <ImageView el={el} design={design} mode={mode} pid={pid} />;
    case 'qr': return <QRView el={el} design={design} mode={mode} />;
    case 'nfc':
      return (
        <g transform={`translate(${el.x} ${el.y}) scale(${el.w / 24} ${el.h / 24})`}>
          <NfcGlyph variant={el.variant} color={el.color} bg={el.bg} />
        </g>
      );
    case 'stars': return <StarsView el={el} />;
    case 'google': return <GoogleView el={el} />;
    case 'icon': return <IconView el={el} />;
    case 'shape': return <ShapeView el={el} W={design.width} H={design.height} b={b} />;
  }
}

export default function PosterSVG({
  design, mode = 'edit', bleed = 0, className, style, svgRef, onElementPointerDown, onElementDoubleClick, onBackgroundPointerDown, children, widthAttr, heightAttr,
}: Props) {
  const rid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const pid = `p${rid}`;
  const W = design.width;
  const H = design.height;
  const b = bleed;
  const interactive = !!onElementPointerDown;
  return (
    <svg
      ref={svgRef}
      xmlns="http://www.w3.org/2000/svg"
      xmlnsXlink="http://www.w3.org/1999/xlink"
      viewBox={`${-b} ${-b} ${W + 2 * b} ${H + 2 * b}`}
      width={widthAttr}
      height={heightAttr}
      className={className}
      style={style}
      preserveAspectRatio="xMidYMid meet"
    >
      <g onPointerDown={onBackgroundPointerDown}>
        <BackgroundLayer bg={design.background} W={W} H={H} b={b} pid={pid} />
      </g>
      {design.elements.map((el) => {
        if (el.hidden) return null;
        const cx = el.x + el.w / 2;
        const cy = el.y + el.h / 2;
        return (
          <g
            key={el.id}
            data-id={el.id}
            data-type={el.type}
            opacity={el.opacity < 1 ? el.opacity : undefined}
            transform={el.rotation ? `rotate(${el.rotation} ${cx} ${cy})` : undefined}
            onPointerDown={interactive ? (e) => onElementPointerDown!(e, el) : undefined}
            onDoubleClick={onElementDoubleClick ? () => onElementDoubleClick(el) : undefined}
            style={interactive ? { cursor: el.locked ? 'default' : 'move', pointerEvents: el.locked ? 'none' : undefined } : undefined}
          >
            {renderElement(el, design, mode, pid, b)}
            {interactive && el.type === 'text' && (
              <rect x={el.x} y={el.y} width={el.w} height={layoutText(el, design.businessName).height} fill="transparent" />
            )}
          </g>
        );
      })}
      {children}
    </svg>
  );
}
