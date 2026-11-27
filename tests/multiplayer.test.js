// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { io as connect } from 'socket.io-client';
import { createGameServer } from '../server/src/index.js';
import { MemoryStore } from '../server/src/store.js';
import { generateCity, normalizeCode, makeInviteCode, sanitizeChat, validateMove, sanitizeWorldSettings } from '../shared/src/index.js';

const city = generateCity();
let srv;
let url;
const sockets = [];

const client = (name, guestId) =>
  new Promise((resolve, reject) => {
    const s = connect(url, { auth: { name, guestId }, transports: ['websocket'], forceNew: true });
    sockets.push(s);
    s.once('connect', () => resolve(s));
    s.once('connect_error', reject);
  });
const call = (s, ev, data) => new Promise((r) => (data === undefined ? s.emit(ev, r) : s.emit(ev, data, r)));
const next = (s, ev, filter = () => true, ms = 3000) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('sin evento ' + ev)), ms);
    const h = (d) => {
      if (!filter(d)) return;
      clearTimeout(t);
      s.off(ev, h);
      resolve(d);
    };
    s.on(ev, h);
  });

beforeAll(async () => {
  srv = createGameServer({ store: new MemoryStore(), allowGuests: true, serveClient: false });
  const port = await srv.listen(0);
  url = `http://localhost:${port}`;
});

afterAll(async () => {
  for (const s of sockets) s.disconnect();
  await srv.close();
});

describe('reglas de red (compartidas)', () => {
  it('códigos de invitación legibles y normalización', () => {
    const c = makeInviteCode();
    expect(c).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(normalizeCode(c.toLowerCase().replace('-', ' '))).toBe(c);
    expect(normalizeCode('ABCD-0000')).toBeNull();
    expect(sanitizeChat('  hola\n<b>  ')).toBe('hola <b>');
    expect(sanitizeChat('   ')).toBeNull();
    expect(sanitizeWorldSettings({ maxPlayers: 999, build: 'x' })).toEqual({ maxPlayers: 16, build: 'all' });
  });

  it('rechaza teletransportes y atravesar edificios', () => {
    const blocked = (x, y) => city.isBlocked(x, y);
    const from = { x: 62.5, y: 82.5, t: 0 };
    expect(validateMove(from, { x: 63, y: 82.5 }, 200, blocked, city.size).ok).toBe(true);
    expect(validateMove(from, { x: 90, y: 82.5 }, 200, blocked, city.size).ok).toBe(false);
    const b = city.objects.find((o) => o.cat === 'building' && o.w > 4);
    const inside = { x: b.x + 2.5, y: b.y + 2.5 };
    expect(validateMove({ ...inside, x: inside.x - 0.4, t: 0 }, inside, 500, blocked, city.size).ok).toBe(false);
  });
});

