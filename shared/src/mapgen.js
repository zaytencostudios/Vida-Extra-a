import {
  MAP_SIZE,
  ROAD_STARTS,
  ROAD_WIDTH,
  SIDEWALK_WIDTH,
  BLOCK_ORIGINS,
  BLOCK_SIZE,
  GROUND,
  ROAD_BITS,
  CURB,
} from './constants.js';
import { Random } from './rng.js';

/**
 * Generador determinista de la ciudad inicial "Villa Aurora".
 * Produce únicamente datos (sin gráficos) para que cliente y servidor compartan
 * exactamente el mismo mapa y el servidor pueda validar colisiones.
 */

export const BUILDING_DEFS = Object.freeze({
  house: { label: 'Casa', floors: [1, 2] },
  apartment: { label: 'Departamentos', floors: [4, 5] },
  school: { label: 'Escuela', floors: [2, 2], sign: 'ESCUELA' },
  office: { label: 'Oficinas', floors: [6, 8], sign: 'CORPORATIVO' },
  cafe: { label: 'Cafetería', floors: [1, 1], sign: 'CAFÉ' },
  restaurant: { label: 'Restaurante', floors: [1, 1], sign: 'RESTAURANTE' },
  hospital: { label: 'Hospital', floors: [3, 3], sign: 'HOSPITAL' },
  gym: { label: 'Gimnasio', floors: [2, 2], sign: 'GIMNASIO' },
  supermarket: { label: 'Supermercado', floors: [1, 1], sign: 'SUPERMERCADO' },
  mall: { label: 'Centro comercial', floors: [2, 2], sign: 'PLAZA AURORA' },
  cinema: { label: 'Cine', floors: [2, 2], sign: 'CINE' },
  clothing: { label: 'Tienda de ropa', floors: [1, 1], sign: 'MODA' },
  bakery: { label: 'Panadería', floors: [1, 1], sign: 'PANADERÍA' },
  hotel: { label: 'Hotel', floors: [7, 9], sign: 'HOTEL' },
  bank: { label: 'Banco', floors: [3, 4], sign: 'BANCO' },
  police: { label: 'Policía', floors: [2, 2], sign: 'POLICÍA' },
  library: { label: 'Biblioteca', floors: [2, 2], sign: 'BIBLIOTECA' },
  market: { label: 'Mercado', floors: [1, 1], sign: 'MERCADO' },
  pharmacy: { label: 'Farmacia', floors: [1, 1], sign: 'FARMACIA' },
});

export const DISTRICTS = [];

const SOLID_PROPS = new Set([
  'lamp',
  'bench',
  'bin',
  'hydrant',
  'busstop',
  'hedge',
  'fence',
  'planter',
  'umbrella_table',
  'fountain',
  'slide',
  'swings',
  'hoop',
  'picnic',
  'parked_car',
  'vending',
  'mailbox',
  'goal',
  'bike_rack',
  'kiosk',
  'traffic_light',
  'statue',
  'stall',
  'sale_sign',
]);

export class CityMap {
  constructor(size = MAP_SIZE, seed = 20261124) {
    this.size = size;
    this.seed = seed;
    this.ground = new Uint8Array(size * size);
    this.variant = new Uint8Array(size * size);
    this.blocked = new Uint8Array(size * size);
    /** Objeto que ocupa cada baldosa (id+1, 0 = libre). */
    this.occupant = new Int32Array(size * size);
    /** Índice+1 del terreno (map.lots) al que pertenece cada baldosa, 0 = ninguno. */
    this.lotIndex = new Int16Array(size * size);
    this.objects = [];
    this.districts = [];
    /** Terrenos a la venta (fase 4): { id, x, y, w, d, price, district } */
    this.lots = [];
    this.spawn = { x: 52.5, y: 50.5 };
  }

  idx(x, y) {
    return y * this.size + x;
  }

  inBounds(x, y) {
    return x >= 0 && y >= 0 && x < this.size && y < this.size;
  }

  lotAt(x, y) {
    if (!this.inBounds(x, y)) return null;
    const k = this.lotIndex[this.idx(x, y)];
    return k ? this.lots[k - 1] : null;
  }

  getGround(x, y) {
    if (!this.inBounds(x, y)) return -1;
    return this.ground[this.idx(x, y)];
  }

  setGround(x, y, type, variant = 0) {
    if (!this.inBounds(x, y)) return;
    const i = this.idx(x, y);
    this.ground[i] = type;
    this.variant[i] = variant;
  }

  fill(x, y, w, h, type, variantFn) {
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) this.setGround(i, j, type, variantFn ? variantFn(i, j) : 0);
  }

  isBlocked(x, y) {
    if (!this.inBounds(x, y)) return true;
    return this.blocked[this.idx(x, y)] === 1;
  }

  /** Comprueba si un rectángulo de baldosas está libre de obstáculos. */
  areaFree(x, y, w, d) {
    for (let j = y; j < y + d; j++)
      for (let i = x; i < x + w; i++) {
        if (!this.inBounds(i, j)) return false;
        if (this.occupant[this.idx(i, j)] !== 0) return false;
      }
    return true;
  }

  addObject(obj) {
    obj.id = this.objects.length;
    obj.w = obj.w || 1;
    obj.d = obj.d || 1;
    this.objects.push(obj);
    if (obj.solid !== false) {
      for (let j = obj.y; j < obj.y + obj.d; j++)
        for (let i = obj.x; i < obj.x + obj.w; i++) {
          if (!this.inBounds(i, j)) continue;
          const k = this.idx(i, j);
          this.blocked[k] = 1;
          this.occupant[k] = obj.id + 1;
        }
    } else {
      for (let j = obj.y; j < obj.y + obj.d; j++)
        for (let i = obj.x; i < obj.x + obj.w; i++) {
          if (!this.inBounds(i, j)) continue;
          const k = this.idx(i, j);
          if (this.occupant[k] === 0) this.occupant[k] = obj.id + 1;
        }
    }
    return obj;
  }

  /** Coste de caminar (para peatones con IA). Infinity = intransitable. */
  walkCost(x, y) {
    if (this.isBlocked(x, y)) return Infinity;
    if (this.lotIndex[this.idx(x, y)]) return 60; // los peatones evitan terrenos privados
    const g = this.ground[this.idx(x, y)];
    switch (g) {
      case GROUND.ROAD: {
        const v = this.variant[this.idx(x, y)];
        return v & ROAD_BITS.CROSSWALK ? 1.4 : 40;
      }
      case GROUND.GRASS:
      case GROUND.FIELD:
        return 2.2;
      case GROUND.FLOWERBED:
        return 12;
      case GROUND.PARKING:
        return 2.5;
      default:
        return 1;
    }
  }
}

function inRoadBand(v) {
  for (const p of ROAD_STARTS) if (v >= p && v < p + ROAD_WIDTH) return p;
  return -1;
}

function inSidewalkBand(v) {
  for (const p of ROAD_STARTS) {
    if (v >= p - SIDEWALK_WIDTH && v < p) return p;
    if (v >= p + ROAD_WIDTH && v < p + ROAD_WIDTH + SIDEWALK_WIDTH) return p;
  }
  return -1;
}

function layRoads(map, rng) {
  const n = map.size;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const bx = inRoadBand(x); // banda vertical (corre a lo largo de Y)
      const by = inRoadBand(y); // banda horizontal (corre a lo largo de X)
      if (bx >= 0 || by >= 0) {
        let v = 0;
        if (bx >= 0 && by >= 0) v = ROAD_BITS.INTERSECTION;
        else if (by >= 0) {
          v = (y - by) & ROAD_BITS.POS_MASK;
          if (inSidewalkBand(x) >= 0) v |= ROAD_BITS.CROSSWALK;
        } else {
          v = ((x - bx) & ROAD_BITS.POS_MASK) | ROAD_BITS.AXIS_Y;
          if (inSidewalkBand(y) >= 0) v |= ROAD_BITS.CROSSWALK;
        }
        map.setGround(x, y, GROUND.ROAD, v);
      } else if (inSidewalkBand(x) >= 0 || inSidewalkBand(y) >= 0) {
        map.setGround(x, y, GROUND.SIDEWALK, 0);
      } else {
        map.setGround(x, y, GROUND.GRASS, rng.int(0, 7));
      }
    }
  }
  // Bordillos: bits de los lados donde hay calzada
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (map.getGround(x, y) !== GROUND.SIDEWALK) continue;
      let c = 0;
      if (map.getGround(x - 1, y) === GROUND.ROAD) c |= CURB.NX;
      if (map.getGround(x + 1, y) === GROUND.ROAD) c |= CURB.PX;
      if (map.getGround(x, y - 1) === GROUND.ROAD) c |= CURB.NY;
      if (map.getGround(x, y + 1) === GROUND.ROAD) c |= CURB.PY;
      map.variant[map.idx(x, y)] = c | (rng.int(0, 3) << 4);
    }
}

