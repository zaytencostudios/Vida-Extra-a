import { describe, it, expect } from 'vitest';
import { generateCity, PathFinder, moveWithCollision } from '../shared/src/index.js';
import { PREFABS, applyPrefab, emptyProperty, checkFurniture, FURNITURE_BY_ID, wallBlocksStep, circleHitsWalls, edgeKey, edgesAlongLine, footprint, propertyValue, occupies } from '../shared/src/building.js';

const map = generateCity();

describe('ciudad grande', () => {
  it('tiene 64 manzanas, muchos edificios y terrenos en venta', () => {
    expect(map.districts.length).toBe(64);
    expect(map.objects.filter((o) => o.cat === 'building').length).toBeGreaterThan(120);
    expect(map.lots.length).toBeGreaterThanOrEqual(10);
    for (const l of map.lots) expect(map.lotAt(l.x + 1, l.y + 1)).toBe(l);
  });
  it('ningún terreno en venta pisa un edificio, árbol u objeto sólido', () => {
    for (const l of map.lots)
      for (const o of map.objects) {
        if (o.solid === false || o.type === 'sale_sign') continue;
        const overlap = o.x < l.x + l.w && o.x + o.w > l.x && o.y < l.y + l.d && o.y + o.d > l.y;
        expect(overlap, `${o.type} ${o.name || ''} dentro del terreno ${l.id} (${l.district})`).toBe(false);
      }
  });
});

describe('construcción', () => {
  const lot = map.lots.find((l) => l.w >= 11 && l.d >= 10);
  it('todas las casas prefabricadas caben en un terreno estándar sin conflictos', () => {
    for (const pf of PREFABS) {
      const prop = emptyProperty('yo');
      const r = applyPrefab(pf, lot, prop);
      expect(r.error, pf.id).toBeUndefined();
      expect(r.cost).toBeGreaterThan(0);
      expect(r.cost).toBe(propertyValue(prop));
      // ningún mueble se solapa con otro ni queda cortado por una pared
      for (const o of prop.objects) {
        const others = { ...prop, objects: prop.objects.filter((x) => x !== o) };
        const why = checkFurniture(lot, others, FURNITURE_BY_ID[o.t], o.x, o.y, o.r, () => false);
        expect(why, `${pf.id}: ${o.t} en ${o.x},${o.y}`).toBeNull();
      }
    }
  });
  it('la casa familiar tiene todas sus habitaciones accesibles desde la puerta', () => {
    const prop = emptyProperty('yo');
    applyPrefab(PREFABS.find((p) => p.id === 'family'), lot, prop);
    const blocked = (x, y) => prop.objects.some((o) => !FURNITURE_BY_ID[o.t].flat && occupies(o, x, y)) || map.isBlocked(x, y);
    const pf = new PathFinder(map.size, map.size, (x, y) => (blocked(x, y) ? Infinity : 1), (ax, ay, bx, by) => wallBlocksStep(prop.walls, ax, ay, bx, by));
    const outside = { x: lot.x + 3, y: lot.y + 10 };
    for (const target of [{ x: lot.x + 3, y: lot.y + 6 }, { x: lot.x + 7, y: lot.y + 2 }, { x: lot.x + 8, y: lot.y + 5 }]) {
      expect(pf.find(outside.x, outside.y, target.x, target.y), JSON.stringify(target)).not.toBeNull();
    }
  });
  it('las paredes bloquean el paso y las puertas no', () => {
    const walls = { [edgeKey('h', 5, 5)]: { k: 'wall' }, [edgeKey('h', 6, 5)]: { k: 'door' } };
    expect(wallBlocksStep(walls, 5, 4, 5, 5)).toBe(true);
    expect(wallBlocksStep(walls, 6, 4, 6, 5)).toBe(false);
    expect(circleHitsWalls(walls, 5.5, 5.1, 0.22)).toBe(true);
    expect(circleHitsWalls(walls, 6.5, 5.1, 0.22)).toBe(false);
    const pos = { x: 5.5, y: 4.5 };
    moveWithCollision(pos, 0, 2, 0.22, () => false, (x, y, r) => circleHitsWalls(walls, x, y, r));
    expect(pos.y).toBeLessThan(5);
  });
  it('líneas de pared y rotación de huellas', () => {
    expect(edgesAlongLine(2, 3, 6, 3)).toEqual(['h:2,3', 'h:3,3', 'h:4,3', 'h:5,3']);
    expect(edgesAlongLine(2, 3, 2, 1)).toEqual(['v:2,1', 'v:2,2']);
    expect(footprint({ w: 2, d: 1 }, 1)).toEqual({ w: 1, d: 2 });
  });
  it('no se puede colocar fuera del terreno ni encima de otro mueble', () => {
    const prop = emptyProperty('yo');
    prop.objects.push({ id: 1, t: 'sofa', x: lot.x + 2, y: lot.y + 2, r: 0 });
    expect(checkFurniture(lot, prop, FURNITURE_BY_ID.chair, lot.x + 3, lot.y + 2, 0, () => false)).toMatch(/otro objeto/);
    expect(checkFurniture(lot, prop, FURNITURE_BY_ID.chair, lot.x - 1, lot.y, 0, () => false)).toMatch(/Fuera/);
    expect(checkFurniture(lot, prop, FURNITURE_BY_ID.rug, lot.x + 2, lot.y + 2, 0, () => false)).toBeNull();
  });
});