describe('servidor multijugador', () => {
  let a;
  let b;
  let code;
  let worldId;

  it('crea un mundo con contraseña y código de invitación', async () => {
    a = await client('Ana', 'aaaaaaaa-1111');
    const r = await call(a, 'world:create', { name: 'Barrio de prueba', password: 'secreta', maxPlayers: 4, build: 'all' });
    expect(r.ok).toBe(true);
    expect(r.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    code = r.code;
    worldId = r.id;
    const j = await call(a, 'world:join', { id: worldId, name: 'Ana Ruiz', appearance: { gender: 'mujer' } });
    expect(j.ok).toBe(true);
    expect(j.world.role).toBe('owner');
    expect(j.world.code).toBe(code);
    expect(j.shared.properties).toEqual({});
  });

  it('pide la contraseña a quien entra por primera vez', async () => {
    b = await client('Beto', 'bbbbbbbb-2222');
    expect((await call(b, 'world:join', { code })).error).toMatch(/contraseña/);
    expect((await call(b, 'world:join', { code, password: 'mal' })).error).toMatch(/incorrecta/);
    const joined = next(a, 'room:join');
    const j = await call(b, 'world:join', { code: code.toLowerCase(), password: 'secreta', name: 'Beto Gil', appearance: { gender: 'hombre' } });
    expect(j.ok).toBe(true);
    expect(j.world.role).toBe('member');
    expect(j.players.map((p) => p.name)).toEqual(['Ana Ruiz']);
    expect((await joined).name).toBe('Beto Gil');
  });

  it('sincroniza posiciones y corrige movimientos imposibles', async () => {
    a.emit('p', { x: 62.9, y: 82.5, d: 0, a: 'walk' });
    const snap = await next(b, 'snap', (s) => s.p.some((p) => p[0] === 'g-aaaaaaaa-1111' && p[1] > 62.8));
    const ana = snap.p.find((p) => p[0] === 'g-aaaaaaaa-1111');
    expect(ana[4]).toBe('walk');
    const fix = next(a, 'move:fix');
    a.emit('p', { x: 120, y: 82.5, d: 0, a: 'walk' });
    expect((await fix).x).toBeCloseTo(62.9, 1);
  });

  it('chat con límite de velocidad', async () => {
    const msg = next(b, 'chat', (m) => m.id === 'g-aaaaaaaa-1111');
    a.emit('chat', '¡Hola, vecino!');
    expect((await msg).text).toBe('¡Hola, vecino!');
    for (let i = 0; i < 8; i++) a.emit('chat', 'spam ' + i);
    expect((await next(a, 'chat', (m) => m.id === null)).text).toMatch(/rápido/);
  });

  it('terrenos: cada uno construye en lo suyo', async () => {
    const lot = city.lots[0];
    const got = next(b, 'prop:set');
    const r = await call(a, 'prop:set', { lotId: lot.id, prop: { owner: 'trampa', sharedWith: [], walls: {}, floors: {}, objects: [{ id: 1, t: 'sofa', x: lot.x + 1, y: lot.y + 1, r: 0 }], nextId: 2 } });
    expect(r.ok).toBe(true);
    expect(r.owner).toBe('g-aaaaaaaa-1111');
    expect((await got).prop.objects).toHaveLength(1);
    const steal = await call(b, 'prop:set', { lotId: lot.id, prop: { walls: {}, floors: {}, objects: [], nextId: 1 } });
    expect(steal.ok).toBe(false);
    expect(srv.mp.rooms.get(worldId).shared.properties[lot.id].objects).toHaveLength(1);
  });

  it('interacciones con aceptación y transferencias', async () => {
    const ask = next(b, 'social:ask');
    const r = await call(a, 'social', { to: 'g-bbbbbbbb-2222', kind: 'hug' });
    expect(r.asked).toBe(true);
    const q = await ask;
    expect(q.name).toBe('Ana Ruiz');
    const done = next(a, 'social:do');
    b.emit('social:answer', { id: q.id, accept: true });
    expect((await done).kind).toBe('hug');
    const no = next(a, 'social:no');
    const q2p = next(b, 'social:ask');
    await call(a, 'social', { to: 'g-bbbbbbbb-2222', kind: 'kiss' });
    b.emit('social:answer', { id: (await q2p).id, accept: false });
    expect((await no).kind).toBe('kiss');
    const money = next(b, 'money:in');
    expect((await call(a, 'money', { to: 'g-bbbbbbbb-2222', amount: 250 })).ok).toBe(true);
    expect((await money).amount).toBe(250);
    expect((await call(a, 'money', { to: 'g-bbbbbbbb-2222', amount: -5 })).ok).toBe(false);
  });

  it('guarda el estado de cada jugador y lo devuelve al volver', async () => {
    expect((await call(b, 'player:save', { money: 777, final: true })).ok).toBe(true);
    const left = next(a, 'room:leave');
    await call(b, 'world:leave');
    expect((await left).id).toBe('g-bbbbbbbb-2222');
    const j = await call(b, 'world:join', { id: worldId, name: 'Beto Gil' });
    expect(j.ok).toBe(true); // ya es miembro: no vuelve a pedir contraseña
    expect(j.me.money).toBe(777);
    const list = await call(b, 'world:list');
    expect(list.worlds.find((w) => w.id === worldId)).toMatchObject({ code, role: 'member', online: 2 });
  });

  it('sin Supabase en el servidor, una sesión de cuenta entra como invitado', async () => {
    const s = await new Promise((resolve, reject) => {
      const c = connect(url, { auth: { token: 'token-de-otro-servidor', guestId: 'ffffffff-6666', name: 'Con cuenta' }, transports: ['websocket'], forceNew: true });
      sockets.push(c);
      c.once('connect', () => resolve(c));
      c.once('connect_error', reject);
    });
    expect(s.connected).toBe(true);
    const r = await call(s, 'world:create', { name: 'Prueba' });
    expect(r.ok).toBe(true);
  });

  it('parejas entre jugadores: pareja, compromiso, boda y bebé', async () => {
    const steps = ['ask_out', 'propose', 'marry', 'baby'];
    for (const kind of steps) {
      const ask = next(b, 'rel:ask');
      const r = await call(a, 'rel:ask', { to: 'g-bbbbbbbb-2222', kind });
      expect(r.ok, kind + ': ' + r.error).toBe(true);
      const q = await ask;
      expect(q.kind).toBe(kind);
      const done = next(a, 'couples');
      b.emit('rel:answer', { id: q.id, accept: true });
      await done;
    }
    const room = srv.mp.rooms.get(worldId);
    const couple = Object.values(room.shared.couples)[0];
    expect(couple.s).toBe('casados');
    expect(couple.children).toHaveLength(1);
    // no se puede tener otra pareja ni otro bebé el mismo día
    expect((await call(a, 'rel:ask', { to: 'g-bbbbbbbb-2222', kind: 'baby' })).error).toMatch(/días/);
  });

  it('fianza pagada por otro jugador', async () => {
    b.emit('jail:status', { jailed: true, bail: 2400 });
    const req = next(a, 'bail:request');
    await new Promise((r) => setTimeout(r, 100));
    b.emit('bail:request');
    expect((await req).bail).toBe(2400);
    const paid = next(b, 'bail:paid');
    const r = await call(a, 'bail:pay', { to: 'g-bbbbbbbb-2222' });
    expect(r).toMatchObject({ ok: true, amount: 2400 });
    expect((await paid).name).toBe('Ana Ruiz');
    expect((await call(a, 'bail:pay', { to: 'g-bbbbbbbb-2222' })).ok).toBe(false);
  });

  it('respeta el máximo de jugadores', async () => {
    const c = await client('C', 'cccccccc-3333');
    const d = await client('D', 'dddddddd-4444');
    const e = await client('E', 'eeeeeeee-5555');
    expect((await call(c, 'world:join', { code, password: 'secreta' })).ok).toBe(true);
    expect((await call(d, 'world:join', { code, password: 'secreta' })).ok).toBe(true);
    expect((await call(e, 'world:join', { code, password: 'secreta' })).error).toMatch(/lleno/);
  });
});