function nearIntersection(v, margin) {
  for (const p of ROAD_STARTS) {
    if (v >= p - SIDEWALK_WIDTH - margin && v < p + ROAD_WIDTH + SIDEWALK_WIDTH + margin) return true;
  }
  return false;
}

/** Mobiliario urbano a lo largo de las aceras: farolas, árboles, papeleras. */
function streetFurniture(map, rng) {
  const n = map.size;
  for (const p of ROAD_STARTS) {
    // Acera exterior inmediata a la calzada: filas p-1 y p+4 (banda horizontal)
    for (const row of [p - 1, p + ROAD_WIDTH]) {
      if (row < 0 || row >= n) continue;
      for (let x = 2; x < n - 2; x++) {
        if (nearIntersection(x, 1)) continue;
        const k = x % 10;
        if (k === 5 && map.areaFree(x, row, 1, 1)) map.addObject({ cat: 'prop', type: 'lamp', x, y: row, rot: row < p ? 0 : 2 });
        else if (k === 0 && map.areaFree(x, row, 1, 1))
          map.addObject({ cat: 'tree', type: rng.chance(0.5) ? 'oak' : 'round', x, y: row, scale: rng.float(0.85, 1.05) });
        else if (k === 8 && rng.chance(0.35) && map.areaFree(x, row, 1, 1))
          map.addObject({ cat: 'prop', type: rng.chance(0.7) ? 'bin' : 'hydrant', x, y: row });
      }
    }
    for (const col of [p - 1, p + ROAD_WIDTH]) {
      if (col < 0 || col >= n) continue;
      for (let y = 2; y < n - 2; y++) {
        if (nearIntersection(y, 1)) continue;
        const k = y % 10;
        if (k === 5 && map.areaFree(col, y, 1, 1)) map.addObject({ cat: 'prop', type: 'lamp', x: col, y, rot: col < p ? 1 : 3 });
        else if (k === 0 && map.areaFree(col, y, 1, 1))
          map.addObject({ cat: 'tree', type: rng.chance(0.5) ? 'oak' : 'round', x: col, y, scale: rng.float(0.85, 1.05) });
        else if (k === 8 && rng.chance(0.3) && map.areaFree(col, y, 1, 1))
          map.addObject({ cat: 'prop', type: rng.chance(0.6) ? 'bin' : 'mailbox', x: col, y });
      }
    }
  }
  // Semáforos en las esquinas de cada intersección
  for (const p of ROAD_STARTS)
    for (const q of ROAD_STARTS) {
      const corners = [
        [q - 1, p - 1],
        [q + ROAD_WIDTH, p + ROAD_WIDTH],
      ];
      for (const [x, y] of corners) if (map.inBounds(x, y) && map.areaFree(x, y, 1, 1)) map.addObject({ cat: 'prop', type: 'traffic_light', x, y });
    }
}

/**
 * Paradas de autobús (transporte público): una en la acera junto a la calzada
 * sur de una de cada dos manzanas, con la marquesina mirando a la calle.
 */
function busStops(map) {
  map.busStops = [];
  for (let j = 0; j < BLOCK_ORIGINS.length; j++)
    for (let i = 0; i < BLOCK_ORIGINS.length; i++) {
      if ((i + j) % 2) continue;
      const ox = BLOCK_ORIGINS[i];
      const oy = BLOCK_ORIGINS[j];
      const y = oy + BLOCK_SIZE + SIDEWALK_WIDTH - 1; // fila de acera junto a la calzada
      if (y >= map.size) continue;
      for (const dx of [11, 1, 15]) {
        const x = ox + dx;
        let ok = map.areaFree(x, y, 3, 1);
        for (let k = 0; ok && k < 3; k++) if (map.getGround(x + k, y) !== GROUND.SIDEWALK) ok = false;
        if (!ok) continue;
        const district = map.districts.find((d) => d.x === ox && d.y === oy);
        const o = { cat: 'prop', type: 'busstop', x, y, w: 3, d: 1, rot: 0 };
        map.addObject(o);
        map.busStops.push({ id: map.busStops.length, x: x + 1, y: y - 1, name: district ? district.name : `Parada ${map.busStops.length + 1}`, obj: o.id });
        break;
      }
    }
}

function borderVegetation(map, rng) {
  const n = map.size;
  for (let i = 0; i < n; i++) {
    for (const [x, y] of [
      [i, 0],
      [0, i],
      [i, n - 1],
      [n - 1, i],
    ]) {
      if (map.getGround(x, y) === GROUND.GRASS && map.areaFree(x, y, 1, 1)) {
        if ((x + y) % 2 === 0) map.addObject({ cat: 'tree', type: rng.chance(0.6) ? 'pine' : 'oak', x, y, scale: rng.float(0.9, 1.2) });
        else map.addObject({ cat: 'prop', type: 'hedge', x, y, w: 1, d: 1 });
      }
    }
  }
  // Las baldosas de borde sin objeto quedan bloqueadas como límite del mundo.
  for (let i = 0; i < n; i++) {
    for (const [x, y] of [
      [i, 0],
      [0, i],
      [i, n - 1],
      [n - 1, i],
    ])
      map.blocked[map.idx(x, y)] = 1;
  }
}

// ───────────────────────── Bloques ─────────────────────────

const HOUSE_WALLS = ['#e9dcc4', '#c9d6c3', '#d9a58b', '#b8cad8', '#f0ede6', '#c7bfb3', '#e5c98f', '#a9b9a0'];
const HOUSE_ROOFS = ['#5b4a4f', '#a8553f', '#465564', '#6b3d3a', '#3f4a3c', '#7b5c45'];
const TRIMS = ['#ffffff', '#f3ead8', '#3b3631', '#e8e2d5'];

function addBuilding(map, type, x, y, w, d, opts = {}) {
  const def = BUILDING_DEFS[type];
  const rng = opts.rng;
  const floors = opts.floors ?? (rng ? rng.int(def.floors[0], def.floors[1]) : def.floors[0]);
  const obj = map.addObject({
    cat: 'building',
    type,
    x,
    y,
    w,
    d,
    floors,
    name: opts.name || def.label,
    sign: opts.sign ?? def.sign ?? null,
    style: opts.style || {},
    door: opts.door || { x: x + Math.floor(w / 2), y: y + d, side: 'PY' },
    seed: rng ? rng.int(1, 1e9) : 7,
  });
  return obj;
}

