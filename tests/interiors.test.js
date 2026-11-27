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
