/**
 * Texturas procedurales de suelo (baldosas isométricas de 64×32).
 * Cada baldosa se pinta píxel a píxel en coordenadas de textura (U,V) de 0..32
 * para que los patrones (adoquines, líneas viales…) queden alineados a la cuadrícula.
 */
import { GROUND, ROAD_BITS, CURB, TILE_W, TILE_H } from '@vida/shared';
import { hash2, valueNoise } from '@vida/shared';
import { hex, mix, scale } from './color.js';
import { makeCanvas } from './raycaster.js';

const C = {
  grass: hex('#6f9e4c'),
  grassDark: hex('#557f3b'),
  grassLight: hex('#8cb85a'),
  grassBlade: hex('#3f6a30'),
  sidewalk: hex('#cfc8ba'),
  sidewalkDark: hex('#aaa294'),
  grout: hex('#9b9384'),
  curb: hex('#e3ded3'),
  curbEdge: hex('#6c6862'),
  asphalt: hex('#4b4e57'),
  asphaltLight: hex('#5a5d66'),
  asphaltDark: hex('#3d3f47'),
  yellow: hex('#e9c44c'),
  white: hex('#e9e8e1'),
  plaza: hex('#d9ccb3'),
  plazaB: hex('#c7b79b'),
  plazaGrout: hex('#a99a80'),
  gravel: hex('#bda98a'),
  gravelDark: hex('#9a8769'),
  water: hex('#3b7fa8'),
  waterDeep: hex('#2f6a92'),
  waterLight: hex('#7fc0dd'),
  sand: hex('#e2cd98'),
  sandDark: hex('#c9b27c'),
  soil: hex('#6b4a33'),
  soilDark: hex('#553824'),
  court: hex('#4f7fa8'),
  courtLine: hex('#f0eee6'),
  deck: hex('#a87b52'),
  deckDark: hex('#86603e'),
  field: hex('#5e9a45'),
  fieldLight: hex('#6dab50'),
  driveway: hex('#b9b4a8'),
};

const FLOWER_COLORS = [hex('#f7f2e8'), hex('#f2c94c'), hex('#e88aa5'), hex('#b388eb'), hex('#ff8c61')];

