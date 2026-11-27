/**
 * Arte de construcción (fase 4): paredes, puertas, ventanas, vallas, suelos y
 * muebles, generados con el mismo raycaster isométrico que la ciudad.
 * Todo es pequeño, así que se genera al momento en el hilo principal.
 */
import { hash2, FURNITURE_BY_ID, FLOOR_TYPES } from '@vida/shared';
import { hex, mix, scale } from './color.js';
import { P, Space, renderPrims } from './raycaster.js';
import { paintDiamond } from './groundArt.js';
import { renderTree, renderProp } from './propArt.js';

export const WALL_H = 40;
export const WALL_CUT_H = 5;
const T = 1.6; // medio grosor de pared

// ───────────── Paredes ─────────────

/**
 * Sprite de un borde. o = 'h' (a lo largo de X) | 'v' (a lo largo de Y).
 * El origen del sprite es el punto de la cuadrícula donde empieza el borde.
 */
export function renderEdge(kind, o, color, cut) {
  const base = hex(color || '#f3eee4');
  const prims = [];
  const H = kind === 'fence' ? 13 : cut ? WALL_CUT_H : WALL_H;
  // caja a lo largo del borde (a ∈ [a0,a1], altura z0..z1)
  const seg = (a0, a1, z0, z1, mat, t = T) => prims.push(o === 'h' ? P.box([a0, -t, z0], [a1, t, z1], mat) : P.box([-t, a0, z0], [t, a1, z1], mat));
  const wallMat = (h) => {
    const along = o === 'h' ? h.x : h.y;
    if (h.face === 5) return mix(base, [255, 255, 255], 0.35);
    if (h.z < 3) return scale(base, 0.72); // zócalo
    if (h.z > H - 2) return mix(base, [255, 255, 255], 0.2);
    return hash2(Math.floor(along / 3), Math.floor(h.z / 3), 5) > 0.92 ? scale(base, 0.95) : base;
  };
  if (kind === 'fence') {
    const wood = [236, 232, 222];
    for (let a = 1; a < 32; a += 5) seg(a, a + 2.5, 0, H, (h) => (h.face === 5 ? [250, 248, 240] : wood), 1.2);
    seg(0, 32, 4, 6, wood, 1.4);
    seg(0, 32, 9, 11, wood, 1.4);
  } else if (cut) {
    const stub = kind === 'door' ? [140, 96, 60] : kind === 'window' ? mix(base, [150, 190, 220], 0.5) : base;
    seg(0, 32, 0, H, (h) => (h.face === 5 ? mix(stub, [255, 255, 255], 0.3) : scale(stub, 0.85)));
  } else if (kind === 'door') {
    const frame = scale(base, 0.9);
    seg(0, 6, 0, H, wallMat);
    seg(26, 32, 0, H, wallMat);
    seg(6, 26, 30, H, wallMat);
    const wood = hex('#8a5a3c');
    // hoja de la puerta (algo retranqueada) con pomo y marco
    seg(6, 26, 0, 30, (h) => {
      const along = (o === 'h' ? h.x : h.y) - 6;
      if (h.face === 5) return frame;
      if (Math.abs(along - 16) < 1.3 && Math.abs(h.z - 15) < 1.2) return [222, 186, 80];
      if (along < 1 || along > 19 || h.z > 29) return scale(wood, 0.75);
      return Math.floor(h.z / 7) % 2 ? wood : scale(wood, 0.9);
    }, 0.8);
  } else if (kind === 'window') {
    seg(0, 32, 0, H, (h) => {
      const along = o === 'h' ? h.x : h.y;
      if (h.face !== 5 && along > 6 && along < 26 && h.z > 13 && h.z < 33) {
        if (along < 7.5 || along > 24.5 || h.z < 14.5 || h.z > 31.5 || Math.abs(along - 16) < 0.7) return [245, 243, 236];
        const ref = (along * 0.7 + h.z) % 14 < 2;
        return { c: ref ? [210, 230, 240] : [120, 160, 190], e: [255, 214, 150] };
      }
      return wallMat(h);
    });
  } else {
    seg(0, 32, 0, H, wallMat);
  }
  return renderPrims(prims, { emissive: kind === 'window' && !cut, outline: 'inner', innerDarken: 0.78, bands: 5 });
}

