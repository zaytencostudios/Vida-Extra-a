/**
 * Vegetación, mobiliario urbano y vehículos generados proceduralmente.
 * Todas las funciones devuelven el resultado de renderPrims con el origen en
 * la esquina (x,y,0) de la huella del objeto (o en el centro para vehículos).
 */
import { hash2 } from '@vida/shared';
import { hex, mix, scale, CAR_COLORS } from './color.js';
import { P, Space, renderPrims } from './raycaster.js';

const U = 32;

function leafMat(base, light, seed) {
  const b = hex(base);
  const l = hex(light);
  return (h) => {
    const r = hash2(Math.floor(h.x / 3), Math.floor(h.y / 3) + Math.floor(h.z / 3) * 17, seed);
    const r2 = hash2(Math.floor(h.x), Math.floor(h.y) + Math.floor(h.z) * 31, seed + 1);
    let c = mix(b, l, r * 0.55);
    if (r2 > 0.88) c = mix(c, l, 0.7);
    else if (r2 < 0.1) c = scale(c, 0.75);
    return c;
  };
}

const barkMat = (h) => (Math.floor(h.z / 3) % 2 && hash2(Math.floor(h.x), Math.floor(h.z), 3) > 0.6 ? [84, 58, 40] : [110, 78, 52]);
const birchBark = (h) => (hash2(Math.floor(h.z / 2), Math.floor(h.x + h.y), 5) > 0.75 ? [40, 38, 36] : [226, 222, 212]);

export function renderTree(type, scaleK = 1, seed = 1) {
  const s = scaleK;
  const cx = 16;
  const cy = 16;
  const prims = [];
  const r = (k) => hash2(seed, k, 21);
  switch (type) {
    case 'pine': {
      prims.push(P.cylinder([cx, cy, 0], [cx, cy, 20 * s], 3 * s, barkMat));
      const m = leafMat('#2f5d3a', '#4f8a4f', seed);
      const layers = 4;
      for (let i = 0; i < layers; i++) {
        const t = i / layers;
        prims.push(P.ellipsoid([cx, cy, (22 + i * 17) * s], [(19 - t * 13) * s, (19 - t * 13) * s, 13 * s], m));
      }
      prims.push(P.ellipsoid([cx, cy, (22 + layers * 17) * s], [4 * s, 4 * s, 8 * s], m));
      break;
    }
    case 'birch': {
      prims.push(P.cylinder([cx, cy, 0], [cx, cy, 52 * s], 2.6 * s, birchBark));
      const m = leafMat('#6f9e3e', '#b5d06a', seed);
      for (let i = 0; i < 5; i++) {
        const a = r(i) * Math.PI * 2;
        prims.push(P.ellipsoid([cx + Math.cos(a) * 6 * s, cy + Math.sin(a) * 6 * s, (52 + r(i + 9) * 26) * s], [10 * s, 10 * s, 15 * s], m));
      }
      break;
    }
    case 'bush': {
      const m = leafMat('#4c7a3a', '#86b35a', seed);
      prims.push(P.ellipsoid([cx, cy, 9 * s], [13 * s, 13 * s, 10 * s], m));
      prims.push(P.ellipsoid([cx + 6, cy - 5, 13 * s], [8 * s, 8 * s, 8 * s], m));
      if (r(3) > 0.5) {
        const fl = hex(['#f2c94c', '#e88aa5', '#f7f2e8'][Math.floor(r(4) * 3)]);
        prims.push(P.sphere([cx - 5, cy + 7, 15 * s], 3.4, fl));
      }
      break;
    }
    case 'round': {
      prims.push(P.cylinder([cx, cy, 0], [cx, cy, 34 * s], 3 * s, barkMat));
      const m = leafMat('#4d8a3c', '#9cc95b', seed);
      prims.push(P.ellipsoid([cx, cy, 52 * s], [20 * s, 20 * s, 21 * s], m));
      prims.push(P.ellipsoid([cx + 7 * s, cy + 6 * s, 60 * s], [11 * s, 11 * s, 11 * s], m));
      break;
    }
    default: {
      // roble
      prims.push(P.cylinder([cx, cy, 0], [cx, cy, 32 * s], 3.6 * s, barkMat));
      prims.push(P.capsule([cx, cy, 26 * s], [cx + 8 * s, cy - 4 * s, 42 * s], 2 * s, barkMat));
      const m = leafMat('#3f7a35', '#8dbb52', seed);
      const blobs = [
        [0, 0, 54, 18],
        [-12, 5, 46, 13],
        [11, -4, 47, 14],
        [3, 11, 48, 13],
        [-4, -10, 60, 13],
        [6, 4, 68, 12],
      ];
      for (const [dx, dy, dz, rr] of blobs) prims.push(P.sphere([cx + dx * s, cy + dy * s, dz * s], rr * s * (0.9 + r(dx + dy) * 0.2), m));
    }
  }
  return renderPrims(prims, { outline: 'outer', outlineAlpha: 160, outlineColor: [22, 38, 24], edgeDepth: 7, edgeDarken: 0.82, bands: 5 });
}