function lot(map, rng, lx, ly, front) {
  // Parcela residencial de 11x11 con casa, jardín y vallas
  const houseW = rng.int(6, 7);
  const houseD = rng.int(5, 6);
  const hx = lx + 2 + rng.int(0, 1);
  let hy;
  let door;
  if (front === 'PY') {
    hy = ly + 10 - houseD - 3;
    door = { x: hx + Math.floor(houseW / 2), y: hy + houseD, side: 'PY' };
    map.fill(door.x, door.y, 1, ly + 11 - door.y, GROUND.PLAZA);
    // Entrada de coche
    map.fill(hx + houseW - 1, hy + houseD, 2, ly + 11 - (hy + houseD), GROUND.DRIVEWAY);
  } else {
    hy = ly + 3;
    door = { x: hx + Math.floor(houseW / 2), y: hy - 1, side: 'NY' };
    map.fill(door.x, ly, 1, hy - ly, GROUND.PLAZA);
    map.fill(hx + houseW - 1, ly, 2, hy - ly, GROUND.DRIVEWAY);
  }
  const style = {
    wall: rng.pick(HOUSE_WALLS),
    roof: rng.pick(HOUSE_ROOFS),
    trim: rng.pick(TRIMS),
    door: rng.pick(['#7a4b33', '#2f4858', '#8c2f39', '#3a5a40', '#e8e2d5']),
    roofAxis: houseW >= houseD ? 'x' : 'y',
    chimney: rng.chance(0.6),
    shutters: rng.chance(0.5),
  };
  addBuilding(map, 'house', hx, hy, houseW, houseD, { rng, style, door, name: 'Casa' });

  // Coche aparcado en la entrada
  if (rng.chance(0.55)) {
    const cy = front === 'PY' ? hy + houseD + 1 : ly;
    if (map.areaFree(hx + houseW - 1, cy, 2, 3)) {
      map.addObject({ cat: 'prop', type: 'parked_car', x: hx + houseW - 1, y: cy, w: 2, d: 3, rot: 1, color: rng.int(0, 7) });
    }
  }

  // Jardín: árboles, arbustos y macizos de flores
  const backY = front === 'PY' ? ly + 1 : ly + 9;
  for (let i = 0; i < 3; i++) {
    const tx = lx + rng.int(1, 9);
    const ty = backY + rng.int(-1, 1);
    if (map.areaFree(tx, ty, 1, 1) && map.getGround(tx, ty) === GROUND.GRASS)
      map.addObject({ cat: 'tree', type: rng.pick(['oak', 'round', 'birch', 'bush']), x: tx, y: ty, scale: rng.float(0.8, 1.1) });
  }
  if (rng.chance(0.4)) {
    // Piscina en el patio trasero
    const px = lx + 3;
    const py = front === 'PY' ? ly + 1 : ly + 9 - 1;
    if (map.areaFree(px - 1, py - 0, 6, 2)) {
      map.fill(px - 1, py, 6, 2, GROUND.DECK);
      map.fill(px, py, 4, 2, GROUND.WATER);
      for (let i = px; i < px + 4; i++)
        for (let j = py; j < py + 2; j++) map.blocked[map.idx(i, j)] = 1;
    }
  }
  const fy = front === 'PY' ? ly + 10 : ly;
  for (let i = lx + 1; i < lx + 10; i++) {
    if (map.getGround(i, fy) !== GROUND.GRASS) continue;
    if (rng.chance(0.85) && map.areaFree(i, fy, 1, 1)) map.setGround(i, fy, GROUND.FLOWERBED, rng.int(0, 3));
  }
  // Seto lateral separando parcelas
  const sx = lx + 10;
  for (let j = ly + 1; j < ly + 10; j++) {
    if (map.getGround(sx, j) === GROUND.GRASS && map.areaFree(sx, j, 1, 1)) map.addObject({ cat: 'prop', type: 'hedge', x: sx, y: j });
  }
}

function residentialBlock(map, rng, ox, oy, name) {
  for (let ly = 0; ly < 2; ly++)
    for (let lx = 0; lx < 2; lx++) lot(map, rng, ox + lx * 11, oy + ly * 11, ly === 1 ? 'PY' : 'NY');
  map.districts.push({ name, x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'residencial' });
}

function parkBlock(map, rng, ox, oy) {
  map.fill(ox, oy, BLOCK_SIZE, BLOCK_SIZE, GROUND.GRASS, () => rng.int(0, 7));
  // Senderos en cruz
  map.fill(ox + 10, oy, 2, BLOCK_SIZE, GROUND.GRAVEL);
  map.fill(ox, oy + 10, BLOCK_SIZE, 2, GROUND.GRAVEL);
  // Estanque circular en un cuadrante
  const cx = ox + 16;
  const cy = oy + 5;
  for (let j = -4; j <= 4; j++)
    for (let i = -4; i <= 4; i++) {
      const dd = Math.hypot(i, j * 1.05);
      if (dd < 3.6) {
        map.setGround(cx + i, cy + j, GROUND.WATER);
        map.blocked[map.idx(cx + i, cy + j)] = 1;
      } else if (dd < 4.4 && map.getGround(cx + i, cy + j) === GROUND.GRASS) map.setGround(cx + i, cy + j, GROUND.SAND);
    }
  // Plaza central con fuente
  map.fill(ox + 8, oy + 8, 6, 6, GROUND.PLAZA);
  map.addObject({ cat: 'prop', type: 'fountain', x: ox + 10, y: oy + 10, w: 2, d: 2 });
  // Área de juegos
  map.fill(ox + 2, oy + 14, 6, 6, GROUND.SAND);
  map.addObject({ cat: 'prop', type: 'slide', x: ox + 3, y: oy + 15, w: 1, d: 3 });
  map.addObject({ cat: 'prop', type: 'swings', x: ox + 5, y: oy + 17, w: 2, d: 1 });
  // Bancos y farolas a lo largo de los senderos
  for (const [x, y, r] of [
    [ox + 9, oy + 3, 1],
    [ox + 12, oy + 6, 3],
    [ox + 9, oy + 17, 1],
    [ox + 12, oy + 19, 3],
    [ox + 3, oy + 9, 0],
    [ox + 6, oy + 12, 2],
    [ox + 17, oy + 9, 0],
    [ox + 19, oy + 12, 2],
  ])
    if (map.areaFree(x, y, 1, 1)) map.addObject({ cat: 'prop', type: 'bench', x, y, rot: r });
  for (const [x, y] of [
    [ox + 9, oy + 7],
    [ox + 12, oy + 14],
    [ox + 7, oy + 9],
    [ox + 14, oy + 12],
    [ox + 9, oy + 1],
    [ox + 12, oy + 20],
  ])
    if (map.areaFree(x, y, 1, 1)) map.addObject({ cat: 'prop', type: 'lamp', x, y, rot: 0 });
  map.addObject({ cat: 'prop', type: 'picnic', x: ox + 16, y: oy + 15, w: 2, d: 1 });
  map.addObject({ cat: 'prop', type: 'kiosk', x: ox + 15, y: oy + 18, w: 2, d: 2 });
  // Árboles dispersos (sin bloquear senderos)
  for (let k = 0; k < 70; k++) {
    const x = ox + rng.int(0, BLOCK_SIZE - 1);
    const y = oy + rng.int(0, BLOCK_SIZE - 1);
    if (map.getGround(x, y) !== GROUND.GRASS || !map.areaFree(x, y, 1, 1)) continue;
    if (map.getGround(x + 1, y) === GROUND.GRAVEL || map.getGround(x, y + 1) === GROUND.GRAVEL) continue;
    map.addObject({ cat: 'tree', type: rng.pick(['oak', 'oak', 'pine', 'birch', 'round', 'bush']), x, y, scale: rng.float(0.85, 1.25) });
  }
  for (let k = 0; k < 14; k++) {
    const x = ox + rng.int(0, BLOCK_SIZE - 1);
    const y = oy + rng.int(0, BLOCK_SIZE - 1);
    if (map.getGround(x, y) === GROUND.GRASS && map.areaFree(x, y, 1, 1)) map.setGround(x, y, GROUND.FLOWERBED, rng.int(0, 3));
  }
  map.districts.push({ name: 'Parque Central', x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'parque' });
}

function plazaFill(map, rng, ox, oy) {
  map.fill(ox, oy, BLOCK_SIZE, BLOCK_SIZE, GROUND.PLAZA, () => rng.int(0, 3));
}

function planterTrees(map, rng, spots) {
  for (const [x, y] of spots) {
    if (!map.areaFree(x, y, 1, 1)) continue;
    map.setGround(x, y, GROUND.FLOWERBED, rng.int(0, 3));
    map.addObject({ cat: 'tree', type: rng.pick(['round', 'oak', 'birch']), x, y, scale: rng.float(0.85, 1.05) });
  }
}

