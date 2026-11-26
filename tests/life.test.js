import { describe, it, expect } from 'vitest';
import {
  generateCity,
  freshNeeds,
  tickNeeds,
  moodFor,
  applyEffects,
  activityMinutes,
  activityEffects,
  ACTIVITIES,
  FURNITURE_ACTIVITIES,
  PLACE_ACTIVITIES,
  FURNITURE_BY_ID,
  ITEMS,
  SHOPS,
  addItem,
  removeItem,
  countItem,
  MAX_SLOTS,
  MAX_STACK,
  emptyEconomy,
  processDays,
  propertyBills,
  billDue,
  powerCut,
  businessesFromMap,
  businessIncome,
  upgradeCost,
  busMinutes,
  taxiFare,
  emptyProperty,
  INTERACTIONS,
  acceptChance,
  resolveInteraction,
  milestoneBlocked,
  milestoneChance,
  INVITES,
  inviteVenues,
  giftPoints,
  partnerOf,
  relationTitle,
  normalizeRels,
} from '../shared/src/index.js';

const map = generateCity();

describe('necesidades (fase 5)', () => {
  it('bajan con el tiempo y dormir no gasta energía', () => {
    const n = freshNeeds();
    const r = tickNeeds(n, 4, 'idle');
    for (const k of ['hunger', 'thirst', 'energy', 'hygiene', 'fun', 'social', 'bladder']) expect(r.needs[k]).toBeLessThan(n[k]);
    const s = tickNeeds(n, 4, 'sleep');
    expect(s.needs.energy).toBe(n.energy);
    expect(s.needs.hunger).toBeGreaterThan(r.needs.hunger);
    const run = tickNeeds(n, 1, 'run');
    expect(run.needs.energy).toBeLessThan(tickNeeds(n, 1, 'walk').needs.energy);
  });

  it('la salud baja sin comer ni beber y genera eventos', () => {
    let n = { ...freshNeeds(), hunger: 0, thirst: 0, energy: 1, bladder: 1 };
    const r = tickNeeds(n, 1, 'idle');
    expect(r.needs.health).toBeLessThan(100);
    expect(r.events).toContain('faint');
    expect(r.events).toContain('accident');
    n = { ...n, health: 5 };
    expect(tickNeeds(n, 2, 'idle').events).toContain('collapse');
  });

  it('el estado de ánimo refleja la peor necesidad', () => {
    expect(moodFor(freshNeeds())).toMatch(/radiante|feliz/);
    expect(moodFor({ ...freshNeeds(), hunger: 5 })).toBe('hambriento');
    expect(moodFor({ ...freshNeeds(), health: 10 })).toBe('enfermo');
    expect(applyEffects({ hunger: 95 }, { hunger: 30 }).hunger).toBe(100);
  });

  it('dormir dura según el cansancio y los muebles ofrecen actividades válidas', () => {
    expect(activityMinutes('sleep', { energy: 0 })).toBe(480);
    expect(activityMinutes('sleep', { energy: 95 })).toBe(60);
    expect(activityEffects('shower', {}, 10).hygiene).toBe(50);
    for (const [f, acts] of Object.entries(FURNITURE_ACTIVITIES)) {
      expect(FURNITURE_BY_ID[f], f).toBeTruthy();
      for (const a of acts) expect(ACTIVITIES[a], a).toBeTruthy();
    }
    for (const acts of Object.values(PLACE_ACTIVITIES)) for (const a of acts) expect(ACTIVITIES[a]).toBeTruthy();
  });
});

describe('inventario y tiendas', () => {
  it('apila objetos con límite de huecos', () => {
    let inv = [];
    inv = addItem(inv, 'agua', 12).inv;
    expect(inv).toHaveLength(2);
    expect(countItem(inv, 'agua')).toBe(12);
    inv = removeItem(inv, 'agua', 3);
    expect(countItem(inv, 'agua')).toBe(9);
    expect(removeItem(inv, 'pizza')).toBeNull();
    let full = [];
    for (const id of Object.keys(ITEMS)) full = addItem(full, id, MAX_STACK).inv;
    expect(full.length).toBe(MAX_SLOTS);
    expect(addItem(full, 'agua', 1).added).toBe(0);
  });

  it('todas las tiendas venden objetos existentes y hay tiendas en la ciudad', () => {
    for (const [type, s] of Object.entries(SHOPS)) {
      if (!s) continue;
      for (const id of s.items) expect(ITEMS[id], `${type}:${id}`).toBeTruthy();
    }
    const kinds = new Set(map.objects.filter((o) => o.door).map((o) => o.type));
    for (const t of ['cafe', 'supermarket', 'pharmacy', 'mall', 'restaurant']) expect(kinds.has(t), t).toBe(true);
  });
});

