/**
 * Construcción (fase 4): lógica pura compartida por cliente y servidor.
 *
 * Paredes en los BORDES de las baldosas (como en los simuladores de vida):
 *   "h:x,y" → borde horizontal entre la baldosa (x,y-1) y (x,y), del punto (x,y) al (x+1,y)
 *   "v:x,y" → borde vertical entre la baldosa (x-1,y) y (x,y), del punto (x,y) al (x,y+1)
 * Tipos de borde: wall (pared), door (puerta, se puede cruzar), window (ventana), fence (valla).
 */

export const WALL_PRICE = { wall: 25, door: 180, window: 140, fence: 15 };
export const FLOOR_PRICE = 12;
export const PAINT_PRICE = 5;
export const SELL_REFUND = 0.8;

export const FLOOR_TYPES = [
  { id: 'wood', name: 'Madera clara', color: '#c89a64' },
  { id: 'parquet', name: 'Parqué', color: '#9a6a42' },
  { id: 'tile', name: 'Baldosa blanca', color: '#e8e6e0' },
  { id: 'checker', name: 'Ajedrez', color: '#2b2b33' },
  { id: 'marble', name: 'Mármol', color: '#eae3d8' },
  { id: 'carpet_blue', name: 'Alfombra azul', color: '#4f6fa0' },
  { id: 'carpet_red', name: 'Alfombra vino', color: '#8c3a46' },
  { id: 'concrete', name: 'Concreto', color: '#a6a39c' },
  { id: 'terracotta', name: 'Barro', color: '#c06a45' },
  { id: 'deck', name: 'Terraza de madera', color: '#a87b52' },
  { id: 'stone', name: 'Piedra de jardín', color: '#b9b2a2' },
  { id: 'lawn', name: 'Césped', color: '#6f9e4c' },
  { id: 'pool', name: 'Alberca (agua)', color: '#3b7fa8' },
];

export const WALL_COLORS = ['#f3eee4', '#e9dcc4', '#d8c3a5', '#c9d6c3', '#b8cad8', '#d9a58b', '#f2c6c2', '#c7b8e0', '#e5c98f', '#8fb39a', '#6c7a89', '#3b4252'];

/**
 * Catálogo de muebles y objetos de jardín.
 * w×d = huella con rotación 0 (mirando hacia +Y). seat = se puede sentar.
 */