function schoolBlock(map, rng, ox, oy) {
  map.fill(ox, oy, BLOCK_SIZE, BLOCK_SIZE, GROUND.GRASS, () => rng.int(0, 7));
  map.fill(ox + 1, oy + 1, 20, 10, GROUND.PLAZA);
  addBuilding(map, 'school', ox + 2, oy + 1, 16, 7, {
    rng,
    style: { wall: '#d8b48a', trim: '#f2ece0', accent: '#2f6f8f' },
    door: { x: ox + 10, y: oy + 8, side: 'PY' },
  });
  map.fill(ox + 3, oy + 12, 16, 9, GROUND.COURT);
  map.addObject({ cat: 'prop', type: 'hoop', x: ox + 3, y: oy + 16, rot: 0 });
  map.addObject({ cat: 'prop', type: 'hoop', x: ox + 18, y: oy + 16, rot: 2 });
  for (let x = ox + 1; x < ox + 21; x += 3) if (map.areaFree(x, oy + 21, 1, 1)) map.addObject({ cat: 'tree', type: 'round', x, y: oy + 21, scale: 0.9 });
  map.addObject({ cat: 'prop', type: 'bike_rack', x: ox + 14, y: oy + 9, w: 2, d: 1 });
  map.addObject({ cat: 'prop', type: 'bench', x: ox + 6, y: oy + 9, rot: 2 });
  map.districts.push({ name: 'Escuela Benito Juárez', x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'servicios' });
}

function downtownBlock(map, rng, ox, oy) {
  plazaFill(map, rng, ox, oy);
  addBuilding(map, 'office', ox + 1, oy + 1, 9, 9, {
    rng,
    style: { wall: '#9fb3c2', glass: '#5d7f99', trim: '#d9e2e8' },
    door: { x: ox + 5, y: oy + 10, side: 'PY' },
    name: 'Torre Aurora',
    sign: 'TORRE AURORA',
  });
  addBuilding(map, 'restaurant', ox + 13, oy + 1, 8, 6, {
    rng,
    style: { wall: '#7d3c32', trim: '#efe3c8', awning: '#2f5d50', accent: '#e9c46a' },
    door: { x: ox + 17, y: oy + 7, side: 'PY' },
    name: 'La Terraza',
  });
  addBuilding(map, 'cafe', ox + 14, oy + 13, 6, 5, {
    rng,
    style: { wall: '#efe0c6', trim: '#5a3e2b', awning: '#c4553b', accent: '#5a3e2b' },
    door: { x: ox + 14, y: oy + 18, side: 'PY' },
    name: 'Café Aurora',
  });
  for (const [x, y] of [
    [ox + 15, oy + 19],
    [ox + 18, oy + 19],
    [ox + 15, oy + 8],
    [ox + 19, oy + 8],
  ])
    map.addObject({ cat: 'prop', type: 'umbrella_table', x, y, color: rng.int(0, 3) });
  planterTrees(map, rng, [
    [ox + 2, oy + 13],
    [ox + 6, oy + 13],
    [ox + 2, oy + 18],
    [ox + 6, oy + 18],
    [ox + 11, oy + 3],
    [ox + 11, oy + 8],
  ]);
  map.addObject({ cat: 'prop', type: 'bench', x: ox + 4, y: oy + 15, rot: 1 });
  map.addObject({ cat: 'prop', type: 'vending', x: ox + 10, y: oy + 12 });
  map.addObject({ cat: 'prop', type: 'lamp', x: ox + 9, y: oy + 16 });
  map.addObject({ cat: 'prop', type: 'lamp', x: ox + 12, y: oy + 11 });
  map.districts.push({ name: 'Centro', x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'centro' });
}

function hospitalBlock(map, rng, ox, oy) {
  plazaFill(map, rng, ox, oy);
  addBuilding(map, 'hospital', ox + 2, oy + 1, 17, 10, {
    rng,
    style: { wall: '#eef1f2', trim: '#c9d3d8', accent: '#c0392b', glass: '#6f97ad' },
    door: { x: ox + 10, y: oy + 11, side: 'PY' },
    name: 'Hospital General',
  });
  parkingLot(map, rng, ox + 1, oy + 13, 20, 8, 0.6);
  planterTrees(map, rng, [
    [ox + 0, oy + 12],
    [ox + 21, oy + 12],
    [ox + 0, oy + 2],
    [ox + 21, oy + 2],
  ]);
  map.districts.push({ name: 'Hospital General', x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'servicios' });
}

function parkingLot(map, rng, x, y, w, h, fill = 0.5) {
  map.fill(x, y, w, h, GROUND.PARKING, (i, j) => {
    const lx = i - x;
    const ly = j - y;
    // Bahías verticales de 1 baldosa de ancho y 3 de largo en filas
    const row = ly < 3 ? 0 : ly >= h - 3 ? 1 : -1;
    if (row < 0) return 0;
    return 1 + ((lx & 1) << 1) + row * 4;
  });
  for (let i = x; i < x + w - 1; i += 2) {
    for (const row of [0, 1]) {
      const yy = row === 0 ? y : y + h - 3;
      if (rng.chance(fill) && map.areaFree(i, yy, 2, 3))
        map.addObject({ cat: 'prop', type: 'parked_car', x: i, y: yy, w: 2, d: 3, rot: row === 0 ? 3 : 1, color: rng.int(0, 7) });
    }
  }
}

function apartmentsBlock(map, rng, ox, oy) {
  map.fill(ox, oy, BLOCK_SIZE, BLOCK_SIZE, GROUND.GRASS, () => rng.int(0, 7));
  map.fill(ox, oy + 9, BLOCK_SIZE, 3, GROUND.PLAZA);
  map.fill(ox + 10, oy, 2, BLOCK_SIZE, GROUND.PLAZA);
  addBuilding(map, 'apartment', ox + 1, oy + 1, 8, 7, {
    rng,
    style: { wall: '#c98c6b', trim: '#efe6da', accent: '#4a5a6a', balcony: true },
    door: { x: ox + 5, y: oy + 8, side: 'PY' },
    name: 'Residencial Los Pinos',
  });
  addBuilding(map, 'apartment', ox + 13, oy + 1, 8, 7, {
    rng,
    style: { wall: '#b9c2b0', trim: '#f2efe8', accent: '#6b5b4b', balcony: true },
    door: { x: ox + 17, y: oy + 8, side: 'PY' },
    name: 'Residencial Las Palmas',
  });
  addBuilding(map, 'gym', ox + 1, oy + 13, 9, 7, {
    rng,
    style: { wall: '#3d4450', trim: '#f4a261', accent: '#f4a261', glass: '#7fa9c4' },
    door: { x: ox + 5, y: oy + 20, side: 'PY' },
    name: 'Gimnasio Fuerza',
  });
  for (let k = 0; k < 14; k++) {
    const x = ox + rng.int(12, 21);
    const y = oy + rng.int(13, 21);
    if (map.getGround(x, y) === GROUND.GRASS && map.areaFree(x, y, 1, 1))
      map.addObject({ cat: 'tree', type: rng.pick(['oak', 'birch', 'bush', 'round']), x, y, scale: rng.float(0.8, 1.1) });
  }
  map.addObject({ cat: 'prop', type: 'bench', x: ox + 14, y: oy + 10, rot: 2 });
  map.addObject({ cat: 'prop', type: 'lamp', x: ox + 12, y: oy + 13 });
  map.districts.push({ name: 'Colonia Los Pinos', x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'residencial' });
}

function supermarketBlock(map, rng, ox, oy) {
  plazaFill(map, rng, ox, oy);
  addBuilding(map, 'supermarket', ox + 2, oy + 1, 16, 9, {
    rng,
    style: { wall: '#f1f0ea', trim: '#2a9d8f', accent: '#e76f51', awning: '#2a9d8f', glass: '#89b4c9' },
    door: { x: ox + 9, y: oy + 10, side: 'PY' },
    name: 'Supermercado Aurora',
  });
  map.addObject({ cat: 'prop', type: 'vending', x: ox + 19, y: oy + 4 });
  parkingLot(map, rng, ox + 1, oy + 12, 20, 9, 0.55);
  map.districts.push({ name: 'Zona Comercial', x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'comercial' });
}

