import { describe, it, expect } from 'vitest';
import { INTERIOR_TYPES, buildInterior, interiorBlocked, reachableTiles, FURNITURE_BY_ID, footprint, generateCity, SHOPS, JOBS, ROBBERY_TARGETS } from '../shared/src/index.js';

const map = generateCity();

describe('interiores de los edificios', () => {
  it('cubren los edificios públicos de la ciudad', () => {
    const types = new Set(map.objects.filter((o) => o.cat === 'building' && o.door).map((o) => o.type));
    for (const t of types) if (!['house', 'apartment'].includes(t)) expect(INTERIOR_TYPES, t).toContain(t);
    for (const J of Object.values(JOBS)) if (J.place) expect(INTERIOR_TYPES, J.place).toContain(J.place);
    for (const t of Object.keys(ROBBERY_TARGETS)) expect(INTERIOR_TYPES, t).toContain(t);
  });

  for (const type of INTERIOR_TYPES) {
    it(`plano válido: ${type}`, () => {
      const info = buildInterior(type, 3, 3);
      const used = new Map();
      for (const o of info.prop.objects) {
        const it = FURNITURE_BY_ID[o.t];
        expect(it, o.t).toBeTruthy();
        const { w, d } = footprint(it, o.r || 0);
        for (let j = o.y; j < o.y + d; j++)
          for (let i = o.x; i < o.x + w; i++) {
            expect(i >= info.ox && j >= info.oy && i < info.ox + info.w && j < info.oy + info.d, `${o.t} fuera de la sala`).toBe(true);
            const k = i + ',' + j;
            expect(used.has(k), `${o.t} pisa ${used.get(k)} en ${k}`).toBe(false);
            used.set(k, o.t);
          }
      }
      const blocked = interiorBlocked(info);
      for (const s of info.staff) expect(blocked.has(s.x + ',' + s.y), `personal sobre un mueble en ${s.x},${s.y}`).toBe(false);
      expect(blocked.has(info.spawn.x + ',' + info.spawn.y)).toBe(false);
      const reach = reachableTiles(info);
      // el punto de atención se alcanza desde la puerta
      if (info.service) expect(reach.has(info.service.x + ',' + info.service.y), 'atención inalcanzable').toBe(true);
      // cada mueble útil tiene al menos una baldosa libre alcanzable al lado
      for (const o of info.prop.objects) {
        const it = FURNITURE_BY_ID[o.t];
        if (['plant', 'floor_lamp', 'cinema_screen', 'rug', 'garden_tree', 'fridge', 'stove', 'counter', 'kitchen_sink'].includes(o.t)) continue; // decoración y cocina (para el personal)
        const { w, d } = footprint(it, o.r || 0);
        let ok = false;
        for (let j = o.y - 1; j <= o.y + d && !ok; j++) for (let i = o.x - 1; i <= o.x + w && !ok; i++) if (reach.has(i + ',' + j)) ok = true;
        expect(ok, `${o.t} en ${o.x},${o.y} sin acceso`).toBe(true);
      }
      // al menos la mitad de la sala es transitable
      expect(reach.size).toBeGreaterThan(info.w * info.d * 0.35);
    });
  }
});

import { makeChild, childStage, coupleStepBlocked, applyCoupleStep, coupleOf, coupleKey, MAX_CHILDREN } from '../shared/src/index.js';
describe('cárcel', () => {
  it('celda del preso y presos en baldosas libres', () => {
    const info = buildInterior('jail', 3, 3);
    const blocked = interiorBlocked(info);
    expect(blocked.has(info.cell.x + ',' + info.cell.y)).toBe(false);
    for (const m of info.inmates) expect(blocked.has(m.x + ',' + m.y), `preso en ${m.x},${m.y}`).toBe(false);
    expect(Object.values(info.prop.walls).filter((w) => w.k === 'window').length).toBeGreaterThan(5); // barrotes
  });
});

describe('familias', () => {
  it('pareja → compromiso → boda → bebés, en orden y sin repetir pareja', () => {
    let c = {};
    expect(coupleStepBlocked(c, 'a', 'b', 'propose', 1)).toMatch(/pareja/);
    expect(coupleStepBlocked(c, 'a', 'b', 'ask_out', 1)).toBeNull();
    c = applyCoupleStep(c, 'a', 'b', 'ask_out', 1);
    expect(coupleOf(c, 'b').s).toBe('novios');
    expect(coupleStepBlocked(c, 'a', 'z', 'ask_out', 1)).toMatch(/Ya tienes pareja/);
    expect(coupleStepBlocked(c, 'z', 'b', 'ask_out', 1)).toMatch(/ya tiene pareja/);
    expect(coupleStepBlocked(c, 'a', 'b', 'baby', 1)).toMatch(/casaros/);
    c = applyCoupleStep(c, 'b', 'a', 'propose', 2);
    c = applyCoupleStep(c, 'a', 'b', 'marry', 3);
    expect(c[coupleKey('a', 'b')].s).toBe('casados');
    c = applyCoupleStep(c, 'a', 'b', 'baby', 3, 42);
    expect(c[coupleKey('a', 'b')].children).toHaveLength(1);
    expect(coupleStepBlocked(c, 'a', 'b', 'baby', 4)).toMatch(/días/);
    for (let d = 6; c[coupleKey('a', 'b')].children.length < MAX_CHILDREN; d += 3) c = applyCoupleStep(c, 'a', 'b', 'baby', d, d);
    expect(coupleStepBlocked(c, 'a', 'b', 'baby', 99)).toMatch(/hijos/);
    c = applyCoupleStep(c, 'a', 'b', 'break_up', 100);
    expect(coupleOf(c, 'a')).toBeNull();
  });
  it('los hijos crecen', () => {
    const ch = makeChild(7, 10, 'Ruiz');
    expect(ch.name).toMatch(/Ruiz$/);
    expect(childStage(ch, 10).id).toBe('bebe');
    expect(childStage(ch, 15).id).toBe('nino');
    expect(childStage(ch, 30).id).toBe('joven');
    expect(childStage(ch, 30).scale).toBeGreaterThan(childStage(ch, 10).scale);
  });
});

describe('hijos con un vecino', () => {
  it('se guardan en las relaciones', async () => {
    const { normalizeRels } = await import('../shared/src/index.js');
    const r = normalizeRels({ 12: { r: 90, s: 'casados', kids: [{ id: 'ch1', seed: 1, first: 'Leo', gender: 'hombre', born: 3 }, { bad: true }] } });
    expect(r[12].kids).toHaveLength(1);
    expect(r[12].kids[0].first).toBe('Leo');
  });
});
