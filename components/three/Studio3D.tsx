// Escena 3D real (Three.js + React Three Fiber): geometría, materiales físicos e iluminación de los cinco productos.
// Unidad: 1 = 1 mm. El arte plano (canvas) se estampa como textura en las caras.
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, OrbitControls } from '@react-three/drei';
import type { ProductConfig } from '../../types';
import { materialOf } from '../../lib/product';
import { faceGeometry, slabGeometry } from './geometry';
import { compositeOnWood, makeTexture, makeWoodCanvas } from './textures';

export type ViewMode = 'front' | 'back' | 'both';

export interface Studio3DProps {
  w: number;
  h: number;
  cfg: ProductConfig;
  frontCanvas: HTMLCanvasElement | null;
  backCanvas: HTMLCanvasElement | null;
  view: ViewMode;
  autoRotate: boolean;
  resetKey: number;
  zoom: { n: number; factor: number } | null;
  captureRef: React.MutableRefObject<(() => string | null) | null>;
}

// ───────────── Medidas globales de cada producto ─────────────

export function productBounds(w: number, h: number, cfg: ProductConfig) {
  switch (cfg.model) {
    case 'acrylic': return { w: w + 2 * cfg.extra, h: h + 2 * cfg.extra, d: cfg.thickness + (cfg.standoffs ? 14 : 0) };
    case 'stand': {
      const th = THREE.MathUtils.degToRad(cfg.extra);
      const sh = h + 6;
      return { w: w + 12, h: 4 + sh * Math.cos(th), d: 60 + sh * Math.sin(th) };
    }
    case 'wall': return { w: w + 2 * cfg.extra, h: h + 2 * cfg.extra, d: cfg.thickness };
    default: return { w, h, d: cfg.thickness };
  }
}

// ───────────── Materiales ─────────────

function acrylicProps(material: string, finish: 'glossy' | 'matte', t: number) {
  const base = { ior: 1.49, thickness: Math.max(t, 1), roughness: finish === 'glossy' ? 0.03 : 0.35, clearcoat: finish === 'glossy' ? 1 : 0, clearcoatRoughness: 0.05, envMapIntensity: 1.2 };
  switch (material) {
    case 'smoke': return { ...base, color: '#b3b9c2', transmission: 0.85, attenuationColor: '#4b5563', attenuationDistance: 9 };
    case 'blue': return { ...base, color: '#d9f1ff', transmission: 1, attenuationColor: '#38bdf8', attenuationDistance: 10 };
    case 'amber': return { ...base, color: '#fff3d1', transmission: 1, attenuationColor: '#f59e0b', attenuationDistance: 10 };
    case 'opal': return { ...base, color: '#f8fafc', transmission: 0.3, roughness: 0.25, attenuationColor: '#ffffff', attenuationDistance: 100 };
    default: return { ...base, color: '#f6fbff', transmission: 1, attenuationColor: '#ffffff', attenuationDistance: 1e6 };
  }
}

function hardwareProps(h: ProductConfig['hardware']) {
  return h === 'gold' ? { color: '#e0b347', metalness: 1, roughness: 0.25 } : h === 'black' ? { color: '#1a1a1d', metalness: 0.7, roughness: 0.35 } : { color: '#d5d9df', metalness: 1, roughness: 0.22 };
}

function useDispose(obj: { dispose: () => void } | null) {
  useEffect(() => () => obj?.dispose(), [obj]);
}

function useTexture(canvas: HTMLCanvasElement | null) {
  const tex = useMemo(() => makeTexture(canvas), [canvas]);
  useDispose(tex);
  return tex;
}

// ───────────── Piezas comunes ─────────────

interface PProps {
  w: number;
  h: number;
  cfg: ProductConfig;
  front: THREE.Texture | null;
  back: THREE.Texture | null;
  woodMap?: THREE.Texture | null;
}