export const FURNITURE = [
  // Sala
  { id: 'sofa', name: 'Sofá', cat: 'sala', w: 2, d: 1, price: 650, seat: true, colors: ['#4f6fa0', '#8c3a46', '#6b705c', '#d9b38c'] },
  { id: 'armchair', name: 'Sillón', cat: 'sala', w: 1, d: 1, price: 320, seat: true, colors: ['#d9b38c', '#4f6fa0', '#2f4f4f'] },
  { id: 'coffee_table', name: 'Mesa de centro', cat: 'sala', w: 1, d: 1, price: 140 },
  { id: 'tv', name: 'Televisión', cat: 'sala', w: 1, d: 1, price: 780, light: 'tv' },
  { id: 'bookshelf', name: 'Librero', cat: 'sala', w: 1, d: 1, price: 260 },
  { id: 'floor_lamp', name: 'Lámpara de pie', cat: 'sala', w: 1, d: 1, price: 120, light: 'lamp' },
  { id: 'plant', name: 'Planta', cat: 'sala', w: 1, d: 1, price: 60 },
  { id: 'rug', name: 'Tapete', cat: 'sala', w: 2, d: 2, price: 150, flat: true, colors: ['#8c3a46', '#4f6fa0', '#e9c46a'] },
  // Comedor y cocina
  { id: 'dining_table', name: 'Mesa de comedor', cat: 'cocina', w: 2, d: 1, price: 380 },
  { id: 'chair', name: 'Silla', cat: 'cocina', w: 1, d: 1, price: 90, seat: true },
  { id: 'fridge', name: 'Refrigerador', cat: 'cocina', w: 1, d: 1, price: 950 },
  { id: 'stove', name: 'Estufa', cat: 'cocina', w: 1, d: 1, price: 620 },
  { id: 'counter', name: 'Barra de cocina', cat: 'cocina', w: 1, d: 1, price: 210 },
  { id: 'kitchen_sink', name: 'Fregadero', cat: 'cocina', w: 1, d: 1, price: 340 },
  // Baño
  { id: 'toilet', name: 'Inodoro', cat: 'baño', w: 1, d: 1, price: 280, seat: true },
  { id: 'washbasin', name: 'Lavabo', cat: 'baño', w: 1, d: 1, price: 190 },
  { id: 'shower', name: 'Regadera', cat: 'baño', w: 1, d: 1, price: 520 },
  { id: 'bathtub', name: 'Tina', cat: 'baño', w: 2, d: 1, price: 880 },
  // Recámara
  { id: 'bed_single', name: 'Cama individual', cat: 'recámara', w: 1, d: 2, price: 450, colors: ['#4f86c6', '#e58fb0', '#2fa38f'] },
  { id: 'bed_double', name: 'Cama matrimonial', cat: 'recámara', w: 2, d: 2, price: 980, colors: ['#e8504f', '#4f86c6', '#f2c94c'] },
  { id: 'wardrobe', name: 'Ropero', cat: 'recámara', w: 1, d: 1, price: 420 },
  { id: 'nightstand', name: 'Buró', cat: 'recámara', w: 1, d: 1, price: 110, light: 'lamp_small' },
  { id: 'desk', name: 'Escritorio con computadora', cat: 'recámara', w: 2, d: 1, price: 1200, light: 'tv' },
  // Jardín
  { id: 'garden_tree', name: 'Árbol', cat: 'jardín', w: 1, d: 1, price: 220, art: 'tree' },
  { id: 'garden_pine', name: 'Pino', cat: 'jardín', w: 1, d: 1, price: 260, art: 'tree' },
  { id: 'garden_bush', name: 'Arbusto', cat: 'jardín', w: 1, d: 1, price: 80, art: 'tree' },
  { id: 'garden_hedge', name: 'Seto', cat: 'jardín', w: 1, d: 1, price: 60, art: 'prop' },
  { id: 'garden_bench', name: 'Banca', cat: 'jardín', w: 1, d: 1, price: 180, seat: true, art: 'prop' },
  { id: 'garden_umbrella', name: 'Mesa con sombrilla', cat: 'jardín', w: 1, d: 1, price: 260, art: 'prop' },
  { id: 'lounger', name: 'Camastro', cat: 'jardín', w: 1, d: 2, price: 210, seat: true },
  { id: 'grill', name: 'Asador', cat: 'jardín', w: 1, d: 1, price: 340 },
  { id: 'flowerpot', name: 'Maceta con flores', cat: 'jardín', w: 1, d: 1, price: 45 },
  // Negocios (interiores de los edificios de la ciudad; no aparecen en el modo construcción)
  { id: 'shelf', name: 'Estantería de tienda', cat: 'negocio', w: 1, d: 1, price: 300 },
  { id: 'register', name: 'Caja registradora', cat: 'negocio', w: 1, d: 1, price: 500 },
  { id: 'treadmill', name: 'Caminadora', cat: 'negocio', w: 1, d: 2, price: 1500 },
  { id: 'cinema_seat', name: 'Butacas de cine', cat: 'negocio', w: 2, d: 1, price: 400, seat: true },
  { id: 'hospital_bed', name: 'Camilla', cat: 'negocio', w: 1, d: 2, price: 900 },
  { id: 'rack', name: 'Perchero con ropa', cat: 'negocio', w: 2, d: 1, price: 350 },
  { id: 'school_desk', name: 'Pupitre', cat: 'negocio', w: 1, d: 1, price: 150 },
  { id: 'cinema_screen', name: 'Pantalla de cine', cat: 'negocio', w: 4, d: 1, price: 3000, light: 'tv' },
  { id: 'atm', name: 'Cajero automático', cat: 'negocio', w: 1, d: 1, price: 2000, light: 'tv' },
];

