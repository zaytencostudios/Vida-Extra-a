/**
 * Personajes chibi en pixel art 2D, dibujados píxel a píxel por capas
 * (cabeza, cara, peinado, ropa superior, ropa inferior, calzado y accesorios).
 * Las proporciones siguen la referencia de diseño: personaje de ~22 px de alto,
 * cabeza/pelo de 17×15 px y cuerpo de 7 px de ancho.
 *
 * Vistas dibujadas: frente, ¾ frente, perfil, ¾ espalda y espalda; las otras
 * tres direcciones se obtienen por espejo.
 */
import { Random } from '@vida/shared';
import { hex, mix, scale } from './color.js';
import { makeCanvas } from './raycaster.js';
import { HEAD_ROWS, BALD_ROWS, buildHair, hairParams, hairsFor, HAIR_CATALOG } from './hairStyles.js';
import { CLOTHING } from './wardrobe.js';

export const FRAME_W = 32;
export const FRAME_H = 32;
export const ORIGIN_X = 16;
export const ORIGIN_Y = 31;

export const SKIN_TONES = ['#fde3d2', '#f6d0b4', '#e9b493', '#d39a72', '#b07650', '#8a5638', '#633b26'];
export const HAIR_COLORS = ['#f1cc8f', '#2a1f1d', '#4a3024', '#7a4a2a', '#b8743c', '#e6c25e', '#f2e0a2', '#d8d4cf', '#c9483b', '#f08fb0', '#7b5cc4', '#3f7fbf', '#4fb39a'];
export const EYE_COLORS = ['#4b692f', '#3a2a22', '#6b4226', '#3f7fbf', '#4f9a55', '#8a5cc4', '#c25a3a', '#5a5a66'];
export const HAIR_STYLES = HAIR_CATALOG.map((h) => h.id);
export const GENDERS = ['mujer', 'hombre'];
export const TOP_STYLES = CLOTHING.filter((c) => c.slot === 'top').map((c) => c.style);
export const PATTERNS = ['solid', 'stripes', 'dots', 'plaid'];
export const BOTTOM_STYLES = CLOTHING.filter((c) => c.slot === 'bottom').map((c) => c.style);
export const SHOE_STYLES = CLOTHING.filter((c) => c.slot === 'shoes').map((c) => c.style);
export const ACCESSORIES = ['glasses', 'hat', 'beanie', 'bow', 'headphones', 'backpack', 'scarf'];
export const CLOTH_COLORS = ['#e8504f', '#f7f1e3', '#a9dbe0', '#4f86c6', '#24395e', '#2fa38f', '#f2c94c', '#f59e5c', '#2f4f4f', '#7d5ba6', '#e58fb0', '#4c7a45', '#c99a6a', '#2b2b33', '#ffc3b0', '#9bd17a'];

export const ANIMS = {
  idle: { frames: 4, fps: 3, loop: true },
  walk: { frames: 8, fps: 11, loop: true },
  run: { frames: 8, fps: 15, loop: true },
  sit: { frames: 1, fps: 1, loop: true },
  wave: { frames: 4, fps: 6, loop: true },
  talk: { frames: 4, fps: 5, loop: true },
  dance: { frames: 8, fps: 8, loop: true },
};

export const PLAYER_ANIMS = ['idle', 'walk', 'run', 'sit', 'wave', 'talk', 'dance'];
export const NPC_ANIMS = ['idle', 'walk', 'sit', 'talk'];

export function defaultAppearance() {
  return {
    firstName: 'Alex',
    lastName: 'Rivera',
    body: { height: 1, build: 1, shape: 0.5 },
    skin: SKIN_TONES[1],
    gender: 'mujer',
    hair: { style: hairsFor('mujer')[0].id, color: '#f1cc8f' },
    eyes: '#4b692f',
    top: { style: 'tshirt', color: '#3f3f74', pattern: 'solid', second: '#f7f1e3', inner: '#f7f1e3' },
    bottom: { style: 'shorts', color: '#a1cff7' },
    shoes: { style: 'sandals', color: '#e9b493' },
    accessories: { glasses: false, hat: false, beanie: false, bow: false, headphones: false, backpack: false, scarf: false, color: '#e8504f' },
  };
}

const FIRST_F = ['Lucía', 'Sofía', 'Valeria', 'Camila', 'Renata', 'Ximena', 'Daniela', 'Paula', 'Elena', 'Marina'];
const FIRST_M = ['Mateo', 'Diego', 'Santiago', 'Emilio', 'Andrés', 'Tomás', 'Iker', 'Bruno', 'Leo', 'Hugo'];
const LAST = ['García', 'López', 'Martínez', 'Hernández', 'Torres', 'Ramírez', 'Flores', 'Navarro', 'Castillo', 'Ortega', 'Vargas', 'Mendoza', 'Rojas', 'Silva'];