/** Cara con el arte estampado. `flip` la gira 180° para verla desde atrás sin espejo. */
function Face({ w, h, r, map, z, flip = false, rough = 0.4, clearcoat = 0, transparent = false }: { w: number; h: number; r: number; map: THREE.Texture | null; z: number; flip?: boolean; rough?: number; clearcoat?: number; transparent?: boolean }) {
  const geo = useMemo(() => faceGeometry(w, h, r), [w, h, r]);
  useDispose(geo);
  return (
    <mesh geometry={geo} position={[0, 0, z]} rotation={[0, flip ? Math.PI : 0, 0]} receiveShadow>
      <meshPhysicalMaterial map={map} color={map ? '#ffffff' : '#f4f4f1'} roughness={rough} clearcoat={clearcoat} clearcoatRoughness={0.12} transparent={transparent} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
    </mesh>
  );
}

function Standoff({ x, y, t, hw, rCap }: { x: number; y: number; t: number; hw: ReturnType<typeof hardwareProps>; rCap: number }) {
  return (
    <group position={[x, y, 0]}>
      <mesh position={[0, 0, t / 2 + 1.7]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[rCap, rCap, 3.4, 40]} />
        <meshStandardMaterial {...hw} />
      </mesh>
      <mesh position={[0, 0, -(t / 2 + 5)]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[Math.min(2.6, rCap * 0.62), Math.min(2.6, rCap * 0.62), 10, 28]} />
        <meshStandardMaterial {...hw} />
      </mesh>
    </group>
  );
}

// ───────────── Productos ─────────────

function Acrylic({ w, h, cfg, front, back }: PProps) {
  const m = cfg.extra;
  const W = w + 2 * m;
  const H = h + 2 * m;
  const t = cfg.thickness;
  const geo = useMemo(() => slabGeometry(W, H, t, cfg.radius, Math.min(0.6, t * 0.12)), [W, H, t, cfg.radius]);
  useDispose(geo);
  const z = t / 2 + 0.08;
  const hw = hardwareProps(cfg.hardware);
  const rCap = Math.min(4.2, m * 0.46);
  const pts: [number, number][] = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  const glossy = cfg.finish === 'glossy';
  return (
    <group>
      <mesh geometry={geo} castShadow receiveShadow>
        <meshPhysicalMaterial {...acrylicProps(cfg.material, cfg.finish, t)} />
      </mesh>
      <Face w={w} h={h} r={Math.max(0, cfg.radius - m)} map={front} z={z} rough={glossy ? 0.2 : 0.6} clearcoat={glossy ? 0.7 : 0} />
      {back && <Face w={w} h={h} r={Math.max(0, cfg.radius - m)} map={back} z={-z} flip rough={glossy ? 0.2 : 0.6} clearcoat={glossy ? 0.7 : 0} />}
      {cfg.standoffs && pts.map(([sx, sy], i) => <Standoff key={i} x={sx * (W / 2 - m / 2)} y={sy * (H / 2 - m / 2)} t={t} hw={hw} rCap={rCap} />)}
    </group>
  );
}