export const FURNITURE_BY_ID = Object.fromEntries(FURNITURE.map((f) => [f.id, f]));

/** Huella (ancho, fondo) según la rotación 0..3. */
export function footprint(item, rot) {
  return rot % 2 === 0 ? { w: item.w, d: item.d } : { w: item.d, d: item.w };
}

export const edgeKey = (o, x, y) => `${o}:${x},${y}`;

export function parseEdge(key) {
  const [o, rest] = key.split(':');
  const [x, y] = rest.split(',').map(Number);
  return { o, x, y };
}

/** Borde entre dos baldosas vecinas ortogonales. */
export function edgeBetween(ax, ay, bx, by) {
  if (ax === bx) return edgeKey('h', ax, Math.max(ay, by));
  return edgeKey('v', Math.max(ax, bx), ay);
}

/** ¿El borde pertenece al terreno (incluye el perímetro)? */
export function edgeInLot(lot, o, x, y) {
  if (o === 'h') return x >= lot.x && x < lot.x + lot.w && y >= lot.y && y <= lot.y + lot.d;
  return x >= lot.x && x <= lot.x + lot.w && y >= lot.y && y < lot.y + lot.d;
}

export function tileInLot(lot, x, y) {
  return x >= lot.x && x < lot.x + lot.w && y >= lot.y && y < lot.y + lot.d;
}

/** Bordes de una línea recta entre dos puntos de la cuadrícula (eje dominante). */
export function edgesAlongLine(x0, y0, x1, y1) {
  const out = [];
  if (Math.abs(x1 - x0) >= Math.abs(y1 - y0)) {
    const a = Math.min(x0, x1);
    const b = Math.max(x0, x1);
    for (let x = a; x < b; x++) out.push(edgeKey('h', x, y0));
  } else {
    const a = Math.min(y0, y1);
    const b = Math.max(y0, y1);
    for (let y = a; y < b; y++) out.push(edgeKey('v', x0, y));
  }
  return out;
}

/** Bordes del perímetro de un rectángulo de baldosas. */
export function rectEdges(x, y, w, d) {
  const out = [];
  for (let i = x; i < x + w; i++) out.push(edgeKey('h', i, y), edgeKey('h', i, y + d));
  for (let j = y; j < y + d; j++) out.push(edgeKey('v', x, j), edgeKey('v', x + w, j));
  return out;
}

export const blocksPassage = (kind) => kind === 'wall' || kind === 'window' || kind === 'fence';

/** ¿Un muro impide pasar de la baldosa a a la b (vecinas, incluso en diagonal)? */
export function wallBlocksStep(walls, ax, ay, bx, by) {
  const blocked = (x0, y0, x1, y1) => {
    const e = walls[edgeBetween(x0, y0, x1, y1)];
    return !!e && blocksPassage(e.k);
  };
  if (ax === bx || ay === by) return blocked(ax, ay, bx, by);
  // diagonal: ambos caminos ortogonales deben estar libres
  return blocked(ax, ay, bx, ay) || blocked(bx, ay, bx, by) || blocked(ax, ay, ax, by) || blocked(ax, by, bx, by);
}

function segDist2(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  const qx = ax + dx * t - px;
  const qy = ay + dy * t - py;
  return qx * qx + qy * qy;
}

/** ¿Un círculo (personaje) toca algún muro que bloquee? */
export function circleHitsWalls(walls, cx, cy, r) {
  const x0 = Math.floor(cx) - 1;
  const y0 = Math.floor(cy) - 1;
  for (let y = y0; y <= y0 + 2; y++)
    for (let x = x0; x <= x0 + 2; x++) {
      const h = walls[edgeKey('h', x, y)];
      if (h && blocksPassage(h.k) && segDist2(cx, cy, x, y, x + 1, y) < r * r) return true;
      const v = walls[edgeKey('v', x, y)];
      if (v && blocksPassage(v.k) && segDist2(cx, cy, x, y, x, y + 1) < r * r) return true;
    }
  return false;
}