export function randomAppearance(seed) {
  const r = new Random(seed * 7919 + 13);
  const fem = r.chance(0.5);
  const gender = fem ? 'mujer' : 'hombre';
  const pick = (slot, filter = () => true) => r.pick(CLOTHING.filter((c) => c.slot === slot && filter(c))).style;
  const top = fem ? pick('top') : pick('top', (c) => !['dress', 'croptop'].includes(c.style));
  const acc = { glasses: r.chance(0.2), hat: false, beanie: false, bow: false, headphones: r.chance(0.08), backpack: r.chance(0.18), scarf: r.chance(0.12), color: r.pick(CLOTHING_COLORS_SAFE) };
  const head = r.next();
  if (head < 0.1) acc.hat = true;
  else if (head < 0.18) acc.beanie = true;
  else if (fem && head < 0.32) acc.bow = true;
  return {
    firstName: fem ? r.pick(FIRST_F) : r.pick(FIRST_M),
    lastName: r.pick(LAST),
    gender,
    body: { height: r.float(0.94, 1.05), build: r.float(0.9, 1.12), shape: fem ? r.float(0.65, 1) : r.float(0, 0.35) },
    skin: r.pick(SKIN_TONES),
    hair: { style: r.pick(hairsFor(gender)).id, color: r.chance(0.15) ? r.pick(HAIR_COLORS.slice(8)) : r.pick(HAIR_COLORS.slice(0, 8)) },
    eyes: r.pick(EYE_COLORS),
    top: { style: top, color: r.pick(CLOTH_COLORS), pattern: r.chance(0.6) ? 'solid' : r.pick(['stripes', 'dots', 'plaid']), second: r.pick(['#f7f1e3', '#2b2b33', '#f2c94c', '#e8504f']), inner: r.pick(['#f7f1e3', '#2b2b33', '#f2c94c']) },
    bottom: {
      style: top === 'dress' ? 'skirt' : fem ? pick('bottom') : pick('bottom', (c) => !['skirt', 'longskirt', 'leggings'].includes(c.style)),
      color: r.pick(['#4f6fa0', '#2b2d42', '#6b705c', '#d6ccc2', '#264653', '#7f5539', '#a9dbe0']),
    },
    shoes: { style: fem ? pick('shoes') : pick('shoes', (c) => c.style !== 'heels'), color: r.pick(['#f7f1e3', '#2b2b33', '#7f5539', '#e8504f', '#4f86c6']) },
    accessories: acc,
  };
}

const CLOTHING_COLORS_SAFE = ['#e8504f', '#4f86c6', '#2fa38f', '#f2c94c', '#7d5ba6', '#e58fb0'];

/** Uniforme de policía (gorra con placa, camisa azul marino). */
export function policeAppearance(seed) {
  const ap = randomAppearance(seed);
  return {
    ...ap,
    top: { style: 'shirt', color: '#2c4a7a', pattern: 'solid', second: '#f2c94c', inner: '#1d2b44' },
    bottom: { style: 'pants', color: '#1d2b44' },
    shoes: { style: 'formal', color: '#2b2b33' },
    accessories: { ...ap.accessories, glasses: false, hat: true, beanie: false, bow: false, headphones: false, backpack: false, scarf: false, badge: true, color: '#1d3557' },
  };
}

/** Preso: uniforme naranja. */
export function prisonerAppearance(seed) {
  const ap = randomAppearance(seed);
  return {
    ...ap,
    top: { style: 'shirt', color: '#f28c28', pattern: 'solid', second: '#f7f1e3', inner: '#f7f1e3' },
    bottom: { style: 'pants', color: '#e67e22' },
    shoes: { style: 'sneakers', color: '#f7f1e3' },
    accessories: { ...ap.accessories, glasses: false, hat: false, beanie: false, bow: false, headphones: false, backpack: false, scarf: false, mask: false },
  };
}

/** Hijo o hija: aspecto propio (se dibuja más pequeño según la edad). */
export function childAppearance(child) {
  let seed = child.seed || 1;
  let ap = randomAppearance(seed);
  for (let i = 0; i < 20 && ap.gender !== child.gender; i++) ap = randomAppearance(++seed * 7 + 3);
  return { ...ap, firstName: child.first || ap.firstName, accessories: { ...ap.accessories, glasses: false, hat: false, beanie: false, headphones: false, backpack: false, scarf: false } };
}

/** Ladrón: sudadera oscura, gorro y antifaz. */
export function thiefAppearance(seed) {
  const ap = randomAppearance(seed);
  const r = new Random(seed * 31 + 5);
  return {
    ...ap,
    top: { style: 'hoodie', color: r.pick(['#2b2b33', '#2f4f4f', '#3a3046', '#24395e']), pattern: r.chance(0.3) ? 'stripes' : 'solid', second: '#5a5a66', inner: '#2b2b33' },
    bottom: { style: r.pick(['jeans', 'cargo', 'pants']), color: r.pick(['#2b2d42', '#3a3a44', '#264653']) },
    shoes: { style: 'sneakers', color: '#2b2b33' },
    accessories: { ...ap.accessories, glasses: false, hat: false, beanie: true, bow: false, headphones: false, mask: true, color: '#2b2b33' },
  };
}