// ───────────── Suelos ─────────────

const floorCache = new Map();
export function floorTile(type) {
  let c = floorCache.get(type);
  if (c) return c;
  const def = FLOOR_TYPES.find((f) => f.id === type) || FLOOR_TYPES[0];
  const b = hex(def.color);
  c = paintDiamond((U, V) => {
    const n = hash2(Math.floor(U), Math.floor(V), 7);
    switch (type) {
      case 'wood':
      case 'parquet':
      case 'deck': {
        const plank = Math.floor(V / (type === 'deck' ? 5.33 : 4));
        if (V % (type === 'deck' ? 5.33 : 4) < 0.8) return scale(b, 0.72);
        const off = (plank * 11) % 32;
        if (type !== 'deck' && (U + off) % 16 < 0.8) return scale(b, 0.8);
        return mix(b, scale(b, 0.86), hash2(plank, Math.floor((U + off) / 16), 3) * 0.6 + n * 0.15);
      }
      case 'tile':
      case 'marble':
      case 'concrete': {
        const g = type === 'tile' ? 8 : 16;
        if (U % g < 0.8 || V % g < 0.8) return scale(b, type === 'concrete' ? 0.85 : 0.82);
        if (type === 'marble') {
          const vein = Math.abs(Math.sin(U * 0.4 + V * 0.25 + hash2(Math.floor(U / 16), Math.floor(V / 16), 2) * 6));
          return vein < 0.08 ? scale(b, 0.78) : mix(b, [255, 255, 255], n * 0.25);
        }
        return mix(b, scale(b, 0.93), n * 0.6);
      }
      case 'checker':
        return (Math.floor(U / 8) + Math.floor(V / 8)) % 2 ? [236, 232, 224] : b;
      case 'carpet_blue':
      case 'carpet_red':
        return mix(b, scale(b, 0.85), n * 0.7);
      case 'terracotta': {
        if (U % 10.67 < 0.8 || V % 10.67 < 0.8) return [214, 200, 176];
        return mix(b, scale(b, 0.88), n * 0.5);
      }
      case 'stone': {
        const cell = hash2(Math.floor(U / 8 + (Math.floor(V / 8) % 2) * 0.5), Math.floor(V / 8), 9);
        if (U % 8 < 0.9 || V % 8 < 0.9) return [120, 128, 96];
        return mix(b, scale(b, 0.86), cell * 0.7);
      }
      case 'lawn':
        return mix(scale(b, 0.85), mix(b, [160, 210, 110], 0.3), n);
      case 'pool': {
        const w = Math.sin(U * 0.55 + V * 0.25) + Math.sin(V * 0.8 - U * 0.2);
        if (U < 1.5 || V < 1.5 || U > 30.5 || V > 30.5) return [236, 232, 224];
        return w > 1.4 ? [150, 210, 235] : mix(b, [60, 150, 200], n * 0.5);
      }
      default:
        return b;
    }
  });
  floorCache.set(type, c);
  return c;
}

// ───────────── Muebles ─────────────

const WOOD = hex('#a8754a');
const WOOD_D = hex('#7a5232');
const WHITE = [240, 238, 232];
const METAL = [150, 156, 164];