/** Estado vacío de una propiedad. */
export function emptyProperty(owner) {
  return { owner, sharedWith: [], walls: {}, floors: {}, objects: [], nextId: 1, boughtAt: Date.now() };
}

/**
 * Comprueba si un mueble cabe. `isBlocked(x,y)` informa de obstáculos del mapa
 * (incluidos otros muebles); devuelve null si se puede o el motivo si no.
 */
export function checkFurniture(lot, prop, item, x, y, rot, isBlocked, ignoreId = null) {
  const { w, d } = footprint(item, rot);
  for (let j = y; j < y + d; j++)
    for (let i = x; i < x + w; i++) {
      if (!tileInLot(lot, i, j)) return 'Fuera del terreno';
      if (item.flat) continue;
      const other = prop.objects.find((o) => o.id !== ignoreId && !FURNITURE_BY_ID[o.t]?.flat && occupies(o, i, j));
      if (other) return 'Hay otro objeto aquí';
      if (isBlocked(i, j) && !prop.objects.some((o) => o.id === ignoreId && occupies(o, i, j))) return 'Hay un obstáculo';
    }
  // ningún muro puede atravesar el mueble
  for (let j = y; j < y + d; j++)
    for (let i = x; i < x + w; i++) {
      if (i + 1 < x + w && prop.walls[edgeKey('v', i + 1, j)]) return 'Hay una pared en medio';
      if (j + 1 < y + d && prop.walls[edgeKey('h', i, j + 1)]) return 'Hay una pared en medio';
    }
  return null;
}

export function occupies(o, i, j) {
  const item = FURNITURE_BY_ID[o.t];
  if (!item) return false;
  const { w, d } = footprint(item, o.r || 0);
  return i >= o.x && i < o.x + w && j >= o.y && j < o.y + d;
}

/** Valor total construido (para mostrar y para reembolsos). */
export function propertyValue(prop) {
  let v = 0;
  for (const e of Object.values(prop.walls)) v += WALL_PRICE[e.k] || 0;
  v += Object.keys(prop.floors).length * FLOOR_PRICE;
  for (const o of prop.objects) v += FURNITURE_BY_ID[o.t]?.price || 0;
  return v;
}

// ───────────── Casas prefabricadas ─────────────

/**
 * Plantillas relativas a la esquina del terreno. Cada una indica el tamaño
 * mínimo de terreno que necesita.
 */