/** Completa apariencias guardadas con versiones anteriores del formato. */
export function normalizeAppearance(ap) {
  const d = defaultAppearance();
  const acc = { ...d.accessories, ...(ap.accessories || {}) };
  if (ap.accessories?.hatColor && !ap.accessories?.color) acc.color = ap.accessories.hatColor;
  const gender = ap.gender || ((ap.body?.shape ?? 0.5) < 0.4 ? 'hombre' : 'mujer');
  return {
    ...d,
    ...ap,
    gender,
    body: { ...d.body, ...ap.body },
    hair: { ...d.hair, ...ap.hair },
    top: { ...d.top, ...ap.top },
    bottom: { ...d.bottom, ...ap.bottom },
    shoes: { ...d.shoes, ...ap.shoes },
    accessories: acc,
  };
}

// ───────────── Paletas ─────────────

/** Rampa de 4 tonos: [contorno, sombra, base, luz] con desplazamiento de tono cálido/frío. */
function ramp(col) {
  const c = hex(col);
  const lighter = c.map((v) => Math.min(255, v * 1.28 + 14));
  return [mix(scale(c, 0.64), [86, 40, 60], 0.24), mix(scale(c, 0.88), [70, 40, 90], 0.12), c, mix(lighter, [255, 236, 200], 0.12)];
}

// ───────────── Geometría de referencia (coordenadas de la referencia 25×25) ─────────────


const OX = 4; // desplazamiento referencia → lienzo
const OY = 6;
const key2 = (x, y) => x + ',' + y;

/** Rasgos de la cara por vista: lista [x, y, tipo] (s piel, e ojo, b rubor, k sombra de barbilla, m boca). */
function faceFor(view) {
  const out = [];
  const put = (x, y, t) => out.push([x, y, t]);
  const run = (x0, x1, y, t) => {
    for (let x = x0; x <= x1; x++) put(x, y, t);
  };
  if (view === 'front' || view === 'front34') {
    const F = view === 'front' ? 12 : 14;
    const L = view === 'front' ? 0 : 1; // el lado lejano se comprime en ¾
    put(F - 3 + L, 12, 's');
    put(F + 2, 12, 's');
    run(F - 4 + L, F - 3 + L, 13, 's');
    run(F + 2, F + 3, 13, 's');
    run(F - 4 + L, F - 3 + L, 14, 's');
    run(F + 2, F + 4, 14, 's');
    for (const y of [15, 16]) {
      put(F - 4 + L, y, 'e');
      put(F + 4, y, 'e');
    }
    run(F - 3 + L, F - 1, 15, 's');
    run(F + 2, F + 3, 15, 's');
    run(F - 3 + L, F + 3, 16, 's');
    run(F - 5 + L, F - 4 + L, 17, 'b');
    run(F - 3 + L, F + 3, 17, 's');
    run(F + 4, F + 5, 17, 'b');
    run(F - 4 + L, F + 3, 18, 'k');
    put(F, 18, 'm');
  } else if (view === 'side') {
    const F = 16;
    put(F + 1, 12, 's');
    run(F, F + 2, 13, 's');
    run(F - 1, F + 3, 14, 's');
    for (const y of [15, 16]) {
      run(F - 1, F, y, 's');
      put(F + 1, y, 'e');
      run(F + 2, F + 3, y, 's');
    }
    put(F + 4, 16, 's'); // nariz
    run(F - 1, F, 17, 's');
    run(F + 1, F + 2, 17, 'b');
    put(F + 3, 17, 's');
    run(F - 1, F + 2, 18, 'k');
    put(F + 2, 18, 'm');
  } else if (view === 'back34') {
    run(19, 20, 16, 's');
    run(19, 20, 17, 's');
    put(19, 18, 'k');
  }
  return out;
}

// ───────────── Vistas y fotogramas ─────────────

/** dirección (0..7) → [vista, espejo] */
const DIR_VIEW = [
  ['front34', false], // 0: abajo-derecha
  ['front', false], // 1: abajo
  ['front34', true], // 2: abajo-izquierda
  ['side', true], // 3: izquierda
  ['back34', true], // 4: arriba-izquierda
  ['back', false], // 5: arriba
  ['back34', false], // 6: arriba-derecha
  ['side', false], // 7: derecha
];

function bodyLayout(view, wide) {
  const w = wide ? 1 : 0;
  switch (view) {
    case 'side':
      return { t0: 10, t1: 14, armN: 12, armF: null, legs: [[11, 13]], gap: null };
    case 'front34':
      return { t0: 9 - w, t1: 14 + w, armN: 15 + w, armF: 8 - w, legs: [[9, 11], [12, 14]], gap: null };
    case 'back34':
      return { t0: 10 - w, t1: 15 + w, armN: 16 + w, armF: 9 - w, legs: [[10, 12], [13, 15]], gap: null };
    default:
      return { t0: 9 - w, t1: 15 + w, armN: 16 + w, armF: 8 - w, legs: [[9, 11], [13, 15]], gap: 12 };
  }
}