function furniturePrims(id, color) {
  const prims = [];
  const box = (a, b, m) => prims.push(P.box(a, b, m));
  const fab = color ? hex(color) : null;
  const top = (c) => (h) => (h.face === 5 ? mix(c, [255, 255, 255], 0.12) : c);
  switch (id) {
    case 'sofa':
    case 'armchair': {
      const hw = id === 'sofa' ? 29 : 13;
      const f = fab || hex('#4f6fa0');
      box([-hw, -11, 0], [hw, 11, 6], scale(f, 0.85));
      box([-hw + 4, -7, 6], [hw - 4, 11, 8.5], top(f));
      box([-hw, -12, 0], [hw, -6, 15], top(f));
      box([-hw, -12, 0], [-hw + 4, 11, 10], top(scale(f, 0.92)));
      box([hw - 4, -12, 0], [hw, 11, 10], top(scale(f, 0.92)));
      if (id === 'sofa') box([-0.6, -6, 6], [0.6, 11, 8.6], scale(f, 0.7));
      break;
    }
    case 'coffee_table':
      box([-11, -8, 7], [11, 8, 9], top(WOOD));
      for (const [x, y] of [[-9, -6], [9, -6], [-9, 6], [9, 6]]) box([x - 1, y - 1, 0], [x + 1, y + 1, 7], WOOD_D);
      prims.push(P.cylinder([3, 0, 9], [3, 0, 12], 2, [230, 230, 236]));
      break;
    case 'tv':
      box([-13, -7, 0], [13, 7, 8], top(WOOD_D));
      box([-12, -2, 8], [12, 1, 23], (h) => (h.face === 3 ? { c: [40, 60, 90], e: [90, 140, 220] } : [30, 30, 34]));
      break;
    case 'bookshelf':
      box([-13, -9, 0], [13, 4, 32], (h) => {
        if (h.face !== 3) return top(WOOD_D)(h);
        const row = Math.floor(h.z / 8);
        if (h.z % 8 < 1.5) return WOOD_D;
        const book = Math.floor((h.x + 13) / 3);
        return hex(['#c0392b', '#2e86c1', '#f1c40f', '#27ae60', '#8e44ad', '#e67e22'][(book + row * 3) % 6]);
      });
      break;
    case 'floor_lamp':
      prims.push(P.cylinder([0, 0, 0], [0, 0, 2], 5, METAL));
      prims.push(P.cylinder([0, 0, 2], [0, 0, 26], 0.9, METAL));
      prims.push(P.cylinder([0, 0, 24], [0, 0, 32], 6, (h) => ({ c: [250, 236, 200], e: [255, 214, 150] })));
      break;
    case 'plant':
    case 'flowerpot':
      prims.push(P.cylinder([0, 0, 0], [0, 0, 8], 6, [190, 104, 70]));
      if (id === 'plant') {
        for (const [x, y, z, r] of [[0, 0, 14, 7], [-4, 2, 18, 5], [4, -2, 19, 5], [1, 3, 22, 4]]) prims.push(P.sphere([x, y, z], r, (h) => (hash2(Math.floor(h.x), Math.floor(h.z), 4) > 0.6 ? [96, 160, 80] : [62, 120, 58])));
      } else {
        prims.push(P.sphere([0, 0, 9], 5.5, [70, 130, 60]));
        for (let i = 0; i < 5; i++) prims.push(P.sphere([Math.cos(i * 1.3) * 4, Math.sin(i * 1.3) * 4, 12], 1.8, hex(['#e8504f', '#f2c94c', '#e58fb0', '#f7f1e3', '#b388eb'][i])));
      }
      break;
    case 'rug': {
      const f = fab || hex('#8c3a46');
      box([-29, -29, 0], [29, 29, 0.6], (h) => {
        const ax = Math.abs(h.x);
        const ay = Math.abs(h.y);
        if (ax > 26 || ay > 26) return [236, 220, 190];
        if (Math.abs(ax - ay) < 2 || ax < 3 && ay < 3) return mix(f, [255, 240, 210], 0.5);
        return f;
      });
      break;
    }
    case 'dining_table':
      box([-29, -11, 11], [29, 11, 13], top(WOOD));
      for (const [x, y] of [[-26, -8], [26, -8], [-26, 8], [26, 8]]) box([x - 1.2, y - 1.2, 0], [x + 1.2, y + 1.2, 11], WOOD_D);
      prims.push(P.cylinder([-6, 0, 13], [-6, 0, 16], 2.4, [236, 240, 244]));
      prims.push(P.sphere([8, 0, 15], 3, [230, 140, 60]));
      break;
    case 'chair':
      box([-7, -6, 7], [7, 8, 8.5], top(WOOD));
      box([-7, -8, 7], [7, -6, 18], top(WOOD));
      for (const [x, y] of [[-6, -7], [6, -7], [-6, 7], [6, 7]]) box([x - 0.8, y - 0.8, 0], [x + 0.8, y + 0.8, 7], WOOD_D);
      break;
    case 'fridge':
      box([-12, -11, 0], [12, 10, 31], (h) => {
        if (h.face === 3 && Math.abs(h.x - 8) < 1 && h.z > 8 && h.z < 26) return METAL;
        if (h.face === 3 && Math.abs(h.z - 20) < 0.6) return [190, 190, 196];
        return h.face === 5 ? WHITE : [226, 226, 230];
      });
      break;
    case 'stove':
      box([-12, -11, 0], [12, 10, 13], (h) => {
        if (h.face === 5) {
          for (const [x, y] of [[-6, -5], [6, -5], [-6, 4], [6, 4]]) if (Math.hypot(h.x - x, h.y - y) < 3.5) return Math.hypot(h.x - x, h.y - y) < 2 ? [60, 60, 64] : [30, 30, 34];
          return [200, 200, 206];
        }
        if (h.face === 3 && h.z > 2 && h.z < 10 && Math.abs(h.x) < 9) return [40, 40, 46];
        return [214, 214, 220];
      });
      break;
    case 'counter':
    case 'kitchen_sink':
      box([-16, -12, 0], [16, 10, 12], (h) => (h.face === 3 && h.z < 11 ? (Math.abs(h.x) < 0.6 ? WOOD_D : WOOD) : WOOD_D));
      box([-16, -12, 12], [16, 11, 13.5], (h) => {
        if (id === 'kitchen_sink' && h.face === 5 && Math.abs(h.x) < 8 && h.y > -8 && h.y < 6) return [150, 160, 170];
        return [236, 232, 222];
      });
      if (id === 'kitchen_sink') prims.push(P.capsule([0, -9, 13], [0, -5, 18], 0.8, METAL));
      break;
    case 'toilet':
      box([-6, -11, 0], [6, -5, 16], top(WHITE));
      prims.push(P.ellipsoid([0, 1, 5], [6, 8, 5], WHITE));
      prims.push(P.cylinder([0, 1, 9], [0, 1, 10], 5.2, [226, 226, 230]));
      break;
    case 'washbasin':
      prims.push(P.cylinder([0, -4, 0], [0, -4, 11], 2.5, WHITE));
      prims.push(P.ellipsoid([0, -2, 12], [9, 7, 3], (h) => (h.n[2] > 0.8 && Math.hypot(h.x, h.y + 2) < 6 ? [180, 200, 210] : WHITE)));
      prims.push(P.capsule([0, -9, 12], [0, -7, 17], 0.8, METAL));
      break;
    case 'shower':
      box([-14, -14, 0], [14, 14, 2], [236, 236, 240]);
      for (const [a, b] of [[[-14, -14, 2], [14, -13, 34]], [[-14, -14, 2], [-13, 14, 34]]]) box(a, b, (h) => ({ c: [190, 215, 230], e: null }));
      prims.push(P.capsule([-10, -10, 30], [-6, -6, 30], 1.2, METAL));
      break;
    case 'bathtub':
      box([-29, -12, 0], [29, 12, 10], (h) => {
        if (h.face === 5 && Math.abs(h.x) < 26 && Math.abs(h.y) < 9) return [130, 190, 220];
        return WHITE;
      });
      break;
    case 'bed_single':
    case 'bed_double': {
      const hw = id === 'bed_double' ? 28 : 13;
      const f = fab || hex('#4f86c6');
      box([-hw, -29, 0], [hw, 29, 5], WOOD_D);
      box([-hw + 1, -27, 5], [hw - 1, 28, 8], top(WHITE));
      box([-hw + 1, -12, 8], [hw - 1, 28, 9.5], (h) => (h.face === 5 ? (Math.floor(h.y / 6) % 2 ? f : mix(f, [255, 255, 255], 0.18)) : scale(f, 0.85)));
      for (const px of id === 'bed_double' ? [-13, 13] : [0]) prims.push(P.ellipsoid([px, -21, 10], [9, 4.5, 2.5], WHITE));
      box([-hw, -30, 0], [hw, -27, 17], top(WOOD));
      break;
    }
    case 'wardrobe':
      box([-14, -11, 0], [14, 10, 34], (h) => {
        if (h.face === 3 && Math.abs(h.x) < 0.7) return WOOD_D;
        if (h.face === 3 && Math.abs(Math.abs(h.x) - 3) < 0.8 && Math.abs(h.z - 18) < 2) return [222, 186, 80];
        return top(WOOD)(h);
      });
      break;
    case 'nightstand':
      box([-8, -8, 0], [8, 8, 9], top(WOOD));
      prims.push(P.cylinder([0, 0, 9], [0, 0, 13], 1, METAL));
      prims.push(P.cylinder([0, 0, 13], [0, 0, 17], 4, () => ({ c: [250, 236, 200], e: [255, 210, 140] })));
      break;
    case 'desk':
      box([-29, -11, 12], [29, 11, 14], top(WOOD));
      box([-29, -11, 0], [-27, 11, 12], WOOD_D);
      box([27, -11, 0], [29, 11, 12], WOOD_D);
      box([-10, -6, 14], [10, -4, 27], (h) => (h.face === 3 ? { c: [50, 70, 110], e: [110, 160, 240] } : [30, 30, 34]));
      box([-8, 0, 14], [8, 5, 14.8], [60, 60, 64]);
      break;
    case 'lounger':
      box([-11, -28, 3], [11, 28, 6], [240, 236, 226]);
      box([-11, -28, 6], [11, 26, 7.5], top(fab || hex('#2fa38f')));
      prims.push(P.convex(
        [
          { n: [0, -0.8, 1], d: 0.8 * 28 + 6 + 1 },
          { n: [0, 0.8, -1], d: -(0.8 * 28 + 6 - 2) },
          { n: [-1, 0, 0], d: 11 },
          { n: [1, 0, 0], d: 11 },
          { n: [0, -1, 0], d: 28 },
          { n: [0, 1, 0], d: -14 },
        ],
        [-11, -28, 6],
        [11, -14, 20],
        top(fab || hex('#2fa38f'))
      ));
      for (const y of [-24, 24]) box([-10, y - 1, 0], [10, y + 1, 3], METAL);
      break;
    case 'grill':
      for (const a of [0, 2.1, 4.2]) prims.push(P.capsule([Math.cos(a) * 5, Math.sin(a) * 5, 0], [0, 0, 12], 0.8, [50, 50, 54]));
      prims.push(P.ellipsoid([0, 0, 14], [8, 8, 6], (h) => (h.z > 17 ? [40, 40, 44] : [70, 70, 76])));
      break;
    // ───── negocios ─────
    case 'shelf':
      box([-14, -10, 0], [14, 8, 36], (h) => {
        if (h.face !== 3) return h.face === 5 ? [200, 204, 210] : [150, 156, 164];
        if (h.z % 9 < 1.4) return [120, 126, 134];
        const row = Math.floor(h.z / 9);
        const item = Math.floor((h.x + 14) / 4);
        return hex(['#e74c3c', '#f1c40f', '#3498db', '#2ecc71', '#e67e22', '#9b59b6', '#ecf0f1'][(item * 3 + row * 5) % 7]);
      });
      break;
    case 'register':
      box([-16, -12, 0], [16, 10, 12], (h) => (h.face === 3 ? [70, 76, 92] : [52, 56, 68]));
      box([-16, -12, 12], [16, 11, 13.5], [236, 232, 222]);
      box([-8, -6, 13.5], [6, 4, 18], [60, 62, 70]);
      box([-6, -8, 18], [4, -6, 26], (h) => (h.face === 3 ? { c: [40, 90, 60], e: [90, 230, 140] } : [40, 40, 46]));
      break;
    case 'treadmill':
      box([-12, -28, 0], [12, 26, 5], [50, 52, 58]);
      box([-10, -24, 5], [10, 24, 6], [30, 30, 34]);
      for (const x of [-11, 11]) prims.push(P.capsule([x, -24, 5], [x, -26, 30], 1, METAL));
      box([-12, -30, 28], [12, -24, 32], (h) => (h.face === 3 ? { c: [40, 60, 90], e: [90, 150, 230] } : [60, 62, 70]));
      break;
    case 'cinema_seat':
      for (const cx of [-15, 15]) {
        const f = fab || hex('#9b2335');
        box([cx - 12, -10, 0], [cx + 12, 10, 7], scale(f, 0.85));
        box([cx - 11, -6, 7], [cx + 11, 10, 9], top(f));
        box([cx - 12, -12, 0], [cx + 12, -6, 20], top(f));
      }
      break;
    case 'hospital_bed':
      box([-13, -29, 0], [13, 29, 3], METAL);
      for (const [x, y] of [[-12, -27], [12, -27], [-12, 27], [12, 27]]) box([x - 1, y - 1, 0], [x + 1, y + 1, 10], METAL);
      box([-12, -28, 10], [12, 28, 13], WHITE);
      box([-12, -12, 13], [12, 28, 14], (h) => (h.face === 5 ? hex('#8fc1e3') : hex('#6fa3c8')));
      prims.push(P.ellipsoid([0, -21, 15], [8, 4, 2.4], WHITE));
      box([-13, -30, 0], [13, -28, 20], METAL);
      break;
    case 'rack':
      for (const x of [-27, 27]) prims.push(P.capsule([x, 0, 0], [x, 0, 30], 1, METAL));
      prims.push(P.capsule([-27, 0, 30], [27, 0, 30], 0.9, METAL));
      for (let i = 0; i < 7; i++) {
        const x = -22 + i * 7.3;
        box([x - 2.8, -6, 12], [x + 2.8, 6, 29], top(hex(['#e74c3c', '#2e86c1', '#f4d03f', '#27ae60', '#2c3e50', '#e58fb0', '#f7f1e3'][i])));
      }
      break;
    case 'school_desk':
      box([-12, -10, 11], [12, 4, 13], top(WOOD));
      for (const x of [-10, 10]) box([x - 1, -9, 0], [x + 1, -7, 11], METAL);
      box([-8, 6, 6], [8, 13, 7.5], top(hex('#2e86c1')));
      box([-8, 12, 6], [8, 14, 16], top(hex('#2e86c1')));
      for (const x of [-7, 7]) box([x - 0.8, 8, 0], [x + 0.8, 10, 6], METAL);
      break;
    case 'cinema_screen':
      box([-62, -6, 0], [62, 2, 4], [40, 40, 46]);
      box([-60, -4, 6], [60, 0, 52], (h) => (h.face === 3 ? { c: [210, 225, 245], e: [170, 200, 255] } : [30, 30, 36]));
      break;
    case 'atm':
      box([-10, -10, 0], [10, 8, 34], (h) => {
        if (h.face === 3 && h.z > 20 && h.z < 29 && Math.abs(h.x) < 7) return { c: [40, 90, 140], e: [90, 170, 255] };
        if (h.face === 3 && h.z > 13 && h.z < 18 && Math.abs(h.x) < 6) return [40, 40, 46];
        return h.face === 5 ? [60, 70, 90] : [44, 62, 80];
      });
      break;
    default:
      box([-10, -10, 0], [10, 10, 10], [200, 0, 200]);
  }
  return prims;
}