/** Recorre los píxeles del rombo con coordenadas de textura (U,V) ∈ [0,32). */
export function paintDiamond(fn) {
  const c = makeCanvas(TILE_W, TILE_H);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(TILE_W, TILE_H);
  const d = img.data;
  for (let y = 0; y < TILE_H; y++) {
    const w = y < 16 ? (y + 1) * 2 : (32 - y) * 2;
    for (let x = 32 - w; x < 32 + w; x++) {
      const px = x + 0.5 - 32;
      const py = y + 0.5;
      // inversa de la proyección dentro de la baldosa
      let U = (px / 32 + py / 16) / 2;
      let V = (py / 16 - px / 32) / 2;
      U = Math.min(0.9999, Math.max(0, U)) * 32;
      V = Math.min(0.9999, Math.max(0, V)) * 32;
      const col = fn(U, V, x, y);
      if (!col) continue;
      const i = (y * TILE_W + x) * 4;
      d[i] = col[0];
      d[i + 1] = col[1];
      d[i + 2] = col[2];
      d[i + 3] = col[3] ?? 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function noiseCol(base, U, V, amt, seed) {
  const r = hash2(Math.floor(U), Math.floor(V), seed);
  return [base[0] + (r - 0.5) * amt, base[1] + (r - 0.5) * amt, base[2] + (r - 0.5) * amt];
}

function grass(variant) {
  return paintDiamond((U, V) => {
    const n = valueNoise(U / 6 + variant * 3.1, V / 6, 11);
    let c = mix(C.grassDark, C.grassLight, n * 0.85);
    const r = hash2(Math.floor(U), Math.floor(V), 91 + variant);
    if (r > 0.86) c = mix(c, C.grassBlade, 0.75);
    else if (r < 0.07) c = mix(c, C.grassLight, 0.8);
    if (variant >= 6) {
      const f = hash2(Math.floor(U / 2), Math.floor(V / 2), 400 + variant);
      if (f > 0.955) return FLOWER_COLORS[Math.floor(f * 1000) % FLOWER_COLORS.length];
    }
    return c;
  });
}

function sidewalk(variant) {
  const curb = variant & 0xf;
  const vv = variant >> 4;
  return paintDiamond((U, V) => {
    // bordillo
    if (curb & CURB.PY && V > 28.5) return V > 31 ? C.curbEdge : C.curb;
    if (curb & CURB.NY && V < 3.5) return V < 1 ? C.curbEdge : C.curb;
    if (curb & CURB.PX && U > 28.5) return U > 31 ? C.curbEdge : C.curb;
    if (curb & CURB.NX && U < 3.5) return U < 1 ? C.curbEdge : C.curb;
    const gu = U % 16 < 1 || V % 16 < 1;
    if (gu) return C.grout;
    const cell = hash2(Math.floor(U / 16) + vv * 7, Math.floor(V / 16), 5);
    let c = mix(C.sidewalk, C.sidewalkDark, cell * 0.35);
    c = noiseCol(c, U, V, 10, 17 + vv);
    // brillo en el borde superior de cada losa
    if (U % 16 < 2 || V % 16 < 2) c = mix(c, [240, 236, 228], 0.25);
    return c;
  });
}

function road(variant) {
  const pos = variant & ROAD_BITS.POS_MASK;
  const axisY = (variant & ROAD_BITS.AXIS_Y) !== 0;
  const cross = (variant & ROAD_BITS.CROSSWALK) !== 0;
  const inter = (variant & ROAD_BITS.INTERSECTION) !== 0;
  return paintDiamond((U, V) => {
    // A lo largo (a) y a través (c) de la banda
    const a = axisY ? V : U;
    const c = axisY ? U : V;
    const n = valueNoise(U / 5, V / 5, 3);
    let col = mix(C.asphaltDark, C.asphaltLight, n);
    const r = hash2(Math.floor(U), Math.floor(V), 29);
    if (r > 0.93) col = mix(col, [140, 140, 150], 0.35);
    else if (r < 0.05) col = mix(col, [30, 30, 36], 0.5);
    if (inter) {
      // tapa de alcantarilla ocasional
      return col;
    }
    if (cross) {
      if (Math.floor(c / 4) % 2 === 0 && a > 3 && a < 29 && c > 1 && c < 31) return mix(C.white, col, hash2(Math.floor(U), Math.floor(V), 8) * 0.25);
      return col;
    }
    if (pos === 1 && c > 28 && c < 30.2) return C.yellow;
    if (pos === 2 && c > 1.8 && c < 4) return C.yellow;
    if (pos === 0 && c > 3 && c < 4.2) return mix(C.white, col, 0.25);
    if (pos === 3 && c > 27.8 && c < 29) return mix(C.white, col, 0.25);
    return col;
  });
}

function plaza(variant) {
  return paintDiamond((U, V) => {
    // aparejo en espiga simplificado: bloques de 8×16 alternos
    const bu = Math.floor(U / 8);
    const bv = Math.floor(V / 8);
    const alt = (bu + bv) % 2 === 0;
    const lu = U % 8;
    const lv = V % 8;
    if (lu < 0.9 || lv < 0.9) return C.plazaGrout;
    const t = hash2(bu + variant * 13, bv, 33);
    let c = alt ? mix(C.plaza, C.plazaB, t * 0.5) : mix(C.plazaB, C.plaza, t * 0.4);
    c = noiseCol(c, U, V, 8, 44);
    return c;
  });
}

function gravel() {
  return paintDiamond((U, V) => {
    const r = hash2(Math.floor(U), Math.floor(V), 61);
    const n = valueNoise(U / 4, V / 4, 9);
    let c = mix(C.gravelDark, C.gravel, 0.5 + n * 0.5);
    if (r > 0.8) c = mix(c, [235, 225, 205], 0.5);
    if (r < 0.12) c = mix(c, C.gravelDark, 0.8);
    return c;
  });
}

function water(variant) {
  return paintDiamond((U, V) => {
    const n = valueNoise(U / 8 + variant, V / 8, 71);
    let c = mix(C.waterDeep, C.water, n);
    const w = Math.sin(U * 0.55 + V * 0.25 + variant * 2) + Math.sin(V * 0.8 - U * 0.2);
    if (w > 1.55) c = mix(c, C.waterLight, 0.85);
    else if (w > 1.2) c = mix(c, C.waterLight, 0.35);
    return c;
  });
}

function sand() {
  return paintDiamond((U, V) => {
    const r = hash2(Math.floor(U), Math.floor(V), 81);
    const n = valueNoise(U / 6, V / 6, 82);
    let c = mix(C.sandDark, C.sand, 0.55 + n * 0.45);
    if (r > 0.9) c = mix(c, [250, 240, 210], 0.6);
    return c;
  });
}

function parking(variant) {
  return paintDiamond((U, V) => {
    const n = valueNoise(U / 5, V / 5, 4);
    let col = mix(C.asphaltDark, C.asphaltLight, 0.25 + n * 0.75);
    col = noiseCol(col, U, V, 12, 4);
    if (variant > 0) {
      // líneas de bahía: separaciones en el borde U=0 cada 2 baldosas
      const v = variant - 1;
      const row = v >> 2;
      const odd = (v & 2) !== 0;
      if (!odd && U < 1.3) return C.white;
      // línea de fondo de la bahía
      if (row === 0 && V < 1.3) return C.white;
      if (row === 1 && V > 30.7) return C.white;
    }
    return col;
  });
}

function flowerbed(variant) {
  const fc = FLOWER_COLORS[variant % FLOWER_COLORS.length];
  const fc2 = FLOWER_COLORS[(variant + 2) % FLOWER_COLORS.length];
  return paintDiamond((U, V) => {
    // borde de piedra
    if (U < 2 || V < 2 || U > 30 || V > 30) return noiseCol([176, 168, 152], U, V, 18, 3);
    const r = hash2(Math.floor(U / 2), Math.floor(V / 2), 90 + variant);
    if (r > 0.78) return r > 0.9 ? fc : fc2;
    if (r > 0.52) return mix(C.grassDark, C.grassBlade, hash2(Math.floor(U), Math.floor(V), 3));
    return noiseCol(mix(C.soil, C.soilDark, hash2(Math.floor(U), Math.floor(V), 5)), U, V, 8, 2);
  });
}

function court() {
  return paintDiamond((U, V) => {
    const c = noiseCol(C.court, U, V, 8, 12);
    return c;
  });
}

function deck() {
  return paintDiamond((U, V) => {
    const plank = Math.floor(V / 5.33);
    if (V % 5.33 < 0.8) return C.deckDark;
    const t = hash2(plank, Math.floor(U / 16 + plank * 0.5), 14);
    let c = mix(C.deck, C.deckDark, t * 0.5);
    if (hash2(Math.floor(U), Math.floor(V), 15) > 0.85) c = mix(c, C.deckDark, 0.4);
    return c;
  });
}

function field(variant) {
  return paintDiamond((U, V) => {
    let c = Math.floor(U / 16) % 2 === 0 ? C.field : C.fieldLight;
    c = noiseCol(c, U, V, 10, 22);
    if (variant & 1 && U < 1.6) return C.courtLine;
    if (variant & 2 && U > 30.4) return C.courtLine;
    if (variant & 4 && V < 1.6) return C.courtLine;
    if (variant & 8 && V > 30.4) return C.courtLine;
    if (variant & 16 && V > 30.8) return C.courtLine;
    return c;
  });
}

function driveway() {
  return paintDiamond((U, V) => {
    let c = noiseCol(C.driveway, U, V, 14, 31);
    if (U % 32 < 0.8 || V % 16 < 0.8) c = scale(c, 0.85);
    return c;
  });
}

const cache = new Map();

export function groundTile(type, variant) {
  const key = type * 1024 + variant;
  let c = cache.get(key);
  if (c) return c;
  switch (type) {
    case GROUND.GRASS:
      c = grass(variant & 7);
      break;
    case GROUND.SIDEWALK:
      c = sidewalk(variant);
      break;
    case GROUND.ROAD:
      c = road(variant);
      break;
    case GROUND.PLAZA:
      c = plaza(variant & 3);
      break;
    case GROUND.GRAVEL:
      c = gravel();
      break;
    case GROUND.WATER:
      c = water(variant & 3);
      break;
    case GROUND.SAND:
      c = sand();
      break;
    case GROUND.PARKING:
      c = parking(variant);
      break;
    case GROUND.FLOWERBED:
      c = flowerbed(variant & 3);
      break;
    case GROUND.COURT:
      c = court();
      break;
    case GROUND.DECK:
      c = deck();
      break;
    case GROUND.FIELD:
      c = field(variant);
      break;
    case GROUND.DRIVEWAY:
      c = driveway();
      break;
    default:
      c = grass(0);
  }
  cache.set(key, c);
  return c;
}

/** Superposición de orilla para el agua en los lados indicados (bits CURB). */
const edgeCache = new Map();
export function waterEdge(mask) {
  let c = edgeCache.get(mask);
  if (c) return c;
  c = paintDiamond((U, V) => {
    const d = Math.min(
      mask & CURB.NX ? U : 99,
      mask & CURB.PX ? 32 - U : 99,
      mask & CURB.NY ? V : 99,
      mask & CURB.PY ? 32 - V : 99
    );
    if (d < 2.2) return [214, 200, 168, 255];
    if (d < 3.4) return [108, 95, 80, 255];
    if (d < 5.5) return [168, 214, 230, 170];
    return null;
  });
  edgeCache.set(mask, c);
  return c;
}

/** Color medio por tipo de suelo para el minimapa. */
export const MINIMAP_COLORS = {
  [GROUND.GRASS]: '#6c9a4a',
  [GROUND.SIDEWALK]: '#c9c2b4',
  [GROUND.ROAD]: '#4b4e57',
  [GROUND.PLAZA]: '#d4c6ab',
  [GROUND.GRAVEL]: '#b7a385',
  [GROUND.WATER]: '#3b7fa8',
  [GROUND.SAND]: '#ddc893',
  [GROUND.PARKING]: '#575a62',
  [GROUND.FLOWERBED]: '#7d6a3c',
  [GROUND.COURT]: '#4f7fa8',
  [GROUND.DECK]: '#a87b52',
  [GROUND.FIELD]: '#62a048',
  [GROUND.DRIVEWAY]: '#b9b4a8',
};