function Stand({ w, h, cfg, front, back }: PProps) {
  const th = THREE.MathUtils.degToRad(cfg.extra);
  const t = cfg.thickness;
  const sw = w + 6;
  const sh = h + 6;
  const total = 4 + sh * Math.cos(th);
  const floorY = -total / 2;
  const D = 60;
  const sheet = useMemo(() => slabGeometry(sw, sh, t, cfg.radius, Math.min(0.3, t * 0.1)), [sw, sh, t, cfg.radius]);
  const base = useMemo(() => slabGeometry(sw + 6, D, 4, 3, 0.4), [sw]);
  useDispose(sheet);
  useDispose(base);
  // Las láminas van delante del arte: menos reflejo y menos «espesor óptico» para que la hoja se lea nítida.
  const props = { ...acrylicProps(cfg.material, cfg.finish, t), thickness: 0.8, envMapIntensity: 0.55, clearcoat: cfg.finish === 'glossy' ? 0.4 : 0 };
  const glossy = cfg.finish === 'glossy';
  return (
    <group>
      {/* Base: la placa se gira para quedar horizontal */}
      <mesh geometry={base} position={[0, floorY + 2, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
        <meshPhysicalMaterial {...acrylicProps(cfg.material, cfg.finish, 4)} />
      </mesh>
      {/* Panel inclinado: dos láminas de acrílico con la hoja impresa entre ambas */}
      <group position={[0, floorY + 4, -D / 2 + 14]} rotation={[-th, 0, 0]}>
        <group position={[0, sh / 2, 0]}>
          <mesh geometry={sheet} position={[0, 0, -(t / 2 + 0.5)]} castShadow receiveShadow>
            <meshPhysicalMaterial {...props} />
          </mesh>
          <mesh geometry={sheet} position={[0, 0, t / 2 + 0.5]} castShadow>
            <meshPhysicalMaterial {...props} />
          </mesh>
          <Face w={w} h={h} r={0} map={front} z={0.1} rough={glossy ? 0.3 : 0.65} />
          {back && <Face w={w} h={h} r={0} map={back} z={-0.1} flip rough={0.65} />}
        </group>
      </group>
    </group>
  );
}

function Card({ w, h, cfg, front, back }: PProps) {
  const t = cfg.thickness;
  const geo = useMemo(() => slabGeometry(w, h, t, cfg.radius, Math.min(0.06, t * 0.1)), [w, h, t, cfg.radius]);
  useDispose(geo);
  const edge = materialOf(cfg).color;
  const glossy = cfg.finish === 'glossy';
  const metal = cfg.material === 'silver' || cfg.material === 'gold';
  const z = t / 2 + 0.015;
  return (
    <group>
      <mesh geometry={geo} castShadow receiveShadow>
        <meshPhysicalMaterial color={edge} metalness={metal ? 0.9 : 0} roughness={metal ? 0.3 : 0.45} />
      </mesh>
      <Face w={w - 0.1} h={h - 0.1} r={Math.max(0, cfg.radius - 0.05)} map={front} z={z} rough={glossy ? 0.16 : 0.7} clearcoat={glossy ? 1 : 0} />
      {back && <Face w={w - 0.1} h={h - 0.1} r={Math.max(0, cfg.radius - 0.05)} map={back} z={-z} flip rough={glossy ? 0.16 : 0.7} clearcoat={glossy ? 1 : 0} />}
    </group>
  );
}

function Wall({ w, h, cfg, front, back }: PProps) {
  const t = cfg.thickness;
  const fw = cfg.extra;
  const mat = materialOf(cfg);
  const alu = cfg.material === 'aluminum';
  const frameMat = { color: mat.color, metalness: alu ? 0.9 : 0.05, roughness: alu ? 0.3 : cfg.finish === 'glossy' ? 0.35 : 0.7 };
  const printZ = Math.max(-t / 2 + 4.2, t / 2 - 10);
  const backingD = printZ - 0.1 + t / 2;
  const box = (key: string, args: [number, number, number], pos: [number, number, number]) => (
    <mesh key={key} position={pos} castShadow receiveShadow>
      <boxGeometry args={args} />
      <meshStandardMaterial {...frameMat} />
    </mesh>
  );
  return (
    <group>
      {box('t', [w + 2 * fw, fw, t], [0, h / 2 + fw / 2, 0])}
      {box('b', [w + 2 * fw, fw, t], [0, -(h / 2 + fw / 2), 0])}
      {box('l', [fw, h, t], [-(w / 2 + fw / 2), 0, 0])}
      {box('r', [fw, h, t], [w / 2 + fw / 2, 0, 0])}
      <mesh position={[0, 0, -t / 2 + backingD / 2]} receiveShadow>
        <boxGeometry args={[w, h, backingD]} />
        <meshStandardMaterial color="#8d8470" roughness={0.9} />
      </mesh>
      <Face w={w} h={h} r={0} map={front} z={printZ} rough={0.55} />
      {back && <Face w={w} h={h} r={0} map={back} z={-t / 2 - 0.05} flip rough={0.8} />}
      <mesh position={[0, 0, t / 2 - 2]}>
        <planeGeometry args={[w, h]} />
        <meshPhysicalMaterial color="#ffffff" transmission={1} thickness={0.5} roughness={cfg.finish === 'glossy' ? 0.02 : 0.25} ior={1.3} envMapIntensity={0.6} transparent />
      </mesh>
    </group>
  );
}

function Wood({ w, h, cfg, front, back, woodMap }: PProps) {
  const t = cfg.thickness;
  const bevel = Math.min(cfg.extra, t * 0.4);
  const geo = useMemo(() => slabGeometry(w, h, t, cfg.radius, bevel), [w, h, t, cfg.radius, bevel]);
  useDispose(geo);
  const caps = useMemo(() => {
    if (!woodMap) return null;
    const c = woodMap.clone();
    c.wrapS = c.wrapT = THREE.RepeatWrapping;
    c.repeat.set(1 / w, 1 / h);
    c.offset.set(0.5, 0.5);
    c.needsUpdate = true;
    return c;
  }, [woodMap, w, h]);
  const sides = useMemo(() => {
    if (!woodMap) return null;
    const c = woodMap.clone();
    c.wrapS = c.wrapT = THREE.RepeatWrapping;
    c.repeat.set(1 / 120, 1 / 40);
    c.needsUpdate = true;
    return c;
  }, [woodMap]);
  useDispose(caps);
  useDispose(sides);
  const glossy = cfg.finish === 'glossy';
  const rough = glossy ? 0.22 : 0.7;
  const z = t / 2 + 0.05;
  const inset = bevel * 2;
  return (
    <group>
      <mesh geometry={geo} castShadow receiveShadow>
        <meshPhysicalMaterial attach="material-0" map={caps} roughness={rough} clearcoat={glossy ? 0.8 : 0} />
        <meshPhysicalMaterial attach="material-1" map={sides} color="#d8c1a3" roughness={rough} clearcoat={glossy ? 0.8 : 0} />
      </mesh>
      <Face w={w - inset} h={h - inset} r={Math.max(0, cfg.radius - bevel)} map={front} z={z} rough={rough} clearcoat={glossy ? 0.8 : 0} transparent />
      {back && <Face w={w - inset} h={h - inset} r={Math.max(0, cfg.radius - bevel)} map={back} z={-z} flip rough={rough} clearcoat={glossy ? 0.8 : 0} transparent />}
    </group>
  );
}

// ───────────── Escena ─────────────

function Spin({ target, x = 0, children }: { target: number; x?: number; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.y = THREE.MathUtils.damp(ref.current.rotation.y, target, 5, Math.min(dt, 0.05));
  });
  return <group ref={ref} position={[x, 0, 0]}>{children}</group>;
}

function CameraRig({ dist, fitKey, zoom }: { dist: number; fitKey: string; zoom: Studio3DProps['zoom'] }) {
  const { camera, controls } = useThree();
  const lastZoom = useRef(0);
  useEffect(() => {
    camera.position.set(dist * 0.26, dist * 0.1, dist);
    camera.lookAt(0, 0, 0);
    const c = controls as unknown as { target: THREE.Vector3; update: () => void } | null;
    c?.target.set(0, 0, 0);
    c?.update();
  }, [fitKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!zoom || zoom.n === lastZoom.current) return;
    lastZoom.current = zoom.n;
    const c = controls as unknown as { target: THREE.Vector3; update: () => void } | null;
    const target = c?.target ?? new THREE.Vector3();
    const dir = camera.position.clone().sub(target).multiplyScalar(zoom.factor);
    camera.position.copy(target).add(dir);
    c?.update();
  }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function CaptureBridge({ captureRef }: { captureRef: Studio3DProps['captureRef'] }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    captureRef.current = () => {
      gl.render(scene, camera);
      return gl.domElement.toDataURL('image/png');
    };
    return () => {
      captureRef.current = null;
    };
  }, [gl, scene, camera, captureRef]);
  return null;
}