function mallBlock(map, rng, ox, oy) {
  plazaFill(map, rng, ox, oy);
  addBuilding(map, 'mall', ox + 2, oy + 2, 18, 14, {
    rng,
    style: { wall: '#e7dccb', trim: '#8a6f55', accent: '#264653', glass: '#76a5bf' },
    door: { x: ox + 11, y: oy + 16, side: 'PY' },
    name: 'Plaza Aurora',
  });
  planterTrees(map, rng, [
    [ox + 2, oy + 19],
    [ox + 6, oy + 19],
    [ox + 15, oy + 19],
    [ox + 19, oy + 19],
    [ox + 0, oy + 4],
    [ox + 0, oy + 10],
    [ox + 21, oy + 4],
    [ox + 21, oy + 10],
  ]);
  map.addObject({ cat: 'prop', type: 'fountain', x: ox + 10, y: oy + 18, w: 2, d: 2 });
  map.addObject({ cat: 'prop', type: 'bench', x: ox + 8, y: oy + 19, rot: 1 });
  map.addObject({ cat: 'prop', type: 'bench', x: ox + 13, y: oy + 19, rot: 3 });
  map.districts.push({ name: 'Plaza Aurora', x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'comercial' });
}

function officeCinemaBlock(map, rng, ox, oy) {
  plazaFill(map, rng, ox, oy);
  addBuilding(map, 'office', ox + 1, oy + 1, 8, 8, {
    rng,
    style: { wall: '#6c7a89', glass: '#4f6d85', trim: '#cfd8dc' },
    door: { x: ox + 5, y: oy + 9, side: 'PY' },
    name: 'Edificio Horizonte',
    sign: 'HORIZONTE',
  });
  addBuilding(map, 'cinema', ox + 11, oy + 2, 10, 9, {
    rng,
    style: { wall: '#3b2c4a', trim: '#f1c453', accent: '#e63946' },
    door: { x: ox + 16, y: oy + 11, side: 'PY' },
    name: 'Cinema Estrella',
  });
  addBuilding(map, 'bakery', ox + 2, oy + 14, 6, 5, {
    rng,
    style: { wall: '#f3d9b1', trim: '#8b5e34', awning: '#e9c46a', accent: '#8b5e34' },
    door: { x: ox + 5, y: oy + 19, side: 'PY' },
    name: 'Panadería La Espiga',
  });
  planterTrees(map, rng, [
    [ox + 11, oy + 15],
    [ox + 15, oy + 15],
    [ox + 19, oy + 15],
    [ox + 11, oy + 19],
    [ox + 19, oy + 19],
  ]);
  map.addObject({ cat: 'prop', type: 'bench', x: ox + 15, y: oy + 18, rot: 2 });
  map.addObject({ cat: 'prop', type: 'lamp', x: ox + 9, y: oy + 12 });
  map.districts.push({ name: 'Distrito Financiero', x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'centro' });
}

function shopsBlock(map, rng, ox, oy) {
  plazaFill(map, rng, ox, oy);
  addBuilding(map, 'clothing', ox + 1, oy + 1, 7, 6, {
    rng,
    style: { wall: '#2b2d42', trim: '#edf2f4', awning: '#ef233c', accent: '#edf2f4', glass: '#8d99ae' },
    door: { x: ox + 4, y: oy + 7, side: 'PY' },
    name: 'Moda Urbana',
  });
  addBuilding(map, 'cafe', ox + 10, oy + 1, 5, 5, {
    rng,
    style: { wall: '#a3b18a', trim: '#344e41', awning: '#588157', accent: '#dad7cd' },
    door: { x: ox + 12, y: oy + 6, side: 'PY' },
    name: 'Café del Barrio',
  });
  addBuilding(map, 'restaurant', ox + 16, oy + 1, 6, 6, {
    rng,
    style: { wall: '#e9c46a', trim: '#264653', awning: '#e76f51', accent: '#264653' },
    door: { x: ox + 19, y: oy + 7, side: 'PY' },
    name: 'Taquería El Sol',
    sign: 'TAQUERÍA',
  });
  addBuilding(map, 'apartment', ox + 1, oy + 12, 8, 8, {
    rng,
    floors: 3,
    style: { wall: '#d4a373', trim: '#fefae0', accent: '#6b4f3a', balcony: true },
    door: { x: ox + 5, y: oy + 20, side: 'PY' },
    name: 'Edificio Jacarandas',
  });
  for (const [x, y] of [
    [ox + 11, oy + 8],
    [ox + 13, oy + 8],
    [ox + 17, oy + 9],
    [ox + 20, oy + 9],
  ])
    map.addObject({ cat: 'prop', type: 'umbrella_table', x, y, color: rng.int(0, 3) });
  map.fill(ox + 11, oy + 12, 10, 9, GROUND.GRASS, () => rng.int(0, 7));
  for (let k = 0; k < 10; k++) {
    const x = ox + rng.int(11, 20);
    const y = oy + rng.int(12, 20);
    if (map.areaFree(x, y, 1, 1)) map.addObject({ cat: 'tree', type: rng.pick(['oak', 'round', 'bush']), x, y, scale: rng.float(0.85, 1.1) });
  }
  map.addObject({ cat: 'prop', type: 'lamp', x: ox + 10, y: oy + 10 });
  map.districts.push({ name: 'Calle Comercio', x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'comercial' });
}

function plazaBlock(map, rng, ox, oy) {
  plazaFill(map, rng, ox, oy);
  map.fill(ox + 6, oy + 6, 10, 10, GROUND.DECK);
  map.addObject({ cat: 'prop', type: 'fountain', x: ox + 10, y: oy + 10, w: 2, d: 2 });
  map.addObject({ cat: 'prop', type: 'busstop', x: ox + 9, y: oy + 21, w: 3, d: 1 });
  map.addObject({ cat: 'prop', type: 'busstop', x: ox + 21, y: oy + 9, w: 1, d: 3, rot: 1 });
  planterTrees(map, rng, [
    [ox + 2, oy + 2],
    [ox + 7, oy + 2],
    [ox + 14, oy + 2],
    [ox + 19, oy + 2],
    [ox + 2, oy + 19],
    [ox + 19, oy + 19],
    [ox + 2, oy + 8],
    [ox + 2, oy + 14],
  ]);
  for (const [x, y, r] of [
    [ox + 7, oy + 10, 0],
    [ox + 14, oy + 11, 2],
    [ox + 10, oy + 7, 1],
    [ox + 11, oy + 14, 3],
  ])
    map.addObject({ cat: 'prop', type: 'bench', x, y, rot: r });
  for (const [x, y] of [
    [ox + 6, oy + 6],
    [ox + 15, oy + 6],
    [ox + 6, oy + 15],
    [ox + 15, oy + 15],
  ])
    map.addObject({ cat: 'prop', type: 'lamp', x, y });
  map.addObject({ cat: 'prop', type: 'kiosk', x: ox + 18, y: oy + 15, w: 2, d: 2 });
  map.districts.push({ name: 'Plaza de la Constitución', x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'plaza' });
}

function sportsBlock(map, rng, ox, oy) {
  map.fill(ox, oy, BLOCK_SIZE, BLOCK_SIZE, GROUND.GRASS, () => rng.int(0, 7));
  map.fill(ox + 1, oy + 1, 20, 20, GROUND.GRAVEL);
  map.fill(ox + 3, oy + 3, 16, 16, GROUND.FIELD, (i, j) => {
    const lx = i - (ox + 3);
    const ly = j - (oy + 3);
    let v = 0;
    if (lx === 0) v |= 1;
    if (lx === 15) v |= 2;
    if (ly === 0) v |= 4;
    if (ly === 15) v |= 8;
    if (ly === 7) v |= 16; // línea de medio campo (borde +Y de la fila 7)
    return v;
  });
  map.addObject({ cat: 'prop', type: 'goal', x: ox + 10, y: oy + 3, w: 2, d: 1, rot: 0 });
  map.addObject({ cat: 'prop', type: 'goal', x: ox + 10, y: oy + 18, w: 2, d: 1, rot: 2 });
  for (const [x, y] of [
    [ox + 0, oy + 0],
    [ox + 21, oy + 0],
    [ox + 0, oy + 21],
    [ox + 21, oy + 21],
    [ox + 0, oy + 11],
    [ox + 21, oy + 11],
  ])
    if (map.areaFree(x, y, 1, 1)) map.addObject({ cat: 'tree', type: 'pine', x, y, scale: 1.1 });
  map.addObject({ cat: 'prop', type: 'bench', x: ox + 2, y: oy + 10, rot: 0 });
  map.addObject({ cat: 'prop', type: 'bench', x: ox + 19, y: oy + 12, rot: 2 });
  map.districts.push({ name: 'Unidad Deportiva', x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'parque' });
}