// ───────────── Mobiliario ─────────────

const METAL = [72, 76, 84];
const METAL_L = [150, 156, 164];
const WOOD = [168, 116, 70];
const STONE = [196, 188, 172];

/** Gira una caja dentro de la baldosa según rot (0..3) alrededor del centro. */
function rotBox(min, max, rot, w = U, d = U) {
  const rx = (x, y) => {
    let cx = x - w / 2;
    let cy = y - d / 2;
    for (let i = 0; i < rot; i++) {
      const t = cx;
      cx = cy;
      cy = -t;
    }
    return [cx + w / 2, cy + d / 2];
  };
  const a = rx(min[0], min[1]);
  const b = rx(max[0], max[1]);
  return [
    [Math.min(a[0], b[0]), Math.min(a[1], b[1]), min[2]],
    [Math.max(a[0], b[0]), Math.max(a[1], b[1]), max[2]],
  ];
}

function rb(prims, min, max, rot, mat) {
  const [a, b] = rotBox(min, max, rot);
  prims.push(P.box(a, b, mat));
}

export function renderProp(obj) {
  const prims = [];
  const rot = obj.rot || 0;
  const W = (obj.w || 1) * U;
  const D = (obj.d || 1) * U;
  const cx = W / 2;
  const cy = D / 2;
  let light = null; // posición de la fuente de luz (mundo local) para el brillo nocturno
  let outline = 'inner';
  switch (obj.type) {
    case 'lamp': {
      prims.push(P.cylinder([cx, cy, 0], [cx, cy, 6], 3.6, METAL));
      prims.push(P.cylinder([cx, cy, 6], [cx, cy, 86], 1.5, METAL));
      // brazo hacia la calzada
      const dirs = [
        [0, -1],
        [-1, 0],
        [0, 1],
        [1, 0],
      ];
      const [dx, dy] = dirs[rot % 4];
      const ax = cx + dx * 14;
      const ay = cy + dy * 14;
      prims.push(P.capsule([cx, cy, 84], [ax, ay, 86], 1.2, METAL));
      prims.push(P.box([ax - 5, ay - 5, 80], [ax + 5, ay + 5, 85], (h) => (h.face === 4 ? { c: [255, 236, 190], e: [255, 220, 150], lit: false } : [60, 64, 70])));
      light = [ax, ay, 80];
      break;
    }
    case 'traffic_light': {
      prims.push(P.cylinder([cx, cy, 0], [cx, cy, 70], 1.6, [60, 62, 66]));
      prims.push(P.box([cx - 3, cy - 3, 52], [cx + 3, cy + 3, 70], (h) => {
        const z = h.z;
        const lamp = (z0, col) => Math.abs(z - z0) < 2.2;
        if (h.face === 1 || h.face === 3) {
          if (lamp(66)) return { c: [120, 30, 30], e: [60, 10, 10] };
          if (lamp(61)) return { c: [140, 110, 20], e: [40, 30, 0] };
          if (lamp(56)) return { c: [60, 230, 120], e: [60, 255, 140], lit: false };
        }
        return [40, 42, 46];
      }));
      break;
    }
    case 'bench': {
      // rot 0: mira a +Y (respaldo en y bajo)
      rb(prims, [4, 12, 0], [6, 16, 9], rot, METAL);
      rb(prims, [26, 12, 0], [28, 16, 9], rot, METAL);
      rb(prims, [3, 11, 9], [29, 21, 11], rot, (h) => (Math.floor((h.y + h.x) / 3) % 2 ? WOOD : scale(WOOD, 0.85)));
      rb(prims, [3, 9, 11], [29, 11, 22], rot, (h) => (Math.floor(h.z / 3) % 2 ? WOOD : scale(WOOD, 0.85)));
      break;
    }
    case 'bin': {
      prims.push(P.cylinder([cx, cy, 0], [cx, cy, 18], 5.5, (h) => (Math.floor(h.z) % 5 === 0 ? [38, 90, 60] : [52, 120, 80])));
      prims.push(P.cylinder([cx, cy, 18], [cx, cy, 20], 6.2, [40, 44, 46]));
      break;
    }
    case 'hydrant': {
      prims.push(P.cylinder([cx, cy, 0], [cx, cy, 13], 3.6, [200, 50, 40]));
      prims.push(P.sphere([cx, cy, 13], 3.6, [210, 60, 45]));
      prims.push(P.capsule([cx - 5, cy, 9], [cx + 5, cy, 9], 1.5, [220, 200, 60]));
      break;
    }
    case 'mailbox': {
      prims.push(P.box([cx - 1, cy - 1, 0], [cx + 1, cy + 1, 14], METAL));
      prims.push(P.box([cx - 5, cy - 4, 14], [cx + 5, cy + 4, 26], (h) => (h.face === 5 ? [40, 80, 150] : [52, 100, 180])));
      break;
    }
    case 'hedge': {
      const m = leafMat('#3e6b33', '#6f9e4c', obj.x * 7 + obj.y);
      prims.push(P.box([2, 2, 0], [30, 30, 20], m));
      prims.push(P.ellipsoid([16, 16, 20], [14, 14, 4], m));
      outline = 'none';
      break;
    }
    case 'fountain': {
      const r = Math.min(W, D) / 2 - 4;
      prims.push(P.cylinder([cx, cy, 0], [cx, cy, 12], r, (h) => (h.face === 2 ? [74, 140, 175] : Math.floor(h.z) % 4 === 0 ? scale(STONE, 0.85) : STONE)));
      prims.push(P.cylinder([cx, cy, 12], [cx, cy, 12.5], r - 4, { c: [96, 166, 200], e: [30, 60, 80] }));
      prims.push(P.cylinder([cx, cy, 0], [cx, cy, 34], 4, STONE));
      prims.push(P.cylinder([cx, cy, 30], [cx, cy, 36], 14, (h) => (h.face === 2 ? [96, 170, 205] : STONE)));
      prims.push(P.ellipsoid([cx, cy, 44], [3, 3, 8], [190, 225, 240]));
      break;
    }
    case 'umbrella_table': {
      const cols = ['#e63946', '#2a9d8f', '#e9c46a', '#457b9d'].map(hex);
      const uc = cols[(obj.color || 0) % cols.length];
      prims.push(P.cylinder([cx, cy, 0], [cx, cy, 15], 9, (h) => (h.face === 2 ? [236, 232, 224] : [200, 196, 188])));
      prims.push(P.cylinder([cx, cy, 0], [cx, cy, 52], 1, METAL));
      prims.push(P.ellipsoid([cx, cy, 50], [20, 20, 7], (h) => (Math.floor(Math.atan2(h.y - cy, h.x - cx) * 2.5 + 8) % 2 ? uc : [246, 242, 232]), { clip: (p) => p[2] > 49 }));
      for (const [dx, dy] of [
        [-12, 0],
        [12, 0],
        [0, 12],
      ])
        prims.push(P.box([cx + dx - 3, cy + dy - 3, 0], [cx + dx + 3, cy + dy + 3, 9], METAL_L));
      break;
    }
    case 'slide': {
      prims.push(P.box([6, 6, 0], [26, 24, 34], (h) => (h.face === 5 ? [230, 80, 60] : Math.floor(h.z / 6) % 2 ? [250, 200, 60] : [70, 140, 200])));
      prims.push(
        P.convex(
          [
            { n: [0, 34, 60], d: 34 * 24 + 60 * 34 },
            { n: [0, -34, -60], d: -(34 * 24 + 60 * 30) },
            { n: [-1, 0, 0], d: -10 },
            { n: [1, 0, 0], d: 22 },
            { n: [0, -1, 0], d: -24 },
            { n: [0, 1, 0], d: 84 },
          ],
          [10, 24, 0],
          [22, 84, 36],
          [230, 80, 60]
        )
      );
      break;
    }
    case 'swings': {
      prims.push(P.capsule([4, 8, 0], [4, 16, 44], 1.4, [60, 120, 180]));
      prims.push(P.capsule([4, 24, 0], [4, 16, 44], 1.4, [60, 120, 180]));
      prims.push(P.capsule([W - 4, 8, 0], [W - 4, 16, 44], 1.4, [60, 120, 180]));
      prims.push(P.capsule([W - 4, 24, 0], [W - 4, 16, 44], 1.4, [60, 120, 180]));
      prims.push(P.capsule([4, 16, 44], [W - 4, 16, 44], 1.6, [60, 120, 180]));
      for (const x of [W * 0.3, W * 0.7]) {
        prims.push(P.cylinder([x - 4, 16, 14], [x - 4, 16, 44], 0.4, METAL));
        prims.push(P.cylinder([x + 4, 16, 14], [x + 4, 16, 44], 0.4, METAL));
        prims.push(P.box([x - 5, 13, 12], [x + 5, 19, 14], [230, 80, 60]));
      }
      break;
    }
    case 'hoop':
    case 'goal': {
      if (obj.type === 'hoop') {
        const bx = rot === 0 ? 4 : W - 4;
        prims.push(P.cylinder([bx, cy, 0], [bx, cy, 70], 2, METAL));
        prims.push(P.box([bx - 1, cy - 12, 60], [bx + 1, cy + 12, 80], [244, 244, 240]));
        const rx = rot === 0 ? bx + 8 : bx - 8;
        prims.push(P.cylinder([rx, cy, 64], [rx, cy, 65], 6, [230, 90, 40], { clip: (p) => Math.hypot(p[0] - rx, p[1] - cy) > 4.8 }));
              } else {
        const y = rot === 0 ? 4 : D - 4;
        prims.push(P.capsule([2, y, 0], [2, y, 30], 1.4, [245, 245, 245]));
        prims.push(P.capsule([W - 2, y, 0], [W - 2, y, 30], 1.4, [245, 245, 245]));
        prims.push(P.capsule([2, y, 30], [W - 2, y, 30], 1.4, [245, 245, 245]));
        const ny = rot === 0 ? -8 : D + 8;
        prims.push(
          P.box([2, Math.min(y, ny), 0], [W - 2, Math.max(y, ny), 28], (h) => ((Math.floor(h.x / 3) + Math.floor(h.z / 3)) % 2 ? [220, 220, 220] : [180, 186, 190]))
        );
      }
      break;
    }
    case 'picnic': {
      prims.push(P.box([6, 10, 14], [W - 6, 22, 16], WOOD));
      prims.push(P.box([10, 14, 0], [12, 18, 14], scale(WOOD, 0.7)));
      prims.push(P.box([W - 12, 14, 0], [W - 10, 18, 14], scale(WOOD, 0.7)));
      prims.push(P.box([6, 3, 8], [W - 6, 7, 10], WOOD));
      prims.push(P.box([6, 25, 8], [W - 6, 29, 10], WOOD));
      break;
    }
    case 'kiosk': {
      prims.push(P.box([6, 6, 0], [W - 6, D - 6, 44], (h) => {
        if ((h.face === 3 || h.face === 1) && h.z > 18 && h.z < 38) return { c: [120, 160, 190], e: [255, 210, 140] };
        return h.face === 5 ? [200, 200, 196] : [42, 110, 98];
      }));
      prims.push(P.box([1, 1, 44], [W - 1, D - 1, 50], (h) => (h.face === 5 ? [200, 70, 60] : Math.floor((h.x + h.y) / 6) % 2 ? [230, 70, 60] : [246, 242, 232])));
      prims.push(P.box([W / 2 - 12, D / 2 - 12, 50], [W / 2 + 12, D / 2 + 12, 62], (h) => (h.face === 5 ? [246, 242, 232] : { c: [230, 70, 60], e: [120, 40, 30] })));
      light = [W / 2, D, 30];
      break;
    }
    case 'busstop': {
      const along = rot === 1 ? 'y' : 'x';
      const len = along === 'x' ? W : D;
      const box = (a0, a1, b0, b1, z0, z1, m) => prims.push(along === 'x' ? P.box([a0, b0, z0], [a1, b1, z1], m) : P.box([b0, a0, z0], [b1, a1, z1], m));
      box(2, len - 2, 4, 7, 0, 56, (h) => {
        const a = along === 'x' ? h.x : h.y;
        if (a % 32 < 2 || h.z > 52 || h.z < 6) return METAL;
        return { c: mix([140, 180, 200], [230, 240, 245], (a * 0.3 + h.z) % 18 < 3 ? 0.6 : 0.1), e: [40, 60, 70] };
      });
      box(0, len, 0, 24, 56, 60, (h) => (h.face === 5 ? [60, 64, 70] : [220, 180, 60]));
      box(len / 2 - 20, len / 2 + 20, 8, 14, 10, 13, WOOD);
      box(len - 8, len - 4, 22, 26, 0, 70, METAL);
      box(len - 12, len, 21, 27, 62, 74, (h) => (h.face === 5 ? [40, 100, 170] : { c: [40, 100, 170], e: [80, 140, 220] }));
      break;
    }
    case 'vending': {
      prims.push(P.box([6, 8, 0], [26, 24, 46], (h) => {
        if (h.face === 3 && h.z > 14 && h.z < 42 && h.x > 9 && h.x < 22) {
          const col = Math.floor((h.x - 9) / 3);
          const row = Math.floor((h.z - 14) / 6);
          const c = hex(['#e63946', '#2a9d8f', '#e9c46a', '#f4a261'][(col + row) % 4]);
          return { c, e: scale(c, 0.6) };
        }
        return h.face === 5 ? [180, 40, 40] : [200, 50, 50];
      }));
      light = [16, 24, 30];
      break;
    }
    case 'bike_rack': {
      for (let i = 0; i < 4; i++) {
        const x = 8 + i * 14;
        prims.push(P.capsule([x, 10, 0], [x, 10, 12], 1.1, METAL_L));
        prims.push(P.capsule([x, 22, 0], [x, 22, 12], 1.1, METAL_L));
        prims.push(P.capsule([x, 10, 12], [x, 22, 12], 1.1, METAL_L));
      }
      break;
    }
    case 'statue': {
      // pedestal escalonado con figura de bronce
      prims.push(P.box([4, 4, 0], [W - 4, D - 4, 8], (h) => (h.face === 5 ? [214, 206, 190] : Math.floor(h.z) % 4 === 0 ? [170, 162, 148] : STONE)));
      prims.push(P.box([cx - 9, cy - 9, 8], [cx + 9, cy + 9, 30], (h) => (h.face === 5 ? [214, 206, 190] : h.z > 27 ? [176, 168, 152] : STONE)));
      const bronze = (h) => (hash2(Math.floor(h.x), Math.floor(h.z), 3) > 0.7 ? [92, 140, 118] : [118, 98, 64]);
      prims.push(P.capsule([cx, cy, 31], [cx, cy, 52], 4.2, bronze));
      prims.push(P.sphere([cx + 1, cy + 1, 57], 4.4, bronze));
      prims.push(P.capsule([cx, cy, 48], [cx + 8, cy - 6, 62], 1.8, bronze));
      break;
    }
    case 'stall': {
      const cols = ['#e63946', '#2a9d8f', '#e9c46a', '#f4a261'].map(hex);
      const cc = cols[(obj.color || 0) % cols.length];
      prims.push(P.box([4, 8, 0], [W - 4, D - 6, 16], (h) => (h.face === 5 ? [140, 104, 70] : [170, 126, 84])));
      for (let i = 0; i < 5; i++) prims.push(P.sphere([10 + i * 10, 14, 18], 3.2, hex(['#e9573f', '#f6bb42', '#8cc152', '#e9573f', '#967adc'][i % 5])));
      for (const x of [5, W - 5]) prims.push(P.cylinder([x, 24, 0], [x, 24, 40], 1, METAL));
      prims.push(P.box([1, 4, 40], [W - 1, D - 2, 43], (h) => (Math.floor(h.x / 8) % 2 ? cc : [246, 242, 232])));
      break;
    }
    case 'sale_sign': {
      prims.push(P.box([14, 14, 0], [16, 16, 30], [110, 80, 56]));
      prims.push(P.box([5, 13, 22], [27, 16, 40], (h) => {
        if (h.face !== 3) return [200, 60, 50];
        const u = h.x - 5;
        const z = 40 - h.z;
        if (z < 2 || z > 16 || u < 1.5 || u > 20.5) return [180, 40, 40];
        // letras «SE VENDE» simplificadas en dos bandas
        if ((z > 4 && z < 7) || (z > 10 && z < 13)) return Math.floor(u) % 3 ? [250, 246, 236] : [220, 70, 60];
        return [220, 70, 60];
      }));
      break;
    }
    case 'planter': {
      prims.push(P.box([4, 4, 0], [28, 28, 12], STONE));
      prims.push(P.sphere([16, 16, 14], 9, leafMat('#4c7a3a', '#86b35a', 3)));
      break;
    }
    default:
      prims.push(P.box([8, 8, 0], [24, 24, 16], [200, 0, 200]));
  }
  const res = renderPrims(prims, { emissive: true, outline, innerDarken: 0.72, edgeDepth: 5, bands: 5 });
  res.light = light;
  return res;
}