function Product(props: PProps) {
  switch (props.cfg.model) {
    case 'stand': return <Stand {...props} />;
    case 'card': return <Card {...props} />;
    case 'wall': return <Wall {...props} />;
    case 'wood': return <Wood {...props} />;
    default: return <Acrylic {...props} />;
  }
}

const BG = { studio: '#e9ecf2', counter: '#e4ddd0', wall: '#d9d3c7' };

function Scene({ w, h, cfg, frontCanvas, backCanvas, view, autoRotate, resetKey, zoom, captureRef }: Studio3DProps) {
  const b = productBounds(w, h, cfg);
  const size = Math.max(b.w, b.h);
  const isWood = cfg.model === 'wood';
  const woodCanvas = useMemo(() => (isWood ? makeWoodCanvas(materialOf(cfg).color, 1024, 11) : null), [isWood, cfg.material]); // eslint-disable-line react-hooks/exhaustive-deps
  const woodTex = useTexture(woodCanvas);
  const frontFinal = useMemo(() => (isWood && woodCanvas && frontCanvas ? compositeOnWood(woodCanvas, frontCanvas, cfg.printMode, frontCanvas.width, frontCanvas.height) : frontCanvas), [isWood, woodCanvas, frontCanvas, cfg.printMode]);
  const backFinal = useMemo(() => (isWood && woodCanvas && backCanvas ? compositeOnWood(woodCanvas, backCanvas, 'print', backCanvas.width, backCanvas.height) : backCanvas), [isWood, woodCanvas, backCanvas]);
  const front = useTexture(frontFinal);
  const back = useTexture(backFinal);
  const props: PProps = { w, h, cfg, front, back, woodMap: woodTex };

  const mount = cfg.model === 'acrylic' && cfg.standoffs ? 12 : 0;
  const gap = view === 'both' ? b.w * 0.62 : 0;
  const bottom = -b.h / 2;
  const scene = cfg.scene;
  const bg = BG[scene];
  const fov = 32;
  const spanX = view === 'both' ? b.w * 2.3 : b.w;
  const dist = Math.max(b.h / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2)), spanX / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2) * 1.3)) * 1.45 + b.d;

  return (
    <>
      <color attach="background" args={[bg]} />
      <hemisphereLight args={['#ffffff', '#b9b2a6', 0.55]} />
      <directionalLight position={[size * 0.9, size * 1.5, size * 1.3]} intensity={2.6} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-camera-near={1} shadow-camera-far={size * 6} shadow-camera-left={-size * 1.3} shadow-camera-right={size * 1.3} shadow-camera-top={size * 1.3} shadow-camera-bottom={-size * 1.3} />
      <directionalLight position={[-size, size * 0.4, size * 0.8]} intensity={0.7} />
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={3} position={[0, size, size * 1.2]} scale={[size * 2.4, size * 0.9, 1]} />
        <Lightformer form="rect" intensity={1.6} position={[-size * 1.4, size * 0.3, size * 0.3]} rotation-y={Math.PI / 2} scale={[size * 1.2, size, 1]} />
        <Lightformer form="rect" intensity={1.2} position={[size * 1.4, size * 0.2, 0]} rotation-y={-Math.PI / 2} scale={[size * 1.2, size, 1]} />
        <Lightformer form="ring" intensity={1} position={[0, size * 0.2, -size * 1.4]} scale={size} />
      </Environment>

      {scene === 'counter' && (
        <mesh position={[0, bottom - 0.2, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[size * 8, size * 6]} />
          <meshStandardMaterial color="#b99a78" roughness={0.55} />
        </mesh>
      )}
      {scene === 'wall' && (
        <mesh position={[0, 0, -(b.d / 2 + mount + 0.3)]} receiveShadow>
          <planeGeometry args={[size * 8, size * 5]} />
          <meshStandardMaterial color="#e6e0d3" roughness={0.95} />
        </mesh>
      )}
      {scene !== 'counter' && scene !== 'wall' && <ContactShadows position={[0, bottom - 0.2, 0]} opacity={0.5} scale={size * 3.2} blur={2.6} far={size * 0.8} />}

      {view === 'both' ? (
        <>
          <Spin target={0} x={-gap}><Product {...props} /></Spin>
          <Spin target={Math.PI} x={gap}><Product {...props} /></Spin>
        </>
      ) : (
        <Spin target={view === 'back' ? Math.PI : 0}><Product {...props} /></Spin>
      )}

      <OrbitControls makeDefault enableDamping dampingFactor={0.09} enablePan minDistance={size * 0.5} maxDistance={size * 8} autoRotate={autoRotate} autoRotateSpeed={2.4} />
      <CameraRig dist={dist} fitKey={`${cfg.model}-${view}-${resetKey}`} zoom={zoom} />
      <CaptureBridge captureRef={captureRef} />
    </>
  );
}

/** Visor 3D interactivo. */
export default function Studio3D(props: Studio3DProps) {
  const b = productBounds(props.w, props.h, props.cfg);
  const d0 = Math.max(b.w, b.h) * 2.6;
  return (
    <Canvas shadows dpr={[1, 2]} camera={{ fov: 32, near: 1, far: 20000, position: [d0 * 0.26, d0 * 0.1, d0] }} gl={{ preserveDrawingBuffer: true, antialias: true }} data-testid="studio3d">
      <Scene {...props} />
    </Canvas>
  );
}
