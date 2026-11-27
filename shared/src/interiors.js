/**
 * Interiores de los edificios de la ciudad. Cada tipo de edificio tiene una
 * sala con suelo, paredes, puerta al frente, muebles, personal (detrás del
 * mostrador) y un punto de atención («service») donde se compra, se pide
 * trabajo, se trabaja o se asalta la caja.
 *
 * Coordenadas relativas a la esquina de la sala (0,0); la puerta está en la
 * pared delantera (borde «h» en y = d), en la columna doorX.
 * Los muebles usan los ids de FURNITURE (building.js), rot 0 = mirando a +Y.
 */
import { FURNITURE_BY_ID, footprint, rectEdges, edgeKey } from './building.js';

/** Layout: [w, d, suelo, color de pared, muebles [[id,x,y,rot,color?]], atención {reg:[x,y,rot], staff:[x,y], at:[x,y]} | null, personal extra [[x,y]]] */
const L = {
  cafe: [10, 8, 'wood', '#e9dcc4', [
    ['fridge', 1, 0, 0], ['stove', 2, 0, 0], ['counter', 3, 0, 0], ['kitchen_sink', 4, 0, 0],
    ['counter', 1, 2, 0], ['counter', 2, 2, 0], ['counter', 3, 2, 0],
    ['dining_table', 6, 2, 0], ['chair', 6, 1, 0], ['chair', 7, 1, 0], ['chair', 6, 3, 2], ['chair', 7, 3, 2],
    ['dining_table', 6, 5, 0], ['chair', 6, 4, 0], ['chair', 7, 4, 0], ['chair', 6, 6, 2], ['chair', 7, 6, 2],
    ['armchair', 1, 5, 1, '#8c3a46'], ['coffee_table', 2, 5, 0], ['plant', 9, 0, 0], ['plant', 0, 7, 0],
    ['toilet', 9, 7, 3], ['washbasin', 9, 6, 3],
  ], { reg: [4, 2, 0], staff: [4, 1], at: [4, 3] }, [[2, 1]]],
  bakery: [9, 7, 'terracotta', '#f3e3c3', [
    ['stove', 1, 0, 0], ['stove', 2, 0, 0], ['shelf', 6, 0, 0], ['shelf', 7, 0, 0],
    ['counter', 1, 2, 0], ['counter', 2, 2, 0], ['shelf', 6, 3, 0], ['shelf', 7, 3, 0],
    ['dining_table', 6, 5, 0], ['chair', 6, 6, 2], ['chair', 7, 6, 2], ['plant', 8, 0, 0], ['plant', 0, 6, 0],
  ], { reg: [3, 2, 0], staff: [3, 1], at: [3, 3] }, []],
  restaurant: [12, 9, 'checker', '#f2c6c2', [
    ['stove', 1, 0, 0], ['stove', 2, 0, 0], ['fridge', 3, 0, 0], ['kitchen_sink', 4, 0, 0],
    ['counter', 1, 2, 0], ['counter', 2, 2, 0], ['counter', 3, 2, 0],
    ['dining_table', 7, 1, 0], ['chair', 7, 0, 0], ['chair', 8, 0, 0], ['chair', 7, 2, 2], ['chair', 8, 2, 2],
    ['dining_table', 10, 1, 0], ['chair', 10, 0, 0], ['chair', 10, 2, 2], ['chair', 11, 2, 2],
    ['dining_table', 7, 5, 0], ['chair', 7, 4, 0], ['chair', 8, 4, 0], ['chair', 7, 6, 2], ['chair', 8, 6, 2],
    ['dining_table', 10, 5, 0], ['chair', 10, 4, 0], ['chair', 11, 4, 0], ['chair', 10, 6, 2], ['chair', 11, 6, 2],
    ['plant', 0, 4, 0], ['toilet', 0, 8, 1], ['washbasin', 1, 8, 2], ['plant', 11, 8, 0],
  ], { reg: [4, 2, 0], staff: [4, 1], at: [4, 3] }, [[2, 1]]],
  supermarket: [14, 10, 'tile', '#e9eef0', [
    ['fridge', 1, 0, 0], ['fridge', 2, 0, 0], ['fridge', 3, 0, 0], ['fridge', 4, 0, 0], ['shelf', 8, 0, 0], ['shelf', 9, 0, 0], ['shelf', 10, 0, 0], ['shelf', 11, 0, 0],
    ['shelf', 2, 3, 0], ['shelf', 3, 3, 0], ['shelf', 4, 3, 0], ['shelf', 9, 3, 0], ['shelf', 10, 3, 0], ['shelf', 11, 3, 0],
    ['shelf', 2, 5, 2], ['shelf', 3, 5, 2], ['shelf', 4, 5, 2], ['shelf', 9, 5, 2], ['shelf', 10, 5, 2], ['shelf', 11, 5, 2],
    ['counter', 2, 8, 2], ['counter', 11, 8, 2], ['register', 10, 8, 2], ['plant', 0, 9, 0], ['plant', 13, 9, 0],
  ], { reg: [3, 8, 2], staff: [3, 9], at: [3, 7] }, [[10, 9]]],
  market: [12, 9, 'concrete', '#d8c3a5', [
    ['counter', 1, 2, 0], ['counter', 5, 2, 0], ['counter', 6, 2, 0], ['shelf', 9, 1, 0], ['shelf', 10, 1, 0],
    ['dining_table', 2, 6, 0], ['chair', 2, 5, 0], ['chair', 3, 5, 0], ['chair', 2, 7, 2], ['chair', 3, 7, 2],
    ['dining_table', 8, 6, 0], ['chair', 8, 5, 0], ['chair', 9, 5, 0], ['chair', 8, 7, 2], ['chair', 9, 7, 2],
    ['plant', 0, 8, 0], ['plant', 11, 8, 0],
  ], { reg: [2, 2, 0], staff: [2, 1], at: [2, 3] }, [[5, 1]]],
  pharmacy: [9, 7, 'tile', '#e8f4ec', [
    ['shelf', 1, 0, 0], ['shelf', 2, 0, 0], ['shelf', 3, 0, 0], ['shelf', 5, 0, 0], ['shelf', 6, 0, 0], ['shelf', 7, 0, 0],
    ['counter', 2, 2, 0], ['counter', 4, 2, 0], ['shelf', 0, 4, 1], ['shelf', 8, 4, 3], ['chair', 1, 6, 0], ['plant', 8, 6, 0],
  ], { reg: [3, 2, 0], staff: [3, 1], at: [3, 3] }, []],
  clothing: [11, 8, 'marble', '#f2c6c2', [
    ['rack', 1, 1, 0], ['rack', 1, 3, 0], ['rack', 1, 5, 0], ['rack', 8, 1, 0], ['rack', 8, 3, 0], ['rack', 8, 5, 0],
    ['counter', 4, 1, 0], ['counter', 6, 1, 0], ['wardrobe', 10, 7, 3], ['armchair', 3, 6, 0, '#d9b38c'], ['plant', 0, 7, 0],
  ], { reg: [5, 1, 0], staff: [5, 0], at: [5, 2] }, []],
  mall: [16, 11, 'marble', '#e9dcc4', [
    ['rack', 1, 1, 0], ['rack', 1, 3, 0], ['shelf', 4, 0, 0], ['shelf', 5, 0, 0], ['counter', 6, 1, 0], ['counter', 8, 1, 0],
    ['dining_table', 11, 2, 0], ['chair', 11, 1, 0], ['chair', 12, 1, 0], ['chair', 11, 3, 2], ['chair', 12, 3, 2],
    ['dining_table', 11, 6, 0], ['chair', 11, 5, 0], ['chair', 12, 5, 0], ['chair', 11, 7, 2], ['chair', 12, 7, 2],
    ['stove', 14, 0, 0], ['fridge', 15, 0, 0], ['counter', 14, 2, 3],
    ['garden_bench', 4, 6, 0], ['garden_bench', 5, 6, 0], ['plant', 3, 6, 0], ['plant', 6, 6, 0], ['garden_tree', 0, 10, 0], ['garden_tree', 15, 10, 0],
    ['toilet', 0, 7, 1], ['washbasin', 0, 8, 1],
  ], { reg: [7, 1, 0], staff: [7, 0], at: [7, 2] }, [[15, 2]]],
  bank: [12, 9, 'marble', '#e6e1d6', [
    ['desk', 1, 0, 0], ['bookshelf', 4, 0, 0], ['bookshelf', 7, 0, 0], ['desk', 9, 0, 0],
    ['counter', 1, 3, 0], ['counter', 2, 3, 0], ['counter', 3, 3, 0], ['counter', 5, 3, 0], ['counter', 6, 3, 0], ['register', 7, 3, 0], ['counter', 8, 3, 0], ['counter', 9, 3, 0], ['counter', 10, 3, 0],
    ['atm', 0, 6, 1], ['atm', 11, 6, 3], ['sofa', 8, 6, 0, '#2f3e4e'], ['chair', 2, 6, 0], ['chair', 3, 6, 0], ['plant', 0, 8, 0], ['plant', 11, 8, 0],
  ], { reg: [4, 3, 0], staff: [4, 2], at: [4, 4] }, [[7, 2]]],
  police: [12, 9, 'concrete', '#dfe4ea', [
    ['desk', 1, 0, 0], ['desk', 8, 0, 0], ['chair', 1, 1, 2], ['chair', 8, 1, 2], ['bookshelf', 4, 0, 0], ['bookshelf', 11, 0, 0],
    ['counter', 4, 3, 0], ['counter', 6, 3, 0], ['chair', 1, 6, 0], ['chair', 2, 6, 0], ['plant', 0, 8, 0], ['plant', 11, 8, 0],
  ], { reg: [5, 3, 0], staff: [5, 2], at: [5, 4] }, [[3, 1], [10, 1]]],
  hospital: [13, 9, 'tile', '#e9eef0', [
    ['hospital_bed', 1, 1, 0], ['hospital_bed', 3, 1, 0], ['hospital_bed', 9, 1, 0], ['hospital_bed', 11, 1, 0],
    ['counter', 5, 2, 0], ['counter', 7, 2, 0], ['washbasin', 0, 4, 1], ['chair', 1, 6, 0], ['chair', 2, 6, 0], ['chair', 3, 6, 0], ['plant', 12, 8, 0], ['plant', 0, 8, 0],
  ], { reg: [6, 2, 0], staff: [6, 1], at: [6, 3] }, [[2, 3], [10, 3]]],
  school: [12, 9, 'wood', '#e5c98f', [
    ['bookshelf', 1, 0, 0], ['bookshelf', 10, 0, 0], ['desk', 5, 0, 0],
    ['school_desk', 1, 3, 0], ['school_desk', 2, 3, 0], ['school_desk', 3, 3, 0], ['school_desk', 8, 3, 0], ['school_desk', 9, 3, 0], ['school_desk', 10, 3, 0],
    ['school_desk', 1, 5, 0], ['school_desk', 2, 5, 0], ['school_desk', 3, 5, 0], ['school_desk', 8, 5, 0], ['school_desk', 9, 5, 0], ['school_desk', 10, 5, 0],
    ['plant', 0, 8, 0], ['plant', 11, 8, 0],
  ], { reg: null, staff: [5, 1], at: [5, 2] }, []],
  office: [13, 9, 'carpet_blue', '#b8cad8', [
    ['desk', 1, 1, 0], ['desk', 4, 1, 0], ['desk', 8, 1, 0], ['desk', 11, 0, 1],
    ['chair', 1, 2, 2], ['chair', 4, 2, 2], ['chair', 8, 2, 2],
    ['desk', 1, 4, 0], ['desk', 8, 4, 0], ['chair', 1, 5, 2], ['chair', 8, 5, 2],
    ['counter', 9, 7, 0], ['plant', 0, 8, 0], ['plant', 12, 8, 0], ['bookshelf', 6, 0, 0],
  ], { reg: [10, 7, 0], staff: [10, 6], at: [10, 8] }, [[2, 2], [5, 2]]],
  gym: [12, 9, 'concrete', '#c9d6c3', [
    ['treadmill', 1, 1, 0], ['treadmill', 3, 1, 0], ['treadmill', 5, 1, 0], ['treadmill', 7, 1, 0],
    ['shower', 11, 0, 0], ['shower', 11, 2, 0], ['washbasin', 11, 4, 3], ['garden_bench', 2, 6, 0], ['garden_bench', 3, 6, 0], ['plant', 0, 8, 0],
    ['counter', 8, 6, 0],
  ], { reg: [9, 6, 0], staff: [9, 5], at: [9, 7] }, []],
  cinema: [13, 10, 'carpet_red', '#5b3f6e', [
    ['cinema_screen', 4, 0, 0],
    ['cinema_seat', 2, 3, 0], ['cinema_seat', 4, 3, 0], ['cinema_seat', 7, 3, 0], ['cinema_seat', 9, 3, 0],
    ['cinema_seat', 2, 5, 0], ['cinema_seat', 4, 5, 0], ['cinema_seat', 7, 5, 0], ['cinema_seat', 9, 5, 0],
    ['counter', 10, 8, 0], ['plant', 0, 9, 0], ['plant', 12, 9, 0],
  ], { reg: [11, 8, 0], staff: [11, 7], at: [11, 9] }, []],
  hotel: [12, 9, 'carpet_red', '#e5c98f', [
    ['counter', 3, 2, 0], ['counter', 5, 2, 0], ['bookshelf', 1, 0, 0], ['plant', 0, 0, 0], ['plant', 11, 0, 0],
    ['sofa', 8, 4, 0, '#8c3a46'], ['coffee_table', 8, 5, 0], ['armchair', 10, 5, 3, '#8c3a46'], ['sofa', 8, 6, 2, '#8c3a46'],
    ['floor_lamp', 11, 4, 0], ['plant', 0, 8, 0],
  ], { reg: [4, 2, 0], staff: [4, 1], at: [4, 3] }, []],
  // Cárcel (dentro de la estación de policía): tres celdas con barrotes, patio y mostrador del guardia
  jail: [14, 10, 'concrete', '#9aa3ad', [
    ['bed_single', 0, 0, 0, '#e67e22'], ['toilet', 3, 0, 3], ['bed_single', 4, 0, 0, '#e67e22'], ['toilet', 7, 0, 3], ['bed_single', 8, 0, 0, '#e67e22'], ['toilet', 11, 0, 3],
    ['desk', 12, 0, 0], ['chair', 12, 1, 2],
    ['dining_table', 2, 6, 0], ['chair', 2, 5, 0], ['chair', 3, 5, 0], ['chair', 2, 7, 2], ['chair', 3, 7, 2],
    ['dining_table', 8, 6, 0], ['chair', 8, 5, 0], ['chair', 9, 5, 0], ['chair', 8, 7, 2], ['chair', 9, 7, 2],
    ['garden_bench', 0, 9, 0], ['garden_bench', 1, 9, 0], ['counter', 12, 5, 3], ['counter', 12, 7, 3],
  ], { reg: [12, 6, 3], staff: [13, 6], at: [11, 6] }, [[13, 1], [6, 4]], {
    walls: [['v', 4, 0, 3, 'wall'], ['v', 8, 0, 3, 'wall'], ['v', 12, 0, 3, 'wall'], ['h', 0, 3, 12, 'window'], ['h', 1, 3, 1, 'door'], ['h', 5, 3, 1, 'door'], ['h', 9, 3, 1, 'door']],
    cell: [5, 1],
    inmates: [[1, 2], [9, 1], [10, 2], [3, 4], [10, 8]],
  }],
  library: [12, 9, 'parquet', '#d8c3a5', [
    ['bookshelf', 1, 1, 0], ['bookshelf', 2, 1, 0], ['bookshelf', 3, 1, 0], ['bookshelf', 4, 1, 0], ['bookshelf', 7, 1, 0], ['bookshelf', 8, 1, 0], ['bookshelf', 9, 1, 0], ['bookshelf', 10, 1, 0],
    ['dining_table', 2, 5, 0], ['chair', 2, 4, 0], ['chair', 3, 4, 0], ['chair', 2, 6, 2], ['chair', 3, 6, 2],
    ['dining_table', 8, 4, 0], ['chair', 8, 3, 0], ['chair', 9, 3, 0], ['chair', 8, 5, 2], ['chair', 9, 5, 2],
    ['counter', 9, 7, 2], ['plant', 0, 8, 0], ['plant', 11, 0, 0],
  ], { reg: [10, 7, 2], staff: [10, 8], at: [10, 6] }, []],
};

