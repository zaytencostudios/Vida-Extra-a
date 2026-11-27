import { describe, it, expect } from 'vitest';
import {
  gridToScreen,
  screenToGrid,
  dirFromVector,
  generateCity,
  PathFinder,
  smoothPath,
  moveWithCollision,
  circleHits,
  TrafficSim,
  GROUND,
  MAP_SIZE,
} from '../shared/src/index.js';

describe('proyección isométrica', () => {
  it('gridToScreen y screenToGrid son inversas', () => {
    for (const [x, y] of [
      [0, 0],
      [3.25, 7.5],
      [129, 2],
      [64.4, 64.9],
    ]) {
      const s = gridToScreen(x, y);
      const g = screenToGrid(s.x, s.y);
      expect(g.x).toBeCloseTo(x, 6);
      expect(g.y).toBeCloseTo(y, 6);
    }
  });
  it('una baldosa mide 64×32 px', () => {
    const a = gridToScreen(0, 0);
    const b = gridToScreen(1, 0);
    const c = gridToScreen(0, 1);
    expect(b.x - c.x).toBe(64);
    expect(gridToScreen(1, 1).y - a.y).toBe(32);
  });
  it('8 direcciones', () => {
    expect(dirFromVector(1, 0)).toBe(0);
    expect(dirFromVector(1, 1)).toBe(1);
    expect(dirFromVector(0, 1)).toBe(2);
    expect(dirFromVector(-1, 0)).toBe(4);
    expect(dirFromVector(0, -1)).toBe(6);
    expect(dirFromVector(1, -1)).toBe(7);
  });
});

describe('generación de la ciudad', () => {
  const map = generateCity();
  it('es determinista', () => {
    const other = generateCity();
    expect(other.objects.length).toBe(map.objects.length);
    expect(Buffer.from(other.ground).equals(Buffer.from(map.ground))).toBe(true);
  });
  it('contiene los edificios de la ciudad moderna', () => {
    const types = new Set(map.objects.filter((o) => o.cat === 'building').map((o) => o.type));
    for (const t of ['house', 'apartment', 'office', 'school', 'hospital', 'gym', 'supermarket', 'mall', 'cinema', 'cafe', 'restaurant', 'clothing']) expect(types.has(t)).toBe(true);
  });
  it('ningún objeto sólido se solapa con otro', () => {
    const owner = new Int32Array(MAP_SIZE * MAP_SIZE).fill(-1);
    for (const o of map.objects) {
      if (o.solid === false) continue;
      for (let j = o.y; j < o.y + o.d; j++)
        for (let i = o.x; i < o.x + o.w; i++) {
          const k = j * MAP_SIZE + i;
          expect(owner[k], `solape en ${i},${j} (${o.type})`).toBe(-1);
          owner[k] = o.id;
        }
    }
  });
  it('el punto de aparición es transitable y todas las puertas son alcanzables', () => {
    const pf = new PathFinder(map.size, map.size, (x, y) => map.walkCost(x, y));
    const sx = Math.floor(map.spawn.x);
    const sy = Math.floor(map.spawn.y);
    expect(map.isBlocked(sx, sy)).toBe(false);
    for (const b of map.objects.filter((o) => o.cat === 'building')) {
      const path = pf.find(sx, sy, b.door.x, b.door.y, 200000);
      expect(path, `puerta de ${b.name} (${b.door.x},${b.door.y})`).not.toBeNull();
    }
  });
  it('las carreteras forman una cuadrícula con pasos de cebra', () => {
    let roads = 0;
    let cross = 0;
    for (let i = 0; i < map.ground.length; i++)
      if (map.ground[i] === GROUND.ROAD) {
        roads++;
        if (map.variant[i] & 8) cross++;
      }
    expect(roads).toBeGreaterThan(2000);
    expect(cross).toBeGreaterThan(100);
  });
});

