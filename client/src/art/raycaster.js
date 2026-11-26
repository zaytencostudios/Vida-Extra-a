/**
 * Raycaster ortográfico isométrico para generar sprites de pixel art.
 *
 * Proyección (idéntica a la del juego):
 *   pantallaX = X − Y
 *   pantallaY = (X + Y) / 2 − Z
 * Una baldosa mide 32 unidades en X/Y y se ve como un rombo de 64×32 px.
 * Cada píxel lanza un rayo en dirección (−1,−1,−1) (desde el espectador).
 *
 * Las primitivas pueden vivir en un "espacio" local (rotado y escalado) para
 * modelar personajes con proporciones correctas en las 8 direcciones.
 */
import { shade } from './color.js';

const INV_SQRT3 = 1 / Math.sqrt(3);
const RD = [-INV_SQRT3, -INV_SQRT3, -INV_SQRT3];
const FAR = 2000;

/** Luz principal (sol) por defecto: desde arriba a la izquierda. */
export const DEFAULT_LIGHT = normalize([-0.38, 0.62, 1.0]);

export function normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** Espacio local: rotación en Z + escala anisotrópica + traslación. */
export class Space {
  constructor({ origin = [0, 0, 0], angle = 0, sx = 1, sy = 1, sz = 1 } = {}) {
    this.origin = origin;
    this.c = Math.cos(angle);
    this.s = Math.sin(angle);
    this.sx = sx;
    this.sy = sy;
    this.sz = sz;
  }
  /** local → mundo */
  toWorld(p) {
    const x = p[0] * this.sx;
    const y = p[1] * this.sy;
    return [this.origin[0] + x * this.c - y * this.s, this.origin[1] + x * this.s + y * this.c, this.origin[2] + p[2] * this.sz];
  }
  /** mundo → local (punto) */
  toLocal(p) {
    const x = p[0] - this.origin[0];
    const y = p[1] - this.origin[1];
    return [(x * this.c + y * this.s) / this.sx, (-x * this.s + y * this.c) / this.sy, (p[2] - this.origin[2]) / this.sz];
  }
  /** mundo → local (dirección, sin traslación) */
  dirToLocal(d) {
    return [(d[0] * this.c + d[1] * this.s) / this.sx, (-d[0] * this.s + d[1] * this.c) / this.sy, d[2] / this.sz];
  }
  /** normal local → normal mundo (inversa transpuesta) */
  normalToWorld(n) {
    const x = n[0] / this.sx;
    const y = n[1] / this.sy;
    return normalize([x * this.c - y * this.s, x * this.s + y * this.c, n[2] / this.sz]);
  }
}

// ───────────── Intersecciones (en espacio local de la primitiva) ─────────────