describe('economía (fase 6)', () => {
  const prop = { ...emptyProperty('yo'), objects: [{ t: 'tv' }, { t: 'shower' }, { t: 'fridge' }, { t: 'floor_lamp' }] };

  it('calcula facturas con luz, agua, internet y predial', () => {
    const b = propertyBills(prop);
    expect(b.map((c) => c.concept)).toEqual(['Luz', 'Agua', 'Internet y TV', 'Predial']);
    const bill = { amount: 1000, due: 10 };
    expect(billDue(bill, 9)).toBe(1000);
    expect(billDue(bill, 12)).toBe(1200);
    expect(powerCut([{ ...bill, paid: false }], 15)).toBe(true);
    expect(powerCut([{ ...bill, paid: true }], 15)).toBe(false);
  });

  it('procesa días: intereses, negocios y facturas del lunes', () => {
    const bizList = businessesFromMap(map);
    expect(bizList.length).toBeGreaterThan(10);
    const biz = bizList[0];
    let e = { ...emptyEconomy(), bank: 10000, lastDay: 1, businesses: { [biz.id]: { level: 1 } } };
    const r = processDays(e, 8, { props: { 1: prop }, owner: 'yo', bizList });
    expect(r.econ.bank).toBeGreaterThan(10000 + businessIncome(biz, 1, 0) * 6);
    expect(r.econ.bills).toHaveLength(1);
    expect(r.econ.bills[0].due).toBe(11);
    expect(r.report.length).toBeGreaterThan(0);
    expect(upgradeCost(biz, 3)).toBeNull();
    expect(businessIncome(biz, 3, 0.5)).toBeGreaterThan(businessIncome(biz, 1, 0.5));
  });

  it('el transporte cuesta y tarda según la distancia', () => {
    expect(map.busStops.length).toBeGreaterThanOrEqual(20);
    for (const s of map.busStops) expect(map.isBlocked(s.x, s.y), s.name).toBe(false);
    const [a, b] = [map.busStops[0], map.busStops[map.busStops.length - 1]];
    expect(busMinutes(a, b)).toBeGreaterThan(busMinutes(a, a));
    expect(taxiFare(a, b)).toBeGreaterThan(taxiFare(a, a));
  });
});

describe('relaciones (fase 7)', () => {
  it('aceptan más con más amistad, romance y buen ánimo', () => {
    const low = acceptChance('kiss', { f: 0, rel: { r: 0 } });
    const high = acceptChance('kiss', { f: 30, rel: { r: 60 } });
    const partner = acceptChance('kiss', { f: 30, rel: { r: 60, s: 'novios' } });
    expect(high).toBeGreaterThan(low);
    expect(partner).toBeGreaterThan(high);
    expect(acceptChance('hug', { f: 20, rel: {}, playerMoodBonus: 0.15 })).toBeGreaterThan(acceptChance('hug', { f: 20, rel: {}, playerMoodBonus: -0.2 }));
    const yes = resolveInteraction('high_five', { f: 10, rel: {} }, 0);
    expect(yes.ok).toBe(true);
    expect(yes.df).toBeGreaterThan(0);
    const no = resolveInteraction('kiss', { f: 0, rel: {} }, 0.99);
    expect(no.ok).toBe(false);
    expect(no.dr).toBeLessThan(0);
    for (const A of Object.values(INTERACTIONS)) expect(A.yes.length && A.no.length).toBeTruthy();
  });

  it('los pasos de pareja siguen el orden y piden anillo y dinero', () => {
    expect(milestoneBlocked('propose', { rel: { s: 'none' } })).toBeTruthy();
    expect(milestoneBlocked('propose', { rel: { s: 'novios' }, hasItem: () => false })).toMatch(/anillo/);
    expect(milestoneBlocked('propose', { rel: { s: 'novios' }, hasItem: () => true })).toBeNull();
    expect(milestoneBlocked('marry', { rel: { s: 'prometidos' }, money: 100 })).toMatch(/boda/);
    expect(milestoneBlocked('ask_out', { rel: { s: 'none' }, otherPartner: true })).toMatch(/pareja/);
    expect(milestoneChance('ask_out', { f: 30, rel: { r: 80 } })).toBeGreaterThan(milestoneChance('ask_out', { f: 0, rel: { r: 0 } }));
    expect(partnerOf({ a: { s: 'none' }, b: { s: 'casados' } })).toBe('b');
    expect(relationTitle(40, { s: 'casados' }, 'mujer')).toBe('Esposa');
    expect(relationTitle(16, { r: 0 }, 'hombre')).toBe('Amigo');
    expect(normalizeRels({ x: { r: 500, s: 'raro' } }).x).toMatchObject({ r: 100, s: 'none' });
  });

  it('invitaciones con lugar y regalos', () => {
    expect(inviteVenues('cita')).toContain('cinema');
    for (const [id, I] of Object.entries(INVITES)) if (I.venue) expect(map.objects.some((o) => o.type === I.venue && o.door), id).toBe(true);
    expect(giftPoints(ITEMS.flores, { r: 0 }).dr).toBe(0);
    expect(giftPoints(ITEMS.flores, { r: 40 }).dr).toBeGreaterThan(0);
    expect(giftPoints(ITEMS.agua, {}).df).toBe(0);
  });
});