/**
 * Renderiza un mueble con rotación (0..3). Origen = esquina (x,y) de su huella.
 * @returns resultado de renderPrims + {light}
 */
export function renderFurniture(id, rot = 0, color = null) {
  const item = FURNITURE_BY_ID[id];
  if (item?.art === 'tree') return renderTree(id === 'garden_pine' ? 'pine' : id === 'garden_bush' ? 'bush' : 'oak', 0.9, 1);
  if (item?.art === 'prop') {
    const type = id === 'garden_hedge' ? 'hedge' : id === 'garden_bench' ? 'bench' : 'umbrella_table';
    return renderProp({ type, rot, w: 1, d: 1, color: 1, x: 0, y: 0 });
  }
  const w = (rot % 2 === 0 ? item.w : item.d) * 32;
  const d = (rot % 2 === 0 ? item.d : item.w) * 32;
  const space = new Space({ origin: [w / 2, d / 2, 0], angle: (-rot * Math.PI) / 2 });
  const prims = furniturePrims(id, color);
  for (const p of prims) p.space = space;
  const res = renderPrims(prims, { emissive: !!item.light, outline: 'inner', innerDarken: 0.74, edgeDepth: 4, bands: 5 });
  if (item.light === 'lamp') res.light = [w / 2, d / 2, 30];
  return res;
}
