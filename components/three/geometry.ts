// Geometría de los productos. Unidad de la escena: 1 = 1 mm. Todo se modela centrado en el origen, con el grosor en Z.
import * as THREE from 'three';

/** Rectángulo con esquinas redondeadas (centrado). */
export function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const x = -w / 2;
  const y = -h / 2;
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  const s = new THREE.Shape();
  if (rr < 0.001) {
    s.moveTo(x, y);
    s.lineTo(x + w, y);
    s.lineTo(x + w, y + h);
    s.lineTo(x, y + h);
    s.closePath();
    return s;
  }
  s.moveTo(x + rr, y);
  s.lineTo(x + w - rr, y);
  s.absarc(x + w - rr, y + rr, rr, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - rr);
  s.absarc(x + w - rr, y + h - rr, rr, 0, Math.PI / 2, false);
  s.lineTo(x + rr, y + h);
  s.absarc(x + rr, y + h - rr, rr, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + rr);
  s.absarc(x + rr, y + rr, rr, Math.PI, Math.PI * 1.5, false);
  s.closePath();
  return s;
}

/** Cara plana (para estampar el arte) con UV normalizadas 0..1 sobre el rectángulo w×h. */
export function faceGeometry(w: number, h: number, r: number): THREE.ShapeGeometry {
  const g = new THREE.ShapeGeometry(roundedRectShape(w, h, r), 20);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h);
  uv.needsUpdate = true;
  return g;
}

/** Placa con biselado fino. El grosor total es exactamente `t` (centrada en Z). */
export function slabGeometry(w: number, h: number, t: number, r: number, bevel: number): THREE.ExtrudeGeometry {
  const b = Math.max(0, Math.min(bevel, t * 0.45, w * 0.2, h * 0.2));
  const depth = Math.max(t - 2 * b, 0.01);
  const g = new THREE.ExtrudeGeometry(roundedRectShape(w - 2 * b, h - 2 * b, Math.max(r - b, 0)), {
    depth,
    bevelEnabled: b > 0.001,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 4,
    curveSegments: 20,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}

export function boxGeometry(w: number, h: number, d: number) {
  return new THREE.BoxGeometry(w, h, d);
}