// ───────────────────────── Terrenos en venta (fase 4) ─────────────────────────

/** Deja una parcela vacía a la venta, con cartel junto a la calle. */
function saleLot(map, rng, x, y, w, d, front, district, priceK = 1) {
  map.fill(x, y, w, d, GROUND.GRASS, () => rng.int(0, 5));
  const id = 'lot' + map.lots.length;
  const price = Math.round((w * d * 90 * priceK) / 500) * 500;
  map.lots.push({ id, x, y, w, d, price, district, front });
  for (let j = y; j < y + d; j++) for (let i = x; i < x + w; i++) map.lotIndex[map.idx(i, j)] = map.lots.length;
  const sx = front === 'PY' ? x + 1 : x + 1;
  const sy = front === 'PY' ? y + d - 1 : y;
  map.addObject({ cat: 'prop', type: 'sale_sign', x: sx, y: sy, lot: id, solid: false });
  return id;
}

function forSaleBlock(map, rng, ox, oy, name, opts = {}) {
  // dos parcelas en venta al frente y dos casas detrás (o todas en venta)
  for (let ly = 0; ly < 2; ly++)
    for (let lx = 0; lx < 2; lx++) {
      const x = ox + lx * 11;
      const y = oy + ly * 11;
      const front = ly === 1 ? 'PY' : 'NY';
      if (opts.all || ly === 1) saleLot(map, rng, x, y, 11, 11, front, name, opts.priceK || 1);
      else lot(map, rng, x, y, front);
    }
  map.districts.push({ name, x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'residencial' });
}

// ───────────────────────── Más tipos de manzana ─────────────────────────

/** Colonia popular: seis casas pequeñas. */
function denseBlock(map, rng, ox, oy, name) {
  // a veces la última parcela de la fila sur queda a la venta en lugar de tener casa
  const saleCorner = rng.chance(0.35);
  for (let row = 0; row < 2; row++)
    for (let col = 0; col < 3; col++) {
      if (saleCorner && row === 1 && col === 2) continue;
      const lx = ox + col * 7 + (col === 2 ? 1 : 0);
      const ly = oy + row * 11;
      const front = row === 1 ? 'PY' : 'NY';
      const w = 5;
      const d = rng.int(4, 5);
      const hx = lx + 1;
      const hy = front === 'PY' ? ly + 11 - d - 2 : ly + 2;
      const door = front === 'PY' ? { x: hx + 2, y: hy + d, side: 'PY' } : { x: hx + 2, y: hy - 1, side: 'NY' };
      if (front === 'PY') map.fill(door.x, door.y, 1, ly + 11 - door.y, GROUND.PLAZA);
      else map.fill(door.x, ly, 1, hy - ly, GROUND.PLAZA);
      addBuilding(map, 'house', hx, hy, w, d, {
        rng,
        floors: rng.int(1, 2),
        door,
        name: 'Casa',
        style: { wall: rng.pick(['#f2b5a0', '#a8d5ba', '#f6e3a1', '#b5c7ec', '#e9a6c8', '#f7f1e3', '#d9c4f0']), roof: rng.pick(HOUSE_ROOFS), trim: '#ffffff', door: rng.pick(['#7a4b33', '#2f4858', '#8c2f39']), roofAxis: 'x', chimney: false, shutters: rng.chance(0.4) },
      });
      for (let k = 0; k < 2; k++) {
        const tx = lx + rng.int(0, 5);
        const ty = front === 'PY' ? ly + rng.int(0, 1) : ly + rng.int(9, 10);
        if (map.areaFree(tx, ty, 1, 1) && map.getGround(tx, ty) === GROUND.GRASS) map.addObject({ cat: 'tree', type: rng.pick(['round', 'bush', 'birch']), x: tx, y: ty, scale: rng.float(0.75, 1) });
      }
    }
  if (saleCorner) saleLot(map, rng, ox + 15, oy + 11, 7, 11, 'PY', name, 0.8);
  map.districts.push({ name, x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'residencial' });
}

/** Residencial de lujo: dos mansiones con alberca. */
function luxuryBlock(map, rng, ox, oy, name) {
  for (const half of [0, 1]) {
    const ly = oy + half * 11;
    const front = half === 1 ? 'PY' : 'NY';
    const w = rng.int(9, 10);
    const d = 6;
    const hx = ox + 3;
    const hy = front === 'PY' ? ly + 2 : ly + 3;
    const door = front === 'PY' ? { x: hx + 4, y: hy + d, side: 'PY' } : { x: hx + 4, y: hy - 1, side: 'NY' };
    if (front === 'PY') map.fill(door.x, door.y, 1, ly + 11 - door.y, GROUND.PLAZA);
    else map.fill(door.x, ly, 1, hy - ly, GROUND.PLAZA);
    addBuilding(map, 'house', hx, hy, w, d, {
      rng,
      floors: 2,
      door,
      name: 'Residencia',
      style: { wall: rng.pick(['#f7f4ee', '#e9e1d3', '#d8dde3']), roof: rng.pick(['#3b4a5a', '#5b4a4f', '#a8553f']), trim: '#3b3631', door: '#3b3631', roofAxis: 'x', chimney: true, shutters: false },
    });
    // alberca y terraza
    const px = ox + 15;
    const py = ly + 3;
    map.fill(px - 1, py - 1, 7, 6, GROUND.DECK);
    map.fill(px, py, 5, 4, GROUND.WATER);
    for (let i = px; i < px + 5; i++) for (let j = py; j < py + 4; j++) map.blocked[map.idx(i, j)] = 1;
    map.addObject({ cat: 'prop', type: 'umbrella_table', x: px - 1, y: py + 4, color: rng.int(0, 3) });
    for (let k = 0; k < 4; k++) {
      const tx = ox + rng.int(0, 21);
      const ty = front === 'PY' ? ly + 10 : ly;
      if (map.areaFree(tx, ty, 1, 1) && map.getGround(tx, ty) === GROUND.GRASS) map.addObject({ cat: 'tree', type: rng.pick(['pine', 'birch', 'oak']), x: tx, y: ty, scale: rng.float(0.9, 1.2) });
    }
  }
  for (let x = ox; x < ox + BLOCK_SIZE; x++) if (map.areaFree(x, oy + 10, 1, 1) && map.getGround(x, oy + 10) === GROUND.GRASS) map.addObject({ cat: 'prop', type: 'hedge', x, y: oy + 10 });
  map.districts.push({ name, x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'residencial' });
}

/** Condominios: dos torres de departamentos con alberca común. */
function condoBlock(map, rng, ox, oy, name) {
  map.fill(ox, oy, BLOCK_SIZE, BLOCK_SIZE, GROUND.GRASS, () => rng.int(0, 7));
  map.fill(ox, oy + 9, BLOCK_SIZE, 4, GROUND.PLAZA);
  const walls = ['#e8d8c4', '#c3d3df', '#d8c3b0', '#bfc9b4'];
  addBuilding(map, 'apartment', ox + 1, oy + 1, 9, 8, { rng, floors: rng.int(6, 8), door: { x: ox + 5, y: oy + 9, side: 'PY' }, name: `Torre ${name} A`, style: { wall: rng.pick(walls), trim: '#f4f0ea', accent: '#4a5a6a', balcony: true } });
  addBuilding(map, 'apartment', ox + 12, oy + 1, 9, 8, { rng, floors: rng.int(6, 8), door: { x: ox + 16, y: oy + 9, side: 'PY' }, name: `Torre ${name} B`, style: { wall: rng.pick(walls), trim: '#f4f0ea', accent: '#6b5b4b', balcony: true } });
  map.fill(ox + 6, oy + 14, 10, 6, GROUND.DECK);
  map.fill(ox + 7, oy + 15, 8, 4, GROUND.WATER);
  for (let i = ox + 7; i < ox + 15; i++) for (let j = oy + 15; j < oy + 19; j++) map.blocked[map.idx(i, j)] = 1;
  for (const [x, y] of [[ox + 6, oy + 20], [ox + 15, oy + 20]]) map.addObject({ cat: 'prop', type: 'umbrella_table', x, y, color: rng.int(0, 3) });
  for (let k = 0; k < 10; k++) {
    const x = ox + rng.int(0, 21);
    const y = oy + rng.int(13, 21);
    if (map.getGround(x, y) === GROUND.GRASS && map.areaFree(x, y, 1, 1)) map.addObject({ cat: 'tree', type: rng.pick(['round', 'pine', 'bush']), x, y, scale: rng.float(0.8, 1.1) });
  }
  map.addObject({ cat: 'prop', type: 'lamp', x: ox + 11, y: oy + 11 });
  map.districts.push({ name, x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'residencial' });
}