/** Estado de animación para un fotograma (todo en píxeles enteros). */
function frameState(anim, f, n) {
  const st = { liftL: 0, liftR: 0, handN: 0, handF: 0, armOut: 0, wave: false, waveX: 0, talk: false, blink: false, sway: 0, armsUp: null, sit: false, stride: 0, mouth: false };
  const k = Math.floor(f * (4 / Math.max(1, n === 8 ? 8 : n))) % 4;
  switch (anim) {
    case 'idle':
      st.blink = f === 2;
      break;
    case 'walk':
    case 'run': {
      const q = f % 4;
      if (q === 1) {
        st.liftL = 1;
        st.handN = -1;
        st.stride = 1;
      } else if (q === 3) {
        st.liftR = 1;
        st.handF = -1;
        st.stride = -1;
      }
      if (anim === 'run') {
        st.armOut = 1;
        st.handN = q === 1 ? -2 : -1;
        st.handF = q === 3 ? -2 : -1;
      }
      break;
    }
    case 'sit':
      st.sit = true;
      break;
    case 'wave':
      st.wave = true;
      st.waveX = f % 2;
      break;
    case 'talk':
      st.mouth = f % 2 === 1;
      st.handN = f % 2 === 0 ? -1 : 0;
      st.armOut = f % 2 === 0 ? 1 : 0;
      break;
    case 'dance': {
      const q = f % 4;
      st.armsUp = q < 2 ? 'N' : 'F';
      st.sway = q === 0 ? 0 : q === 1 ? 1 : q === 2 ? 0 : -1;
      st.liftL = q === 1 ? 1 : 0;
      st.liftR = q === 3 ? 1 : 0;
      break;
    }
    default:
      break;
  }
  void k;
  return st;
}

/**
 * Dibuja un fotograma en una rejilla de píxeles.
 * @returns {Array<Array<[number,number,number]|null>>} filas × columnas en coordenadas de lienzo
 */