// ───────────── Vehículos ─────────────

const MODEL_DIMS = {
  sedan: { L: 84, W: 36, H: 18, cabL: 44, cabH: 15, cabOff: -4 },
  hatch: { L: 70, W: 34, H: 18, cabL: 42, cabH: 16, cabOff: -8 },
  suv: { L: 88, W: 38, H: 24, cabL: 56, cabH: 17, cabOff: -8 },
  taxi: { L: 84, W: 36, H: 18, cabL: 44, cabH: 15, cabOff: -4 },
  van: { L: 96, W: 38, H: 46, cabL: 0, cabH: 0, cabOff: 0 },
  bus: { L: 150, W: 42, H: 62, cabL: 0, cabH: 0, cabOff: 0 },
};

/**
 * Renderiza un vehículo apuntando a la dirección dir (0..7, 45° cada una).
 * Origen en el centro del vehículo a nivel del suelo.
 */
export function renderVehicle(model, colorIdx, dir, braking = false) {
  const dims = MODEL_DIMS[model] || MODEL_DIMS.sedan;
  const space = new Space({ angle: (dir * Math.PI) / 4 });
  let col = CAR_COLORS[colorIdx % CAR_COLORS.length];
  if (model === 'taxi') col = hex('#f2c230');
  if (model === 'bus') col = hex('#2a7f62');
  const { L, W, H } = dims;
  const z0 = 6;
  const prims = [];
  const glass = [70, 96, 120];
  const body = (h) => {
    const x = h.x;
    const z = h.z;
    if (h.face === 1) {
      // frente: faros
      if (z > z0 + 6 && z < z0 + 11 && Math.abs(Math.abs(h.y) - W / 2 + 6) < 4) return { c: [255, 250, 220], e: [255, 240, 190], lit: false };
      if (z < z0 + 4) return [40, 40, 44];
      if (Math.abs(h.y) < W / 2 - 12 && z > z0 + 4 && z < z0 + 9) return [50, 52, 56];
    }
    if (h.face === 0) {
      if (z > z0 + 7 && z < z0 + 12 && Math.abs(Math.abs(h.y) - W / 2 + 5) < 4) return { c: [200, 30, 30], e: braking ? [255, 40, 30] : [140, 10, 10] };
      if (z < z0 + 4) return [40, 40, 44];
    }
    if (z < z0 + 3) return scale(col, 0.6);
    if (model === 'taxi' && (h.face === 2 || h.face === 3) && z > z0 + 8 && z < z0 + 11 && Math.floor(x / 4) % 2 === 0) return [30, 30, 30];
    if (model === 'bus' || model === 'van') {
      // ventanillas laterales
      if ((h.face === 2 || h.face === 3) && z > H * 0.5 && z < H - 6 && x > -L / 2 + 10 && x < L / 2 - 8) {
        if (model === 'van' && x < 0) return col;
        if (Math.abs(((x + L) % 22) - 11) > 9.5) return scale(col, 0.7);
        return { c: glass, e: model === 'bus' ? [255, 220, 150] : null };
      }
      if (h.face === 1 && z > H * 0.45 && z < H - 4 && Math.abs(h.y) < W / 2 - 3) return glass;
      if (model === 'bus' && (h.face === 2 || h.face === 3) && z > z0 + 10 && z < z0 + 14) return [240, 240, 230];
    }
    if (h.face === 5) return mix(col, [255, 255, 255], 0.12);
    return col;
  };
  prims.push(P.box([-L / 2, -W / 2, z0], [L / 2, W / 2, z0 + H], body, { space }));
  if (dims.cabL > 0) {
    const cz = z0 + H;
    const c0 = dims.cabOff - dims.cabL / 2;
    const c1 = dims.cabOff + dims.cabL / 2;
    const slope = 9;
    const cab = (h) => {
      if (h.n[2] > 0.9) return mix(col, [255, 255, 255], 0.1);
      if (Math.abs(h.y) > W / 2 - 4.5 && Math.abs(h.x - dims.cabOff) < 2) return col; // pilar B
      if (h.z < cz + 2) return col;
      return glass;
    };
    prims.push(
      P.convex(
        [
          { n: [dims.cabH, 0, slope], d: dims.cabH * c1 + slope * cz },
          { n: [-dims.cabH, 0, slope * 0.7], d: -dims.cabH * c0 + slope * 0.7 * cz },
          { n: [0, 0, 1], d: cz + dims.cabH },
          { n: [0, 0, -1], d: -cz },
          { n: [0, 1, 0.25], d: W / 2 - 3 + 0.25 * cz },
          { n: [0, -1, 0.25], d: W / 2 - 3 + 0.25 * cz },
        ],
        [c0 - 1, -W / 2, cz],
        [c1 + 1, W / 2, cz + dims.cabH],
        cab,
        { space }
      )
    );
    if (model === 'taxi') prims.push(P.box([dims.cabOff - 5, -5, cz + dims.cabH], [dims.cabOff + 5, 5, cz + dims.cabH + 5], { c: [250, 240, 200], e: [255, 230, 150] }, { space }));
  }
  const wheelX = L / 2 - (model === 'bus' ? 22 : 15);
  const wheel = (h) => (h.face === 0 ? [30, 30, 32] : Math.hypot(h.x - Math.round(h.x / wheelX) * wheelX, h.z - 7) < 3.2 ? [170, 172, 176] : [36, 36, 40]);
  for (const sx of [-wheelX, wheelX])
    for (const sy of [-1, 1]) {
      prims.push(P.cylinder([sx, sy * (W / 2 - 4), 7], [sx, sy * (W / 2 + 0.5), 7], 7, wheel, { space }));
    }
  return renderPrims(prims, { emissive: true, outline: 'outer', outlineAlpha: 150, outlineColor: [20, 20, 26], edgeDepth: 6, bands: 5 });
}