export const INTERIOR_TYPES = Object.keys(L);

/** ¿Este tipo de edificio tiene interior? */
export function hasInterior(type) {
  return !!L[type];
}

/**
 * Construye la propiedad del interior en la posición (ox, oy) del mapa del interior.
 * Devuelve { w, d, doorX, prop, service, staff, spawn, exitY }.
 */
export function buildInterior(type, ox = 0, oy = 0) {
  const def = L[type];
  if (!def) return null;
  const [w, d, floor, wall, items, svc, extraStaff, extra = {}] = def;
  const doorX = Math.floor(w / 2);
  const prop = { owner: 'ciudad', sharedWith: [], walls: {}, floors: {}, objects: [], nextId: 1 };
  for (const k of rectEdges(ox, oy, w, d)) prop.walls[k] = { k: 'wall', c: wall };
  // ventanas en la fachada y la puerta en el centro
  for (let i = 1; i < w - 1; i++) if (Math.abs(i - doorX) > 1 && i % 3 === 0) prop.walls[edgeKey('h', ox + i, oy + d)] = { k: 'window', c: wall };
  prop.walls[edgeKey('h', ox + doorX, oy + d)] = { k: 'door', c: wall };
  for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) prop.floors[`${ox + i},${oy + j}`] = floor;
  // tabiques interiores (celdas, barrotes…)
  for (const [o, x, y, len, k] of extra.walls || []) for (let i = 0; i < len; i++) prop.walls[edgeKey(o, ox + x + (o === 'h' ? i : 0), oy + y + (o === 'v' ? i : 0))] = { k, c: wall };
  for (const [t, x, y, r, c] of items) prop.objects.push({ id: prop.nextId++, t, x: ox + x, y: oy + y, r, c: c || null });
  let service = null;
  if (svc) {
    if (svc.reg) prop.objects.push({ id: prop.nextId++, t: 'register', x: ox + svc.reg[0], y: oy + svc.reg[1], r: svc.reg[2], c: null, service: true });
    service = { x: ox + svc.at[0], y: oy + svc.at[1], staff: { x: ox + svc.staff[0], y: oy + svc.staff[1] } };
  }
  const staff = [];
  if (svc) staff.push({ x: ox + svc.staff[0], y: oy + svc.staff[1], main: true });
  for (const [x, y] of extraStaff) staff.push({ x: ox + x, y: oy + y, main: false });
  return {
    type, w, d, doorX: ox + doorX, ox, oy, prop, service, staff,
    spawn: { x: ox + doorX, y: oy + d - 1 },
    exitY: oy + d,
    cell: extra.cell ? { x: ox + extra.cell[0], y: oy + extra.cell[1] } : null,
    inmates: (extra.inmates || []).map(([x, y]) => ({ x: ox + x, y: oy + y })),
  };
}

/** Baldosas ocupadas por los muebles de un interior. */
export function interiorBlocked(info) {
  const set = new Set();
  for (const o of info.prop.objects) {
    const it = FURNITURE_BY_ID[o.t];
    if (!it) continue;
    const { w, d } = footprint(it, o.r || 0);
    for (let j = o.y; j < o.y + d; j++) for (let i = o.x; i < o.x + w; i++) set.add(i + ',' + j);
  }
  return set;
}

/** Baldosas alcanzables a pie desde la entrada (para comprobar los planos y mover clientes). */
export function reachableTiles(info) {
  const blocked = interiorBlocked(info);
  for (const s of info.staff) blocked.add(s.x + ',' + s.y);
  const inRoom = (x, y) => x >= info.ox && y >= info.oy && x < info.ox + info.w && y < info.oy + info.d;
  const seen = new Set([info.spawn.x + ',' + info.spawn.y]);
  const queue = [[info.spawn.x, info.spawn.y]];
  while (queue.length) {
    const [x, y] = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      const k = nx + ',' + ny;
      if (!inRoom(nx, ny) || blocked.has(k) || seen.has(k)) continue;
      seen.add(k);
      queue.push([nx, ny]);
    }
  }
  return seen;
}