/** Distrito de rascacielos: tres torres y una plaza. */
function towersBlock(map, rng, ox, oy, name) {
  plazaFill(map, rng, ox, oy);
  const glass = ['#4f6d85', '#5d7f99', '#3f5f78', '#6c8ea6', '#4a6670'];
  const tower = (x, y, w, d, nm, sign) =>
    addBuilding(map, 'office', x, y, w, d, { rng, floors: rng.int(9, 13), door: { x: x + Math.floor(w / 2), y: y + d, side: 'PY' }, name: nm, sign, style: { wall: rng.pick(['#9fb3c2', '#6c7a89', '#8a96a3']), glass: rng.pick(glass), trim: '#d9e2e8' } });
  tower(ox + 1, oy + 1, 8, 8, `Torre ${name}`, null);
  tower(ox + 12, oy + 1, 9, 7, `Edificio ${name} Norte`, null);
  addBuilding(map, 'bank', ox + 13, oy + 12, 8, 7, { rng, door: { x: ox + 17, y: oy + 19, side: 'PY' }, name: 'Banco Aurora', style: { wall: '#e6e1d6', trim: '#2f3e4e', accent: '#2f3e4e', glass: '#6f93ad' } });
  map.addObject({ cat: 'prop', type: 'statue', x: ox + 5, y: oy + 14, w: 2, d: 2 });
  planterTrees(map, rng, [[ox + 1, oy + 12], [ox + 1, oy + 19], [ox + 9, oy + 12], [ox + 9, oy + 19], [ox + 11, oy + 10]]);
  for (const [x, y, r] of [[ox + 3, oy + 16, 1], [ox + 8, oy + 16, 3]]) map.addObject({ cat: 'prop', type: 'bench', x, y, rot: r });
  map.addObject({ cat: 'prop', type: 'lamp', x: ox + 11, y: oy + 15 });
  map.districts.push({ name, x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'centro' });
}

/** Gran plaza cívica con monumento, árboles en hileras y quioscos. */
function grandPlazaBlock(map, rng, ox, oy, name) {
  plazaFill(map, rng, ox, oy);
  map.fill(ox + 4, oy + 4, 14, 14, GROUND.DECK);
  map.fill(ox + 7, oy + 7, 8, 8, GROUND.PLAZA, () => 2);
  map.addObject({ cat: 'prop', type: 'statue', x: ox + 10, y: oy + 10, w: 2, d: 2 });
  for (const [x, y] of [[ox + 7, oy + 7], [ox + 14, oy + 7], [ox + 7, oy + 14], [ox + 14, oy + 14]]) map.addObject({ cat: 'prop', type: 'fountain', x, y, w: 2, d: 2 });
  for (let i = 0; i < 22; i += 3) {
    for (const [x, y] of [[ox + i, oy], [ox + i, oy + 21], [ox, oy + i], [ox + 21, oy + i]]) {
      if (!map.areaFree(x, y, 1, 1)) continue;
      map.setGround(x, y, GROUND.FLOWERBED, rng.int(0, 3));
      map.addObject({ cat: 'tree', type: 'round', x, y, scale: 0.95 });
    }
  }
  for (const [x, y, r] of [[ox + 5, oy + 10, 1], [ox + 16, oy + 11, 3], [ox + 10, oy + 5, 0], [ox + 11, oy + 16, 2], [ox + 5, oy + 13, 1], [ox + 16, oy + 8, 3]])
    if (map.areaFree(x, y, 1, 1)) map.addObject({ cat: 'prop', type: 'bench', x, y, rot: r });
  for (const [x, y] of [[ox + 4, oy + 4], [ox + 17, oy + 4], [ox + 4, oy + 17], [ox + 17, oy + 17], [ox + 10, oy + 3], [ox + 3, oy + 11], [ox + 18, oy + 10], [ox + 11, oy + 18]])
    if (map.areaFree(x, y, 1, 1)) map.addObject({ cat: 'prop', type: 'lamp', x, y });
  map.addObject({ cat: 'prop', type: 'kiosk', x: ox + 1, y: oy + 2, w: 2, d: 2 });
  map.addObject({ cat: 'prop', type: 'kiosk', x: ox + 19, y: oy + 18, w: 2, d: 2 });
  map.districts.push({ name, x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'plaza' });
}

/** Megacentro comercial con estacionamiento. */
function megaMallBlock(map, rng, ox, oy, name) {
  plazaFill(map, rng, ox, oy);
  addBuilding(map, 'mall', ox + 1, oy + 1, 20, 14, { rng, floors: 3, door: { x: ox + 11, y: oy + 15, side: 'PY' }, name, sign: name.toUpperCase().slice(0, 16), style: { wall: rng.pick(['#e7dccb', '#d9d4cc', '#e6d2c0']), trim: '#8a6f55', accent: rng.pick(['#264653', '#7a2e3b', '#2a4f6b']), glass: '#76a5bf' } });
  parkingLot(map, rng, ox + 1, oy + 17, 20, 5, 0.6);
  map.districts.push({ name, x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'comercial' });
}

/** Mercado con puestos callejeros y farmacia. */
function marketBlock(map, rng, ox, oy, name) {
  plazaFill(map, rng, ox, oy);
  addBuilding(map, 'market', ox + 1, oy + 1, 12, 8, { rng, door: { x: ox + 7, y: oy + 9, side: 'PY' }, name: `Mercado ${name}`, style: { wall: '#e9c46a', trim: '#7a4b2a', awning: '#e76f51', accent: '#7a4b2a', glass: '#89b4c9' } });
  addBuilding(map, 'pharmacy', ox + 15, oy + 1, 6, 5, { rng, door: { x: ox + 18, y: oy + 6, side: 'PY' }, name: 'Farmacia del Pueblo', style: { wall: '#f1f5f2', trim: '#2a9d8f', awning: '#2a9d8f', accent: '#2a9d8f', glass: '#89b4c9' } });
  for (let row = 0; row < 3; row++)
    for (let col = 0; col < 5; col++) {
      const x = ox + 2 + col * 4;
      const y = oy + 12 + row * 3;
      if (map.areaFree(x, y, 2, 1)) map.addObject({ cat: 'prop', type: 'stall', x, y, w: 2, d: 1, color: rng.int(0, 3) });
    }
  map.addObject({ cat: 'prop', type: 'lamp', x: ox + 13, y: oy + 11 });
  map.districts.push({ name, x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'comercial' });
}

/** Centro cívico: policía, biblioteca y jardín. */
function civicBlock(map, rng, ox, oy, name) {
  map.fill(ox, oy, BLOCK_SIZE, BLOCK_SIZE, GROUND.GRASS, () => rng.int(0, 7));
  map.fill(ox, oy + 9, BLOCK_SIZE, 3, GROUND.PLAZA);
  addBuilding(map, 'police', ox + 1, oy + 1, 9, 7, { rng, door: { x: ox + 5, y: oy + 8, side: 'PY' }, name: 'Estación de Policía', style: { wall: '#dfe4ea', trim: '#1d3557', accent: '#1d3557', glass: '#6f93ad', stripe: true } });
  addBuilding(map, 'library', ox + 12, oy + 1, 9, 7, { rng, door: { x: ox + 16, y: oy + 8, side: 'PY' }, name: 'Biblioteca Municipal', style: { wall: '#c98c6b', trim: '#f2ece0', accent: '#5a3e2b' } });
  map.addObject({ cat: 'prop', type: 'statue', x: ox + 10, y: oy + 15, w: 2, d: 2 });
  map.addObject({ cat: 'prop', type: 'bench', x: ox + 8, y: oy + 16, rot: 1 });
  map.addObject({ cat: 'prop', type: 'bench', x: ox + 13, y: oy + 16, rot: 3 });
  for (let k = 0; k < 12; k++) {
    const x = ox + rng.int(0, 21);
    const y = oy + rng.int(13, 21);
    if (map.getGround(x, y) === GROUND.GRASS && map.areaFree(x, y, 1, 1)) map.addObject({ cat: 'tree', type: rng.pick(['oak', 'round', 'pine']), x, y, scale: rng.float(0.85, 1.15) });
  }
  map.districts.push({ name, x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'servicios' });
}