function hitBox(p, ro, rd) {
  let tmin = -Infinity;
  let tmax = Infinity;
  let face = -1;
  for (let a = 0; a < 3; a++) {
    const o = ro[a];
    const d = rd[a];
    const lo = p.min[a];
    const hi = p.max[a];
    if (Math.abs(d) < 1e-9) {
      if (o < lo || o > hi) return null;
      continue;
    }
    let t1 = (lo - o) / d;
    let t2 = (hi - o) / d;
    let f1 = a * 2;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      f1 = a * 2 + 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      face = f1;
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (tmin < 0) return null;
  return { t: tmin, face };
}

const BOX_NORMALS = [
  [-1, 0, 0],
  [1, 0, 0],
  [0, -1, 0],
  [0, 1, 0],
  [0, 0, -1],
  [0, 0, 1],
];

function hitConvex(p, ro, rd) {
  let tEnter = -Infinity;
  let tExit = Infinity;
  let face = -1;
  const planes = p.planes;
  for (let i = 0; i < planes.length; i++) {
    const pl = planes[i];
    const denom = dot(pl.n, rd);
    const num = pl.d - dot(pl.n, ro);
    if (Math.abs(denom) < 1e-9) {
      if (num < 0) return null;
      continue;
    }
    const t = num / denom;
    if (denom < 0) {
      if (t > tEnter) {
        tEnter = t;
        face = i;
      }
    } else if (t < tExit) tExit = t;
    if (tEnter > tExit) return null;
  }
  if (tEnter < 0 || face < 0) return null;
  return { t: tEnter, face };
}

function hitEllipsoid(p, ro, rd) {
  const r = p.radii;
  const ox = (ro[0] - p.center[0]) / r[0];
  const oy = (ro[1] - p.center[1]) / r[1];
  const oz = (ro[2] - p.center[2]) / r[2];
  const dx = rd[0] / r[0];
  const dy = rd[1] / r[1];
  const dz = rd[2] / r[2];
  const a = dx * dx + dy * dy + dz * dz;
  const b = ox * dx + oy * dy + oz * dz;
  const c = ox * ox + oy * oy + oz * oz - 1;
  const h = b * b - a * c;
  if (h < 0) return null;
  const t = (-b - Math.sqrt(h)) / a;
  if (t < 0) return null;
  return { t, face: 0 };
}

function hitCapsule(p, ro, rd) {
  const pa = p.a;
  const pb = p.b;
  const ra = p.r;
  const ba = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
  const oa = [ro[0] - pa[0], ro[1] - pa[1], ro[2] - pa[2]];
  const baba = dot(ba, ba);
  const bard = dot(ba, rd);
  const baoa = dot(ba, oa);
  const rdoa = dot(rd, oa);
  const oaoa = dot(oa, oa);
  const a = baba - bard * bard;
  const b = baba * rdoa - baoa * bard;
  const c = baba * oaoa - baoa * baoa - ra * ra * baba;
  const h = b * b - a * c;
  if (h >= 0 && a > 1e-9) {
    const t = (-b - Math.sqrt(h)) / a;
    const y = baoa + t * bard;
    if (y > 0 && y < baba) return t > 0 ? { t, face: 0 } : null;
  }
  // tapas esféricas
  let best = null;
  for (const cen of [pa, pb]) {
    const oc = [ro[0] - cen[0], ro[1] - cen[1], ro[2] - cen[2]];
    const bb = dot(rd, oc);
    const cc = dot(oc, oc) - ra * ra;
    const hh = bb * bb - cc;
    if (hh > 0) {
      const t = -bb - Math.sqrt(hh);
      if (t > 0 && (!best || t < best.t)) best = { t, face: 0 };
    }
  }
  return best;
}

function hitCylinder(p, ro, rd) {
  const a = p.a;
  const b = p.b;
  const ra = p.r;
  const ba = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const oc = [ro[0] - a[0], ro[1] - a[1], ro[2] - a[2]];
  const baba = dot(ba, ba);
  const bard = dot(ba, rd);
  const baoc = dot(ba, oc);
  const k2 = baba - bard * bard;
  const k1 = baba * dot(oc, rd) - baoc * bard;
  const k0 = baba * dot(oc, oc) - baoc * baoc - ra * ra * baba;
  if (Math.abs(k2) < 1e-9) {
    // rayo paralelo al eje: sólo tapas
    if (k0 > 0) return null;
    const t = ((bard > 0 ? 0 : baba) - baoc) / bard;
    return t > 0 ? { t, face: bard > 0 ? 1 : 2 } : null;
  }
  let h = k1 * k1 - k2 * k0;
  if (h < 0) return null;
  h = Math.sqrt(h);
  let t = (-k1 - h) / k2;
  const y = baoc + t * bard;
  if (y > 0 && y < baba) return t > 0 ? { t, face: 0 } : null;
  t = ((y < 0 ? 0 : baba) - baoc) / bard;
  if (Math.abs(k1 + k2 * t) < h && t > 0) return { t, face: y < 0 ? 1 : 2 };
  return null;
}

function normalOf(p, hp, face) {
  switch (p.type) {
    case 'box':
      return BOX_NORMALS[face];
    case 'convex':
      return p.planes[face].n;
    case 'ellipsoid': {
      const r = p.radii;
      return normalize([
        (hp[0] - p.center[0]) / (r[0] * r[0]),
        (hp[1] - p.center[1]) / (r[1] * r[1]),
        (hp[2] - p.center[2]) / (r[2] * r[2]),
      ]);
    }
    case 'capsule': {
      const ba = [p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]];
      const pa = [hp[0] - p.a[0], hp[1] - p.a[1], hp[2] - p.a[2]];
      const h = Math.max(0, Math.min(1, dot(pa, ba) / dot(ba, ba)));
      return normalize([pa[0] - h * ba[0], pa[1] - h * ba[1], pa[2] - h * ba[2]]);
    }
    case 'cylinder': {
      const ba = [p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]];
      const bl = Math.hypot(ba[0], ba[1], ba[2]);
      if (face === 1) return [-ba[0] / bl, -ba[1] / bl, -ba[2] / bl];
      if (face === 2) return [ba[0] / bl, ba[1] / bl, ba[2] / bl];
      const pa = [hp[0] - p.a[0], hp[1] - p.a[1], hp[2] - p.a[2]];
      const h = dot(pa, ba) / (bl * bl);
      return normalize([pa[0] - h * ba[0], pa[1] - h * ba[1], pa[2] - h * ba[2]]);
    }
    default:
      return [0, 0, 1];
  }
}