export const PREFABS = [
  {
    id: 'studio',
    name: 'Estudio',
    desc: 'Una habitación con cocina, cama y baño abierto.',
    minW: 7,
    minD: 8,
    build(add) {
      add.room(1, 1, 6, 5, 'wood', '#e9dcc4');
      add.door('h', 3, 6);
      add.window('h', 1, 6);
      add.window('h', 5, 6);
      add.window('v', 7, 3);
      add.furniture('bed_single', 1, 1, 0, '#4f86c6');
      add.furniture('nightstand', 2, 1, 0);
      add.furniture('fridge', 6, 1, 0);
      add.furniture('stove', 5, 1, 0);
      add.furniture('sofa', 3, 4, 2, '#d9b38c');
      add.furniture('toilet', 6, 5, 3);
      add.furniture('plant', 1, 5, 0);
      add.floorRect(2, 7, 3, 1, 'stone');
    },
  },
  {
    id: 'family',
    name: 'Casa familiar',
    desc: 'Sala, cocina-comedor, recámara y baño separados.',
    minW: 11,
    minD: 10,
    build(add) {
      add.room(1, 1, 9, 7, 'parquet', '#f3eee4');
      // tabiques interiores: sala-cocina a la izquierda; baño y recámara a la derecha
      add.line('v', 6, 1, 7, 'wall');
      add.line('h', 6, 4, 4, 'wall');
      add.door('v', 6, 5);
      add.door('h', 7, 4);
      add.floorRect(6, 1, 4, 3, 'tile');
      add.floorRect(6, 4, 4, 4, 'carpet_blue');
      // fachada
      add.door('h', 3, 8);
      add.window('h', 1, 8);
      add.window('h', 8, 8);
      add.window('v', 10, 2);
      add.window('v', 10, 6);
      // sala, comedor y cocina
      add.furniture('sofa', 1, 5, 0, '#4f6fa0');
      add.furniture('coffee_table', 2, 6, 0);
      add.furniture('tv', 2, 7, 2);
      add.furniture('floor_lamp', 4, 5, 0);
      add.furniture('bookshelf', 1, 1, 0);
      add.furniture('dining_table', 2, 2, 0);
      add.furniture('chair', 2, 3, 2);
      add.furniture('chair', 3, 3, 2);
      add.furniture('stove', 4, 1, 0);
      add.furniture('fridge', 5, 1, 0);
      // baño
      add.furniture('washbasin', 6, 1, 0);
      add.furniture('toilet', 9, 1, 3);
      add.furniture('shower', 9, 3, 0);
      // recámara
      add.furniture('bed_double', 7, 6, 2, '#e8504f');
      add.furniture('nightstand', 9, 7, 2);
      add.furniture('wardrobe', 6, 7, 1);
      // jardín
      add.floorRect(3, 9, 1, 2, 'stone');
      add.furniture('garden_tree', 0, 9, 0);
      add.furniture('flowerpot', 6, 9, 0);
    },
  },
  {
    id: 'garden',
    name: 'Jardín con alberca',
    desc: 'Terraza, alberca, camastros y árboles.',
    minW: 9,
    minD: 8,
    build(add) {
      add.floorRect(1, 1, 7, 6, 'deck');
      add.floorRect(2, 2, 5, 3, 'pool');
      add.furniture('lounger', 1, 5, 0);
      add.furniture('lounger', 3, 5, 0);
      add.furniture('garden_umbrella', 6, 5, 0);
      add.furniture('grill', 7, 1, 0);
      add.furniture('garden_tree', 0, 0, 0);
      add.furniture('garden_pine', 8, 0, 0);
      add.furniture('garden_bush', 0, 7, 0);
      add.furniture('garden_bush', 8, 7, 0);
      for (let x = 0; x < 9; x++) add.edge('h', x, 0, 'fence');
    },
  },
];

/**
 * Aplica una plantilla a una propiedad vacía. Devuelve { cost } o { error }.
 */
export function applyPrefab(prefab, lot, prop) {
  if (lot.w < prefab.minW || lot.d < prefab.minD) return { error: `Necesita un terreno de al menos ${prefab.minW}×${prefab.minD}` };
  if (Object.keys(prop.walls).length || prop.objects.length) return { error: 'El terreno debe estar vacío para usar una casa prefabricada' };
  const ox = lot.x;
  const oy = lot.y;
  let cost = 0;
  const edge = (o, x, y, k, c = '#f3eee4') => {
    const key = edgeKey(o, ox + x, oy + y);
    prop.walls[key] = { k, c };
  };
  const add = {
    edge,
    line(o, x, y, len, k) {
      for (let i = 0; i < len; i++) edge(o, o === 'h' ? x + i : x, o === 'h' ? y : y + i, k);
    },
    room(x, y, w, d, floor, color) {
      for (const k of rectEdges(ox + x, oy + y, w, d)) prop.walls[k] = { k: 'wall', c: color };
      add.floorRect(x, y, w, d, floor);
    },
    floorRect(x, y, w, d, type) {
      for (let j = y; j < y + d; j++) for (let i = x; i < x + w; i++) prop.floors[`${ox + i},${oy + j}`] = type;
    },
    door(o, x, y) {
      const key = edgeKey(o, ox + x, oy + y);
      prop.walls[key] = { k: 'door', c: prop.walls[key]?.c || '#f3eee4' };
    },
    window(o, x, y) {
      const key = edgeKey(o, ox + x, oy + y);
      prop.walls[key] = { k: 'window', c: prop.walls[key]?.c || '#f3eee4' };
    },
    furniture(t, x, y, r, c) {
      prop.objects.push({ id: prop.nextId++, t, x: ox + x, y: oy + y, r, c });
    },
  };
  prefab.build(add);
  cost = propertyValue(prop);
  return { cost };
}