describe('búsqueda de rutas', () => {
  it('rodea obstáculos y no corta esquinas', () => {
    const W = 10;
    const blocked = new Set(['5,0', '5,1', '5,2', '5,3', '5,4', '5,5', '5,6', '5,7', '5,8']);
    const pf = new PathFinder(W, W, (x, y) => (blocked.has(`${x},${y}`) ? Infinity : 1));
    const path = pf.find(0, 0, 9, 0);
    expect(path).not.toBeNull();
    expect(path.at(-1)).toEqual({ x: 9, y: 0 });
    expect(path.some((p) => p.y === 9)).toBe(true);
    for (const p of path) expect(blocked.has(`${p.x},${p.y}`)).toBe(false);
  });
  it('devuelve null si el destino es inaccesible', () => {
    const pf = new PathFinder(5, 5, (x) => (x === 2 ? Infinity : 1));
    expect(pf.find(0, 0, 4, 4)).toBeNull();
  });
  it('suaviza rutas en línea recta', () => {
    const pf = new PathFinder(20, 20, () => 1);
    const raw = pf.find(0, 0, 10, 10);
    const sm = smoothPath(raw, 0.5, 0.5, () => true);
    expect(sm.length).toBe(1);
  });
});

describe('colisiones', () => {
  const isBlocked = (x, y) => x === 3;
  it('el círculo no atraviesa una pared', () => {
    const pos = { x: 1.5, y: 1.5 };
    moveWithCollision(pos, 5, 0, 0.25, isBlocked);
    expect(pos.x).toBeLessThanOrEqual(3 - 0.25 + 1e-6);
    expect(circleHits(pos.x, pos.y, 0.25, isBlocked)).toBe(false);
  });
  it('desliza a lo largo de la pared', () => {
    const pos = { x: 2.7, y: 1.5 };
    moveWithCollision(pos, 1, 1, 0.25, isBlocked);
    expect(pos.y).toBeGreaterThan(2.4);
  });
});

describe('tráfico', () => {
  it('los vehículos circulan sin salir del mapa ni bloquearse', () => {
    const sim = new TrafficSim(77, 22);
    const start = sim.cars.map((c) => ({ x: c.x, y: c.y }));
    let stuckFrames = 0;
    for (let i = 0; i < 60 * 120; i++) {
      sim.update(1 / 60);
      if (i > 600 && sim.cars.every((c) => c.speed < 0.05)) stuckFrames++;
    }
    expect(stuckFrames).toBe(0);
    for (const c of sim.cars) {
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.x).toBeLessThanOrEqual(MAP_SIZE);
      expect(c.y).toBeLessThanOrEqual(MAP_SIZE);
    }
    const moved = sim.cars.filter((c, i) => Math.hypot(c.x - start[i].x, c.y - start[i].y) > 5).length;
    expect(moved).toBeGreaterThan(sim.cars.length * 0.7);
  });
});

import { normalizeSupabaseUrl } from '../shared/src/accounts.js';
describe('URL de Supabase', () => {
  it('corrige los errores típicos al copiarla', () => {
    expect(normalizeSupabaseUrl('https://abcdefghijklmnop.supabase.co')).toBe('https://abcdefghijklmnop.supabase.co');
    expect(normalizeSupabaseUrl(' https://abcdefghijklmnop.supabase.co/rest/v1/ ')).toBe('https://abcdefghijklmnop.supabase.co');
    expect(normalizeSupabaseUrl('abcdefghijklmnop.supabase.co')).toBe('https://abcdefghijklmnop.supabase.co');
    expect(normalizeSupabaseUrl('https://supabase.com/dashboard/project/abcdefghijklmnop/settings/api')).toBe('https://abcdefghijklmnop.supabase.co');
    expect(normalizeSupabaseUrl('abcdefghijklmnopqrst')).toBe('https://abcdefghijklmnopqrst.supabase.co');
    expect(normalizeSupabaseUrl('"https://abcdefghijklmnop.supabase.co"')).toBe('https://abcdefghijklmnop.supabase.co');
    expect(normalizeSupabaseUrl('')).toBe('');
  });
});