/** Hotel con alberca y cafetería. */
function hotelBlock(map, rng, ox, oy, name) {
  plazaFill(map, rng, ox, oy);
  addBuilding(map, 'hotel', ox + 1, oy + 1, 10, 9, { rng, door: { x: ox + 6, y: oy + 10, side: 'PY' }, name: `Hotel ${name}`, style: { wall: '#f0e6d8', trim: '#b08d57', accent: '#7a2e3b', glass: '#6f93ad', balcony: true } });
  addBuilding(map, 'cafe', ox + 15, oy + 2, 6, 5, { rng, door: { x: ox + 17, y: oy + 7, side: 'PY' }, name: 'Café Mirador', style: { wall: '#f2e8cf', trim: '#386641', awning: '#6a994e', accent: '#386641' } });
  map.fill(ox + 3, oy + 13, 16, 8, GROUND.DECK);
  map.fill(ox + 5, oy + 15, 12, 4, GROUND.WATER);
  for (let i = ox + 5; i < ox + 17; i++) for (let j = oy + 15; j < oy + 19; j++) map.blocked[map.idx(i, j)] = 1;
  for (const [x, y] of [[ox + 3, oy + 14], [ox + 18, oy + 14], [ox + 3, oy + 19], [ox + 18, oy + 19]]) map.addObject({ cat: 'prop', type: 'umbrella_table', x, y, color: rng.int(0, 3) });
  planterTrees(map, rng, [[ox + 13, oy + 10], [ox + 21, oy + 10], [ox + 1, oy + 21], [ox + 21, oy + 21]]);
  map.districts.push({ name, x: ox, y: oy, w: BLOCK_SIZE, h: BLOCK_SIZE, kind: 'centro' });
}

/** Aplica un nombre propio a la última manzana creada (para reutilizar bloques). */
function named(fn, name) {
  return (map, rng, ox, oy) => {
    fn(map, rng, ox, oy, name);
    const d = map.districts[map.districts.length - 1];
    if (d) d.name = name;
  };
}

const ALT_NAMES = {
  hospital: ['Hospital San Rafael', 'Clínica del Valle', 'Hospital Infantil'],
  school: ['Escuela Sor Juana', 'Secundaria Técnica 12', 'Colegio Miramar'],
  supermarket: ['Supermercado La Canasta', 'Súper del Norte', 'Bodega Económica'],
  cinema: ['Cinemas Luna', 'Cine Real'],
  gym: ['Gimnasio Titán', 'Club Deportivo Sur'],
  cafe: ['Café La Tacita', 'Café Grano de Oro', 'Café Central', 'El Rincón del Café'],
  restaurant: ['Restaurante El Fogón', 'La Cocina de Mamá', 'Mariscos El Puerto', 'Pizzería Napoli'],
  clothing: ['Boutique Lía', 'Tienda Estilo', 'Moda Joven'],
  bakery: ['Panadería San José', 'La Conchita'],
  mall: ['Galerías del Sol', 'Plaza Central'],
};

/** Evita nombres repetidos en edificios con nombre propio. */
function dedupeNames(map) {
  const seen = new Map();
  for (const o of map.objects) {
    if (o.cat !== 'building' || o.type === 'house' || o.name === 'Casa' || o.name === 'Residencia') continue;
    const n = seen.get(o.name) || 0;
    if (n > 0) {
      const alts = ALT_NAMES[o.type];
      if (alts) o.name = alts[(n - 1) % alts.length] + (n > alts.length ? ` ${n}` : '');
      else o.name = `${o.name} ${n + 1}`;
    }
    seen.set(o.name, n + 1);
  }
}

/** Genera la ciudad completa. */
export function generateCity(seed = 20261124) {
  const map = new CityMap(MAP_SIZE, seed);
  const rng = new Random(seed);
  layRoads(map, rng);

  const B = BLOCK_ORIGINS;
  // Mapa de manzanas 8×8 (fila = y, columna = x). Cada entrada es un generador.
  const R = (name) => named(residentialBlock, name);
  const S = (name, opts) => named((m, r, x, y, n) => forSaleBlock(m, r, x, y, n, opts), name);
  const LAYOUT = [
    [named(luxuryBlock, 'Lomas de Aurora'), named(luxuryBlock, 'Bosques de la Loma'), R('Lomas del Norte'), named(parkBlock, 'Parque del Bosque'), schoolBlock, R('Jardines del Norte'), named(denseBlock, 'Colonia Obrera'), named(denseBlock, 'Colonia Ferrocarril')],
    [S('Lomas Altas', { priceK: 1.6 }), R('Villa Aurora'), R('Jardines'), apartmentsBlock, shopsBlock, named(denseBlock, 'Colonia Los Ángeles'), named(sportsBlock, 'Deportivo Norte'), named(denseBlock, 'Colonia Hidalgo')],
    [R('Arboledas'), named(parkBlock, 'Parque Central'), named(hotelBlock, 'Mirador'), downtownBlock, named(towersBlock, 'Reforma'), hospitalBlock, named(condoBlock, 'Altavista'), S('Nuevo Amanecer')],
    [named(schoolBlock, 'Escuela Sor Juana'), named(apartmentsBlock, 'Colonia Los Pinos'), named(grandPlazaBlock, 'Gran Plaza de Aurora'), named(megaMallBlock, 'Galerías Aurora'), named(towersBlock, 'Insurgentes'), officeCinemaBlock, named(condoBlock, 'Vista Hermosa'), R('Colonia del Valle')],
    [S('Prados Verdes'), named(marketBlock, 'San Juan'), plazaBlock, named(towersBlock, 'Centro Financiero'), named(grandPlazaBlock, 'Plaza de la Independencia'), supermarketBlock, named(shopsBlock, 'Calle Madero'), named(denseBlock, 'Colonia Morelos')],
    [named(denseBlock, 'Colonia Juárez'), R('Santa Fe'), named(sportsBlock, 'Unidad Deportiva'), named(parkBlock, 'Parque de los Venados'), named(civicBlock, 'Centro Cívico'), named(apartmentsBlock, 'Residencial del Sur'), named(condoBlock, 'Las Palmas'), named(luxuryBlock, 'Pedregal')],
    [named(denseBlock, 'Colonia Guerrero'), S('Los Olivos'), R('Colonia Roma'), named(schoolBlock, 'Secundaria Técnica'), named(supermarketBlock, 'Zona Comercial Sur'), named(megaMallBlock, 'Plaza del Sol'), named(parkBlock, 'Parque Lineal'), named(luxuryBlock, 'Jardines del Pedregal')],
    [R('Colonia Condesa'), named(parkBlock, 'Parque del Lago'), named(denseBlock, 'Colonia San Miguel'), named(marketBlock, 'La Merced'), named(civicBlock, 'Centro Cívico Sur'), S('Brisas del Sur', { all: true }), named(luxuryBlock, 'Lomas del Sur'), named(luxuryBlock, 'Club de Golf')],
  ];
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) LAYOUT[j][i](map, rng, B[i], B[j]);
  dedupeNames(map);

  streetFurniture(map, rng);
  borderVegetation(map, rng);
  busStops(map);

  // Punto de aparición: acera junto al Parque Central (centro del mapa)
  map.spawn = { x: 62.5, y: 82.5 };
  return map;
}

export function isSolidPropType(type) {
  return SOLID_PROPS.has(type);
}