const HIT = { box: hitBox, convex: hitConvex, ellipsoid: hitEllipsoid, capsule: hitCapsule, cylinder: hitCylinder };

/** Caja delimitadora local de una primitiva. */
function localBounds(p) {
  switch (p.type) {
    case 'box':
      return [p.min, p.max];
    case 'convex':
      return [p.bmin, p.bmax];
    case 'ellipsoid':
      return [
        [p.center[0] - p.radii[0], p.center[1] - p.radii[1], p.center[2] - p.radii[2]],
        [p.center[0] + p.radii[0], p.center[1] + p.radii[1], p.center[2] + p.radii[2]],
      ];
    case 'capsule':
    case 'cylinder': {
      const r = p.r;
      return [
        [Math.min(p.a[0], p.b[0]) - r, Math.min(p.a[1], p.b[1]) - r, Math.min(p.a[2], p.b[2]) - r],
        [Math.max(p.a[0], p.b[0]) + r, Math.max(p.a[1], p.b[1]) + r, Math.max(p.a[2], p.b[2]) + r],
      ];
    }
    default:
      return [
        [0, 0, 0],
        [0, 0, 0],
      ];
  }
}

export function project(w) {
  return [w[0] - w[1], (w[0] + w[1]) / 2 - w[2]];
}

// ───────────── Constructores de primitivas ─────────────

export const P = {
  box(min, max, mat, extra = {}) {
    return { type: 'box', min, max, mat, ...extra };
  },
  ellipsoid(center, radii, mat, extra = {}) {
    return { type: 'ellipsoid', center, radii: Array.isArray(radii) ? radii : [radii, radii, radii], mat, ...extra };
  },
  sphere(center, r, mat, extra = {}) {
    return P.ellipsoid(center, [r, r, r], mat, extra);
  },
  capsule(a, b, r, mat, extra = {}) {
    return { type: 'capsule', a, b, r, mat, ...extra };
  },
  cylinder(a, b, r, mat, extra = {}) {
    return { type: 'cylinder', a, b, r, mat, ...extra };
  },
  /** planes: [{n:[x,y,z], d}] con interior n·p <= d; bmin/bmax caja que la contiene */
  convex(planes, bmin, bmax, mat, extra = {}) {
    return { type: 'convex', planes: planes.map((pl) => ({ n: normalize(pl.n), d: pl.d / Math.hypot(...pl.n) })), bmin, bmax, mat, ...extra };
  },
};

/**
 * Renderiza un conjunto de primitivas.
 * @param {Array} prims
 * @param {object} opt
 *   width,height,originX,originY: tamaño fijo y posición del origen del mundo en el lienzo
 *   (si no se dan, se calculan automáticamente con margen `pad`)
 *   bands: número de bandas de iluminación
 *   outline: 'outer' | 'inner' | 'none'
 *   edgeDepth: umbral para líneas internas por discontinuidad de profundidad
 * @returns {{canvas:HTMLCanvasElement, glow:HTMLCanvasElement|null, originX:number, originY:number}}
 */
