import { describe, it, expect } from 'vitest';
import { HAIR_CATALOG, hairsFor, hairParams, buildHair } from '../client/src/art/hairStyles.js';
import { CLOTHING, STARTER_IDS } from '../client/src/art/wardrobe.js';

describe('catálogo de peinados', () => {
  it('ofrece más de 50 peinados para mujer y para hombre', () => {
    expect(hairsFor('mujer').length).toBeGreaterThan(50);
    expect(hairsFor('hombre').length).toBeGreaterThan(50);
  });
  it('los ids son únicos y todos tienen nombre', () => {
    const ids = new Set(HAIR_CATALOG.map((h) => h.id));
    expect(ids.size).toBe(HAIR_CATALOG.length);
    for (const h of HAIR_CATALOG) expect(h.name.length).toBeGreaterThan(2);
  });
  it('cada peinado se construye en las 5 vistas', () => {
    for (const h of HAIR_CATALOG)
      for (const v of ['front', 'front34', 'side', 'back34', 'back']) {
        const layers = buildHair(h.p, v);
        expect(layers.mask instanceof Set).toBe(true);
      }
  });
  it('acepta los nombres de peinado antiguos', () => {
    expect(hairParams('ponytail').tail).toBe('pony');
  });
});

describe('catálogo de ropa', () => {
  it('hay exactamente 10 prendas iniciales y el resto tiene precio', () => {
    expect(STARTER_IDS.length).toBe(10);
    for (const c of CLOTHING.filter((x) => !x.starter)) expect(c.price).toBeGreaterThan(0);
  });
});