function drawSprite(apIn, dir, anim, f, n) {
  const ap = normalizeAppearance(apIn);
  const [view, mirror] = DIR_VIEW[dir];
  const st = frameState(anim, f, n);
  const grid = Array.from({ length: FRAME_H }, () => new Array(FRAME_W).fill(null));
  const tag = Array.from({ length: FRAME_H }, () => new Array(FRAME_W).fill(''));
  const sx = st.sway;
  const set = (rx, ry, col, t = '') => {
    const x = rx + OX + sx;
    const y = ry + OY;
    if (x < 0 || y < 0 || x >= FRAME_W || y >= FRAME_H || !col) return;
    grid[y][x] = col;
    tag[y][x] = t;
  };
  const get = (rx, ry) => tag[ry + OY]?.[rx + OX + sx];

  const skinR = ramp(ap.skin);
  const hairR = ramp(ap.hair.color);
  const topR = ramp(ap.top.color);
  const secR = ramp(ap.top.second || '#f7f1e3');
  const botR = ramp(ap.bottom.color);
  const shoeR = ramp(ap.shoes.color);
  const accR = ramp(ap.accessories.color || '#e8504f');
  const eye = hex(ap.eyes);
  const blush = mix(skinR[2], [255, 120, 150], 0.5);
  const back = view === 'back' || view === 'back34';
  const top = ap.top.style;
  const bot = ap.bottom.style;
  const L = bodyLayout(view, (ap.body?.build ?? 1) > 1.08);
  const tall = (ap.body?.height ?? 1) > 1.02 ? 1 : 0;

  // ── Pelo por detrás del cuerpo
  const hp = hairParams(ap.hair.style);
  const H = buildHair(hp, view, { headwear: ap.accessories.hat || ap.accessories.beanie });
  const extras = H;
  for (const k of extras.behind) {
    const [x, y] = k.split(',').map(Number);
    set(x, y, hairR[2], 'hair');
  }
  // ── Mochila (vista frontal: queda detrás)
  if (ap.accessories.backpack && !back) {
    if (view === 'side') for (let y = 19; y <= 22; y++) for (let x = 7; x <= 9; x++) set(x, y, accR[x === 7 ? 1 : 2], 'acc');
  }

  // ── Piernas y calzado
  const hipY = 22 - tall;
  const legTop = 23 - tall;
  const footY = 25;
  const covered = ['jeans', 'pants', 'leggings', 'overalls', 'cargo'].includes(bot);
  const legsRows = st.sit ? [legTop] : Array.from({ length: footY - legTop }, (_, i) => legTop + i);
  const legCol = (y) => {
    if (top === 'coat' && y <= legTop) return topR[2];
    if (bot === 'longskirt') return botR[y === footY - 1 ? 1 : 2];
    if (covered) return bot === 'jeans' && y === footY - 1 ? botR[3] : bot === 'cargo' && y === legTop + 1 ? botR[1] : botR[2];
    if (bot === 'shorts' && y === legTop) return botR[2];
    return skinR[2];
  };
  const shoeCol = (x, x0) => {
    if (ap.shoes.style === 'sandals') return (x - x0) % 2 === 0 ? shoeR[2] : skinR[2];
    if (ap.shoes.style === 'sneakers') return x === x0 ? [246, 242, 234] : shoeR[2];
    if (ap.shoes.style === 'formal') return x === x0 ? shoeR[3] : shoeR[1];
    if (ap.shoes.style === 'heels') return x === x0 ? skinR[2] : shoeR[2];
    return shoeR[2];
  };
  if (st.sit && view === 'side') {
    for (let x = 12; x <= 16; x++) set(x, hipY + 1, covered ? botR[2] : bot === 'shorts' && x < 14 ? botR[2] : skinR[2], 'leg');
    set(16, hipY + 2, covered ? botR[2] : skinR[2], 'leg');
    set(16, hipY + 3, shoeR[2], 'shoe');
    set(17, hipY + 3, shoeR[2], 'shoe');
  } else {
    L.legs.forEach(([x0, x1], i) => {
      const lift = i === 0 ? st.liftL : st.liftR;
      let off = 0;
      if (view === 'side' && st.stride) {
        // en perfil las piernas se separan al andar
        const legsSide = st.stride > 0 ? [[10, 11], [13, 14]] : [[11, 12], [12, 13]];
        legsSide.forEach(([a, b], j) => {
          for (const y of legsRows) for (let x = a; x <= b; x++) set(x, y - (j === 1 && st.stride > 0 ? 0 : 0), legCol(y), 'leg');
          for (let x = a; x <= b + (j === 1 ? 1 : 0); x++) set(x, footY, shoeCol(x, a), 'shoe');
        });
        return;
      }
      for (const y of legsRows) {
        if (y > footY - 1 - lift) continue;
        for (let x = x0; x <= x1; x++) set(x, y, legCol(y), 'leg');
      }
      const fy = st.sit ? legTop + 1 : footY - lift;
      const fx1 = view === 'side' ? x1 + 1 : x1;
      for (let x = x0 + off; x <= fx1; x++) set(x, fy, shoeCol(x, x0), 'shoe');
      if (ap.shoes.style === 'boots' && !st.sit) for (let x = x0; x <= x1; x++) set(x, fy - 1, shoeR[1], 'shoe');
    });
  }

  // ── Cadera / falda / vestido
  const skirt = bot === 'skirt' || bot === 'longskirt' || top === 'dress';
  const skirtCol = top === 'dress' ? topR : botR;
  for (let x = L.t0; x <= L.t1; x++) set(x, hipY, top === 'coat' ? topR[2] : top === 'dress' ? topR[2] : botR[2], 'hip');
  if (skirt) {
    for (let x = L.t0 - 1; x <= L.t1 + 1; x++) set(x, hipY + 1, skirtCol[x === L.t0 - 1 || x === L.t1 + 1 ? 1 : 2], 'hip');
    for (let x = L.t0; x <= L.t1; x++) set(x, hipY, skirtCol[2], 'hip');
  } else if (top === 'coat') {
    for (let x = L.t0; x <= L.t1; x++) set(x, legTop, topR[1], 'hip');
  }
  if (L.gap !== null && !skirt && top !== 'coat' && !st.sit) set(L.gap, legTop, covered || bot === 'shorts' ? botR[0] : null, 'hip');

  // ── Torso
  const tc = Math.round((L.t0 + L.t1) / 2) + (view === 'front34' ? 1 : view === 'back34' ? -1 : 0);
  const pattern = ap.top.pattern || 'solid';
  const topColAt = (x, y) => {
    let c = topR[2];
    if (pattern === 'stripes' && y % 2 === 0) c = secR[2];
    else if (pattern === 'dots' && (x + y) % 3 === 0) c = secR[3];
    else if (pattern === 'plaid') c = x % 2 === 0 && y % 2 === 0 ? secR[1] : x % 2 === 0 || y % 2 === 0 ? mix(topR[2], secR[2], 0.4) : topR[2];
    return c;
  };
  for (let y = 19 - tall; y <= 21; y++)
    for (let x = L.t0; x <= L.t1; x++) {
      const yy = y + tall; // filas lógicas 19..21
      let c = topColAt(x, yy);
      if (!back) {
        if ((top === 'jacket' || top === 'coat') && Math.abs(x - tc) === 0) c = secR[2];
        if ((top === 'polo' || top === 'shirt') && yy === 19 && Math.abs(x - tc) <= 1) c = mix(topR[2], [255, 255, 255], 0.55);
        if (top === 'hoodie' && yy === 20 && Math.abs(x - tc) === 1) c = [240, 236, 228];
        if (top === 'tank' && yy === 19 && (x === L.t0 || x === L.t1)) c = skinR[2];
        if (bot === 'overalls' && yy >= 20 && Math.abs(x - tc) <= 1) c = yy === 20 && x === tc ? [240, 200, 80] : botR[2];
        if (bot === 'overalls' && yy === 19 && Math.abs(x - tc) === 2) c = botR[1];
      } else if (top === 'hoodie' && yy === 19 && Math.abs(x - tc) <= 1) c = topR[1];
      if (top === 'sweater' && yy === 21) c = topR[1];
      if (top === 'croptop' && yy === 21) c = skinR[2];
      if (top === 'vest' && !back && Math.abs(x - tc) <= 1) c = secR[2];
      set(x, y, c, 'top');
    }

  // ── Mochila por detrás (vistas de espalda: encima del torso)
  if (ap.accessories.backpack && back) {
    const x0 = view === 'back' ? 10 : 11;
    for (let y = 19; y <= 22; y++) for (let x = x0; x <= x0 + 4; x++) set(x, y - tall, y === 19 ? accR[1] : x === x0 + 2 && y === 21 ? accR[3] : accR[2], 'acc');
  }
  if (ap.accessories.backpack && !back && view !== 'side') {
    set(L.t0 + 1, 19 - tall, accR[1], 'acc');
    set(L.t1 - 1, 19 - tall, accR[1], 'acc');
  }

  // ── Brazos y manos
  const longSleeve = ['longsleeve', 'jacket', 'hoodie', 'shirt', 'sweater', 'coat'].includes(top);
  const sleeveCol = top === 'tank' || (top === 'dress' && (ap.body?.shape ?? 0.5) > 0.5) ? skinR[2] : top === 'vest' ? secR[1] : topR[1];
  const arm = (ax, handDy, out, side, up) => {
    if (ax === null) return;
    const x = ax + out * side;
    if (up) {
      // brazo levantado (saludar / bailar): se dibuja por fuera de la cabeza, encima del pelo
      lateArms.push(side);
      set(x, 19 - tall, sleeveCol, 'arm');
      return;
    }
    set(x, 19 - tall, sleeveCol, 'arm');
    set(x, 20 - tall + Math.min(0, handDy + 1), longSleeve ? topR[1] : handDy < 0 ? skinR[2] : sleeveCol === skinR[2] ? skinR[2] : skinR[1], 'arm');
    set(x, 21 + handDy, skinR[2], 'hand');
  };
  const nearSide = 1;
  const lateArms = [];
  const nearUp = st.wave || st.armsUp === 'N';
  const farUp = st.armsUp === 'F';
  arm(L.armF, st.handF, st.armOut, -nearSide, farUp);
  if (view === 'side') {
    // en perfil el brazo cercano cae sobre el torso
    const ax = L.armN + (st.armOut ? 1 : 0) + (st.stride > 0 ? 1 : st.stride < 0 ? -1 : 0);
    if (nearUp) arm(13, 0, 0, 1, true);
    else {
      set(ax, 19 - tall, topR[1], 'arm');
      set(ax, 20 - tall, longSleeve ? topR[1] : skinR[2], 'arm');
      set(ax, 21 + st.handN, skinR[2], 'hand');
    }
  } else arm(L.armN, st.handN, st.armOut, nearSide, nearUp);

  // ── Cabeza: piel (calva) + cara
  const face = faceFor(view);
  for (const [y, [x0, x1]] of Object.entries(BALD_ROWS)) for (let x = x0; x <= x1; x++) set(x, Number(y), skinR[2], 'skin');
  if (view === 'side') set(20, 16, skinR[2], 'skin');
  const style = hp.vol === 'curly' || hp.vol === 'afro' ? 'curly' : 'normal';
  const each = (setK, fn) => {
    for (const k of setK) {
      const [x, y] = k.split(',').map(Number);
      fn(x, y);
    }
  };
  // pelo, zona rapada y frente descubierta
  each(H.mask, (x, y) => set(x, y, hairR[2], 'hair'));
  each(H.stubble, (x, y) => set(x, y, mix(skinR[2], hairR[2], 0.38), 'skin'));
  each(H.reveal, (x, y) => {
    if (BALD_ROWS[y] && x >= BALD_ROWS[y][0] && x <= BALD_ROWS[y][1]) set(x, y, skinR[2], 'skin');
  });
  each(H.front, (x, y) => set(x, y, hairR[2], 'hair'));
  // ventana de la cara
  for (const [x, y, t] of face) {
    let c = skinR[2];
    if (t === 'e') {
      if (st.blink) c = y === 16 ? mix(eye, [40, 20, 30], 0.5) : skinR[2];
      else c = y === 15 ? mix(eye, [20, 10, 20], 0.35) : eye;
    } else if (t === 'b') c = blush;
    else if (t === 'k') c = skinR[1];
    else if (t === 'm') c = st.mouth ? [150, 60, 70] : mix(skinR[2], [255, 255, 255], 0.25);
    if (t === 'm' && ap.gender === 'mujer' && !st.mouth) c = mix(skinR[2], [220, 90, 110], 0.45);
    if (t === 'e' || t === 'b' || t === 'k' || t === 'm' || get(x, y) === 'hair' || get(x, y) === 'skin' || !get(x, y)) set(x, y, c, t === 'e' ? 'eye' : 'skin');
  }
  // pestañas (mujer): píxel exterior junto al ojo
  if (ap.gender === 'mujer' && !back && !st.blink) {
    const eyesX = face.filter((q) => q[2] === 'e' && q[1] === 15).map((q) => q[0]);
    const fc = view === 'front' ? 12 : view === 'front34' ? 14 : 16;
    for (const ex of eyesX) {
      const lx = ex < fc ? ex - 1 : ex + 1;
      if (get(lx, 15) === 'skin') set(lx, 15, mix(eye, [30, 15, 25], 0.6), 'eye');
    }
  }
  // flequillo por encima de la cara
  each(H.overlay, (x, y) => {
    if (get(x, y) !== 'eye') set(x, y, hairR[2], 'hair');
  });
  // en vistas sin pelo en la zona, mantener ojos encima del pelo ya está resuelto arriba

  // ── Accesorios de cabeza
  const acc = ap.accessories;
  if (acc.glasses && !back) {
    const gl = mix(skinR[0], [70, 50, 70], 0.5);
    const eyes = face.filter((p) => p[2] === 'e' && p[1] === 15).map((p) => p[0]);
    for (const ex of eyes) {
      for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0]]) if (get(ex + dx, 15 + dy) === 'skin') set(ex + dx, 15 + dy, gl, 'acc');
    }
    if (eyes.length === 2) for (let x = Math.min(...eyes) + 2; x <= Math.max(...eyes) - 2; x++) if (get(x, 14) === 'skin' || get(x, 14) === 'hair') set(x, 14, gl, 'acc');
  }
  if (acc.mask && !back) {
    // antifaz de ladrón: banda oscura a la altura de los ojos
    const dark = [34, 30, 42];
    for (let y = 14; y <= 16; y++)
      for (let x = 3; x <= 22; x++) {
        const t = get(x, y);
        if (t === 'skin') set(x, y, y === 14 ? [52, 46, 62] : dark, 'acc');
        else if (t === 'eye') set(x, y, [236, 232, 224], 'eye');
      }
  }
  if (acc.hat) {
    for (let y = 3; y <= 7; y++) {
      const [x0, x1] = HEAD_ROWS[Math.max(4, y + 1)] || [6, 18];
      for (let x = x0; x <= x1; x++) set(x, y, y === 3 || x === x0 || x === x1 ? accR[1] : accR[2], 'acc');
    }
    if (view === 'front') for (let x = 7; x <= 17; x++) set(x, 8, accR[1], 'acc');
    else if (view === 'front34') for (let x = 10; x <= 20; x++) set(x, 8, accR[1], 'acc');
    else if (view === 'side') for (let x = 14; x <= 22; x++) set(x, 8, accR[1], 'acc');
    set(12, 4, accR[3], 'acc');
    if (acc.badge && !back) {
      // placa dorada de policía en la gorra
      const bx = view === 'side' ? 17 : view === 'front34' ? 14 : 12;
      set(bx, 5, [242, 201, 76], 'acc');
      set(bx, 6, [196, 150, 50], 'acc');
    }
  } else if (acc.beanie) {
    for (let y = 3; y <= 9; y++) {
      const [x0, x1] = HEAD_ROWS[Math.max(4, y)];
      for (let x = x0 - (y > 6 ? 0 : 0); x <= x1; x++) set(x, y, y === 9 ? accR[1] : x % 2 === 0 ? accR[2] : accR[3], 'acc');
    }
    for (const [x, y] of [[11, 2], [12, 2], [13, 2], [11, 1], [12, 1], [13, 1], [12, 0]]) set(x, y, mix(accR[3], [255, 255, 255], 0.5), 'acc');
  }
  if (acc.bow) {
    const bx = view === 'side' ? 13 : view === 'front34' ? 7 : back ? 15 : 7;
    for (const [dx, dy, t] of [[-2, 0, 2], [-2, 1, 1], [-2, 2, 2], [-1, 1, 2], [0, 1, 3], [1, 1, 2], [2, 0, 2], [2, 1, 1], [2, 2, 2]]) set(bx + dx, 5 + dy, accR[t], 'acc');
  }
  if (acc.headphones) {
    const band = [60, 60, 70];
    for (let x = 7; x <= 17; x++) set(x, x === 7 || x === 17 ? 5 : 3, band, 'acc');
    set(6, 6, band, 'acc');
    set(18, 6, band, 'acc');
    if (view === 'side') {
      for (let y = 11; y <= 14; y++) for (let x = 9; x <= 11; x++) set(x, y, accR[x === 9 ? 1 : 2], 'acc');
      for (let y = 4; y <= 10; y++) set(10, y, band, 'acc');
    } else {
      for (let y = 11; y <= 14; y++) {
        set(3, y, accR[1], 'acc');
        set(4, y, accR[2], 'acc');
        set(20, y, accR[2], 'acc');
        set(21, y, accR[1], 'acc');
      }
      for (let y = 6; y <= 10; y++) {
        set(4, y, band, 'acc');
        set(20, y, band, 'acc');
      }
    }
  }
  for (const [x, y] of H.ties) set(x, y, accR[2], 'acc');
  if (acc.scarf) {
    for (let x = L.t0 - 1; x <= L.t1 + 1; x++) set(x, 18, x % 2 ? accR[2] : accR[3], 'acc');
    if (!back) {
      set(tc + 1, 19 - tall, accR[2], 'acc');
      set(tc + 1, 20 - tall, accR[1], 'acc');
    }
  }

  // ── Brazos levantados
  for (const side of lateArms) {
    const ax = side > 0 ? 20 : 4;
    const sl = longSleeve ? topR[1] : sleeveCol;
    set(ax, 18, sl, 'arm');
    set(ax + side, 17, sl, 'arm');
    set(ax + side, 16, longSleeve ? sl : skinR[2], 'arm');
    set(ax + side + (st.wave && st.waveX ? side : 0), 15, skinR[2], 'hand');
  }

  // ── Sombreado del pelo: color liso con sombra abajo a la derecha y mechones verticales
  const out = grid.map((r) => r.slice());
  const isEmpty = (x, y) => y < 0 || x < 0 || y >= FRAME_H || x >= FRAME_W || !grid[y][x];
  const hcx = 12 + OX + sx;
  const hcy = 11 + OY;
  for (let y = 0; y < FRAME_H; y++)
    for (let x = 0; x < FRAME_W; x++) {
      if (tag[y][x] !== 'hair') continue;
      let edge = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (isEmpty(x + dx, y + dy)) edge = true;
      if (edge) {
        out[y][x] = hairR[0];
        continue;
      }
      const u = (x - hcx) / 8;
      const v = (y - hcy) / 7;
      // mechones: el umbral oscila por columnas para dibujar puntas hacia abajo
      const strand = ((x * 5) % 3) - 1;
      const light = -(u * 0.55 + v * 0.85) + strand * 0.07;
      let c = light > -0.5 ? hairR[2] : hairR[1];
      // las puntas inferiores (pelo que cuelga) un poco más oscuras
      if (isEmpty(x, y + 2) && y > hcy + 3) c = hairR[1];
      if (H.braid.has(key2(x - OX - sx, y - OY))) c = (Math.floor((y - OY) / 1) + (x - OX - sx)) % 2 === 0 ? hairR[2] : hairR[1];
      if (style === 'curly') {
        // rizos: bucles de 2×2 con luz arriba y sombra abajo
        const ox = Math.floor(y / 2) % 2;
        const lx = (x + ox) % 2;
        const ly = y % 2;
        c = ly === 1 && lx === 1 ? hairR[1] : light > -0.5 ? hairR[2] : hairR[1];
      }
      out[y][x] = c;
    }

  // ── Contorno interior selectivo para el resto (ropa, piel, accesorios)
  for (let y = 0; y < FRAME_H; y++)
    for (let x = 0; x < FRAME_W; x++) {
      const t = tag[y][x];
      if (!grid[y][x] || t === 'hair' || t === 'eye') continue;
      if (t === 'skin' && !(isEmpty(x - 1, y) || isEmpty(x + 1, y) || isEmpty(x, y - 1))) continue;
      const edge = isEmpty(x - 1, y) || isEmpty(x + 1, y) || isEmpty(x, y - 1) || (isEmpty(x, y + 1) && t !== 'shoe');
      if (edge) {
        const c = grid[y][x];
        out[y][x] = mix(scale(c, 0.55), [52, 22, 44], 0.3);
      }
    }

  if (mirror) for (const row of out) {
    const copy = row.slice();
    for (let x = 0; x < FRAME_W; x++) row[x] = copy[2 * ORIGIN_X - x] ?? null;
  }
  return out;
}