export function renderPrims(prims, opt = {}) {
  const light = opt.light || DEFAULT_LIGHT;
  const bands = opt.bands ?? 5;
  const ambient = opt.ambient ?? 0.58;
  const diffuse = opt.diffuse ?? 0.58;

  // Precalcular límites en pantalla
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of prims) {
    const [lo, hi] = localBounds(p);
    let pminX = Infinity;
    let pminY = Infinity;
    let pmaxX = -Infinity;
    let pmaxY = -Infinity;
    for (let i = 0; i < 8; i++) {
      const c = [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]];
      const w = p.space ? p.space.toWorld(c) : c;
      const s = project(w);
      if (s[0] < pminX) pminX = s[0];
      if (s[0] > pmaxX) pmaxX = s[0];
      if (s[1] < pminY) pminY = s[1];
      if (s[1] > pmaxY) pmaxY = s[1];
    }
    p._sb = [pminX, pminY, pmaxX, pmaxY];
    minX = Math.min(minX, pminX);
    minY = Math.min(minY, pminY);
    maxX = Math.max(maxX, pmaxX);
    maxY = Math.max(maxY, pmaxY);
  }
  const pad = opt.pad ?? 2;
  const ox = opt.originX ?? Math.ceil(-minX) + pad;
  const oy = opt.originY ?? Math.ceil(-minY) + pad;
  const W = opt.width ?? Math.ceil(maxX - minX) + pad * 2 + 1;
  const H = opt.height ?? Math.ceil(maxY - minY) + pad * 2 + 1;

  const N = W * H;
  const depth = new Float32Array(N).fill(Infinity);
  const pid = new Int16Array(N).fill(-1);
  const face = new Int8Array(N);

  const ro = [0, 0, 0];
  for (let k = 0; k < prims.length; k++) {
    const p = prims[k];
    const fn = HIT[p.type];
    const [a, b, c, d] = p._sb;
    const x0 = Math.max(0, Math.floor(a + ox) - 1);
    const x1 = Math.min(W - 1, Math.ceil(c + ox) + 1);
    const y0 = Math.max(0, Math.floor(b + oy) - 1);
    const y1 = Math.min(H - 1, Math.ceil(d + oy) + 1);
    let rdL = RD;
    let scaleT = 1;
    if (p.space) {
      const raw = p.space.dirToLocal(RD);
      const l = Math.hypot(raw[0], raw[1], raw[2]);
      rdL = [raw[0] / l, raw[1] / l, raw[2] / l];
      scaleT = 1 / l;
    }
    for (let py = y0; py <= y1; py++) {
      const sy = py + 0.5 - oy;
      for (let px = x0; px <= x1; px++) {
        const sx = px + 0.5 - ox;
        ro[0] = sx / 2 + FAR;
        ro[1] = -sx / 2 + FAR;
        ro[2] = -sy + FAR;
        const roL = p.space ? p.space.toLocal(ro) : ro;
        const h = fn(p, roL, rdL);
        if (!h) continue;
        const tw = h.t * scaleT;
        const i = py * W + px;
        if (tw < depth[i]) {
          if (p.clip) {
            const hp = [roL[0] + rdL[0] * h.t, roL[1] + rdL[1] * h.t, roL[2] + rdL[2] * h.t];
            if (!p.clip(hp)) continue;
          }
          depth[i] = tw;
          pid[i] = k;
          face[i] = h.face;
        }
      }
    }
  }

  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(W, H);
  const data = img.data;
  let glow = null;
  let gdata = null;
  if (opt.emissive) {
    glow = makeCanvas(W, H);
    gdata = new Uint8ClampedArray(N * 4);
  }
  const hitInfo = { x: 0, y: 0, z: 0, n: null, face: 0, prim: null, wx: 0, wy: 0, wz: 0, px: 0, py: 0 };
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const i = py * W + px;
      const k = pid[i];
      if (k < 0) continue;
      const p = prims[k];
      const sx = px + 0.5 - ox;
      const sy = py + 0.5 - oy;
      ro[0] = sx / 2 + FAR;
      ro[1] = -sx / 2 + FAR;
      ro[2] = -sy + FAR;
      const t = depth[i];
      const wp = [ro[0] + RD[0] * t, ro[1] + RD[1] * t, ro[2] + RD[2] * t];
      const lp = p.space ? p.space.toLocal(wp) : wp;
      const nl = normalOf(p, lp, face[i]);
      const nw = p.space ? p.space.normalToWorld(nl) : nl;
      hitInfo.x = lp[0];
      hitInfo.y = lp[1];
      hitInfo.z = lp[2];
      hitInfo.wx = wp[0];
      hitInfo.wy = wp[1];
      hitInfo.wz = wp[2];
      hitInfo.n = nl;
      hitInfo.nw = nw;
      hitInfo.face = face[i];
      hitInfo.prim = p;
      hitInfo.px = px;
      hitInfo.py = py;
      let res = typeof p.mat === 'function' ? p.mat(hitInfo) : p.mat;
      let col;
      let em = null;
      let lit = true;
      let alpha = 255;
      if (Array.isArray(res)) col = res;
      else {
        col = res.c;
        em = res.e || null;
        if (res.lit === false) lit = false;
        if (res.a !== undefined) alpha = res.a;
      }
      let out = col;
      if (lit) {
        const ndl = dot(nw, light);
        let s = ambient + diffuse * Math.max(0, ndl) + (res.ao ?? 0);
        if (bands > 0) s = Math.round(s * bands) / bands;
        out = shade(col, s);
      }
      data[i * 4] = out[0];
      data[i * 4 + 1] = out[1];
      data[i * 4 + 2] = out[2];
      data[i * 4 + 3] = alpha;
      if (em && gdata) {
        gdata[i * 4] = em[0];
        gdata[i * 4 + 1] = em[1];
        gdata[i * 4 + 2] = em[2];
        gdata[i * 4 + 3] = 255;
      }
    }
  }

  // Líneas internas por discontinuidad de profundidad (se dibujan en el píxel más lejano)
  const edge = opt.edgeDepth ?? 0;
  if (edge > 0) {
    const dark = opt.edgeDarken ?? 0.72;
    const marks = new Uint8Array(N);
    for (let py = 0; py < H; py++)
      for (let px = 0; px < W; px++) {
        const i = py * W + px;
        if (pid[i] < 0) continue;
        const d0 = depth[i];
        const nb = [px > 0 ? i - 1 : -1, px < W - 1 ? i + 1 : -1, py > 0 ? i - W : -1, py < H - 1 ? i + W : -1];
        for (const j of nb) {
          if (j < 0 || pid[j] < 0) continue;
          if (d0 - depth[j] > edge && pid[j] !== pid[i]) {
            marks[i] = 1;
            break;
          }
        }
      }
    for (let i = 0; i < N; i++)
      if (marks[i]) {
        data[i * 4] *= dark;
        data[i * 4 + 1] *= dark;
        data[i * 4 + 2] *= dark * 1.05;
      }
  }

  if (opt.outline === 'outer') {
    const oc = opt.outlineColor || [28, 22, 36];
    const src = new Uint8ClampedArray(data);
    for (let py = 0; py < H; py++)
      for (let px = 0; px < W; px++) {
        const i = py * W + px;
        if (src[i * 4 + 3] > 0) continue;
        let n = -1;
        if (px > 0 && src[(i - 1) * 4 + 3] > 0) n = i - 1;
        else if (px < W - 1 && src[(i + 1) * 4 + 3] > 0) n = i + 1;
        else if (py > 0 && src[(i - W) * 4 + 3] > 0) n = i - W;
        else if (py < H - 1 && src[(i + W) * 4 + 3] > 0) n = i + W;
        if (n < 0) continue;
        if (opt.outlineSelective) {
          // contorno selectivo: versión oscura y cálida del color vecino (estilo pixel art «suave»)
          data[i * 4] = src[n * 4] * 0.42 + 26;
          data[i * 4 + 1] = src[n * 4 + 1] * 0.36 + 12;
          data[i * 4 + 2] = src[n * 4 + 2] * 0.4 + 22;
        } else {
          data[i * 4] = oc[0] * 0.7 + src[n * 4] * 0.18;
          data[i * 4 + 1] = oc[1] * 0.7 + src[n * 4 + 1] * 0.18;
          data[i * 4 + 2] = oc[2] * 0.7 + src[n * 4 + 2] * 0.18;
        }
        data[i * 4 + 3] = opt.outlineAlpha ?? 235;
      }
  } else if (opt.outline === 'inner') {
    const src = new Uint8ClampedArray(data);
    const k = opt.innerDarken ?? 0.62;
    for (let py = 0; py < H; py++)
      for (let px = 0; px < W; px++) {
        const i = py * W + px;
        if (src[i * 4 + 3] === 0) continue;
        const edgePix =
          (px > 0 && src[(i - 1) * 4 + 3] === 0) ||
          (px < W - 1 && src[(i + 1) * 4 + 3] === 0) ||
          (py > 0 && src[(i - W) * 4 + 3] === 0) ||
          (py < H - 1 && src[(i + W) * 4 + 3] === 0);
        // El borde inferior (contacto con el suelo) no se oscurece tanto
        if (edgePix) {
          const bottom = py < H - 1 && src[(i + W) * 4 + 3] === 0;
          const kk = bottom ? (1 + k) / 2 : k;
          data[i * 4] *= kk;
          data[i * 4 + 1] *= kk;
          data[i * 4 + 2] *= kk;
        }
      }
  }

  ctx.putImageData(img, 0, 0);
  if (glow && gdata) {
    const gimg = new ImageData(gdata, W, H);
    glow.getContext('2d').putImageData(gimg, 0, 0);
  }
  return { canvas, glow, originX: ox, originY: oy, width: W, height: H };
}

export function makeCanvas(w, h) {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return new OffscreenCanvas(w, h);
}