/** Renderiza un fotograma individual (lienzo FRAME_W×FRAME_H). */
export function renderCharacterFrame(ap, dir, anim, t) {
  const n = ANIMS[anim]?.frames || 1;
  const f = Math.round(t * n) % n;
  const grid = drawSprite(ap, dir, anim, f, n);
  const canvas = makeCanvas(FRAME_W, FRAME_H);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(FRAME_W, FRAME_H);
  for (let y = 0; y < FRAME_H; y++)
    for (let x = 0; x < FRAME_W; x++) {
      const c = grid[y][x];
      if (!c) continue;
      const i = (y * FRAME_W + x) * 4;
      img.data[i] = c[0];
      img.data[i + 1] = c[1];
      img.data[i + 2] = c[2];
      img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/**
 * Genera la hoja de sprites completa: filas = animación×dirección, columnas = fotogramas.
 * @returns {{canvas, layout: Record<string,{row:number,frames:number}>}}
 */
export function renderCharacterSheet(ap, anims = PLAYER_ANIMS, mk = makeCanvas) {
  const maxFrames = Math.max(...anims.map((a) => ANIMS[a].frames));
  const rows = anims.length * 8;
  const canvas = mk(maxFrames * FRAME_W, rows * FRAME_H);
  const ctx = canvas.getContext('2d');
  const layout = {};
  let row = 0;
  for (const anim of anims) {
    const n = ANIMS[anim].frames;
    for (let d = 0; d < 8; d++) {
      layout[`${anim}_${d}`] = { row, frames: n };
      for (let f = 0; f < n; f++) {
        const fr = renderCharacterFrame(ap, d, anim, f / n);
        ctx.drawImage(fr, f * FRAME_W, row * FRAME_H);
      }
      row++;
    }
  }
  return { canvas, layout, frameW: FRAME_W, frameH: FRAME_H };
}

/** Hash estable de una apariencia (para cachear texturas). */
export function appearanceKey(ap) {
  const s = JSON.stringify({ ...ap, firstName: undefined, lastName: undefined });
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
