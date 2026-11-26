import { describe, it, expect, beforeEach } from 'vitest';
import { validateUsername, validatePassword, validateEmail, authErrorMessage } from '../shared/src/accounts.js';
import { createFakeSupabase } from '../client/src/dev/fakeSupabase.js';
import * as Save from '../client/src/systems/SaveSystem.js';
import { Sync, worldToRow, rowToWorld } from '../client/src/systems/Sync.js';
import { SupabaseBackend, cloud } from '../client/src/systems/Cloud.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

describe('validaciones de cuenta', () => {
  it('nombre de usuario', () => {
    expect(validateUsername('ana_23')).toBeNull();
    expect(validateUsername('a')).toMatch(/3 caracteres/);
    expect(validateUsername('con espacio')).toMatch(/letras/);
    expect(validateUsername('ñandú')).toMatch(/letras/);
  });
  it('contraseña', () => {
    expect(validatePassword('corta1')).toMatch(/8/);
    expect(validatePassword('sololetras')).toMatch(/letras y números/);
    expect(validatePassword('segura123')).toBeNull();
  });
  it('correo', () => {
    expect(validateEmail('a@b.co')).toBeNull();
    expect(validateEmail('sin-arroba')).toBeTruthy();
  });
  it('traduce errores de Supabase', () => {
    expect(authErrorMessage({ message: 'Invalid login credentials' })).toBe('Correo o contraseña incorrectos.');
    expect(authErrorMessage({ message: 'Email not confirmed' })).toMatch(/Confirma/);
  });
});

/** Simula un dispositivo: su propia caché local, misma nube. */
async function device(client, email, password) {
  localStorage.clear();
  const { data } = await client.auth.signInWithPassword({ email, password });
  const uid = data.session.user.id;
  Save.setScope(uid);
  return { uid, sync: new Sync(Save.store, new SupabaseBackend(client, uid)) };
}

describe('sincronización con la nube', () => {
  let client;
  beforeEach(async () => {
    localStorage.clear();
    client = createFakeSupabase({ latency: 1 });
    await client.auth.signUp({ email: 'ana@test.dev', password: 'segura123', options: { data: { username: 'ana' } } });
  });

  it('sube un mundo nuevo y lo descarga en otro dispositivo', async () => {
    const a = await device(client, 'ana@test.dev', 'segura123');
    const w = Save.createWorld('Mundo de Ana');
    Save.updateWorld(w.id, { player: { x: 40, y: 50, dir: 2 }, time: { day: 3, minutes: 600 } });
    const s1 = await a.sync.run(a.uid);
    expect(s1.up).toBe(1);
    expect(Save.getWorld(w.id).dirty).toBe(false);

    const b = await device(client, 'ana@test.dev', 'segura123');
    expect(Save.listWorlds()).toHaveLength(0);
    await b.sync.run(b.uid);
    const got = Save.getWorld(w.id);
    expect(got.name).toBe('Mundo de Ana');
    expect(got.time.day).toBe(3);
    expect(got.player.x).toBe(40);
  });

  it('el personaje viaja entre dispositivos', async () => {
    const a = await device(client, 'ana@test.dev', 'segura123');
    const ap = Save.loadCharacter();
    ap.firstName = 'Anita';
    ap.hair.color = '#c9483b';
    Save.saveCharacter(ap);
    await a.sync.run(a.uid);
    const b = await device(client, 'ana@test.dev', 'segura123');
    await b.sync.run(b.uid);
    expect(Save.loadCharacter().firstName).toBe('Anita');
  });

  it('en un conflicto gana la versión más reciente', async () => {
    const a = await device(client, 'ana@test.dev', 'segura123');
    const w = Save.createWorld('Compartido');
    await a.sync.run(a.uid);
    const cacheA = JSON.parse(JSON.stringify([...localStorage.m]));

    // dispositivo B modifica y sube
    const b = await device(client, 'ana@test.dev', 'segura123');
    await b.sync.run(b.uid);
    await sleep(5);
    Save.updateWorld(w.id, { time: { day: 9, minutes: 0 } });
    await b.sync.run(b.uid);

    // dispositivo A (sin conexión hasta ahora) había modificado ANTES que B
    localStorage.m = new Map(cacheA);
    Save.setScope(a.uid);
    const list = Save.store.readWorlds();
    list[0] = { ...list[0], time: { day: 5, minutes: 0 }, dirty: true, updatedAt: Date.now() - 60000 };
    Save.store.writeWorlds(list);
    await a.sync.run(a.uid);
    expect(Save.getWorld(w.id).time.day).toBe(9);
  });

  it('borrar un mundo se propaga a los demás dispositivos', async () => {
    const a = await device(client, 'ana@test.dev', 'segura123');
    const w = Save.createWorld('Temporal');
    await a.sync.run(a.uid);
    Save.deleteWorld(w.id);
    const st = await a.sync.run(a.uid);
    expect(st.deleted).toBe(1);
    const b = await device(client, 'ana@test.dev', 'segura123');
    await b.sync.run(b.uid);
    expect(Save.listWorlds()).toHaveLength(0);
  });

  it('no pisa lo que el juego guarda durante la sincronización', async () => {
    const a = await device(client, 'ana@test.dev', 'segura123');
    const w = Save.createWorld('Activo');
    const p = a.sync.run(a.uid);
    await sleep(0);
    Save.updateWorld(w.id, { playSeconds: 999 });
    await p;
    const got = Save.getWorld(w.id);
    expect(got.playSeconds).toBe(999);
    expect(got.dirty).toBe(true);
  });

  it('otro usuario no puede ver ni tocar mis mundos', async () => {
    const a = await device(client, 'ana@test.dev', 'segura123');
    const w = Save.createWorld('Privado');
    await a.sync.run(a.uid);
    await client.auth.signUp({ email: 'beto@test.dev', password: 'segura123', options: { data: { username: 'beto' } } });
    const b = await device(client, 'beto@test.dev', 'segura123');
    await b.sync.run(b.uid);
    expect(Save.listWorlds()).toHaveLength(0);
    const r = await client.from('worlds').upsert({ ...worldToRow({ id: w.id, name: 'hack' }), owner: b.uid }).select().single();
    expect(r.error).toBeTruthy();
  });

  it('importa los mundos de invitado a la cuenta', async () => {
    Save.setScope('guest');
    Save.createWorld('Mundo invitado');
    const a = await device(client, 'ana@test.dev', 'segura123');
    // device() borra la caché: recrear el mundo de invitado
    Save.setScope('guest');
    Save.createWorld('Mundo invitado');
    Save.setScope(a.uid);
    expect(Save.guestWorldCount()).toBe(1);
    expect(Save.importGuestData()).toBe(1);
    await a.sync.run(a.uid);
    expect(Save.listWorlds()[0].name).toBe('Mundo invitado');
    expect(Save.listWorlds()[0].synced).toBe(true);
    expect(Save.guestWorldCount()).toBe(0);
  });

  it('convierte filas y mundos sin perder datos', () => {
    const w = { id: 'x', name: 'A', player: { x: 1, y: 2 }, time: { day: 1, minutes: 5 }, weather: 'lluvia', playSeconds: 10, npcRel: { npc1: 7 }, lastPlayed: 1000 };
    const back = rowToWorld({ ...worldToRow(w), owner: 'u', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-02T00:00:00Z' }, 'u');
    expect(back.npcRel.npc1).toBe(7);
    expect(back.weather).toBe('lluvia');
    expect(back.role).toBe('owner');
  });
});

describe('servicio de cuentas', () => {
  it('registro, inicio de sesión y cierre con el simulador', async () => {
    localStorage.clear();
    const client = createFakeSupabase({ latency: 1 });
    await cloud.init(client);
    expect(cloud.status).toBe('guest');
    let r = await cloud.signUp({ email: 'mal', password: 'x', username: 'ok_name' });
    expect(r.error).toMatch(/correo/);
    r = await cloud.signUp({ email: 'leo@test.dev', password: 'segura123', username: 'leo' });
    expect(r.error).toBeUndefined();
    await sleep(30);
    expect(cloud.signedIn).toBe(true);
    expect(cloud.profile.username).toBe('leo');
    expect(cloud.status).toBe('synced');
    r = await cloud.signUp({ email: 'otro@test.dev', password: 'segura123', username: 'leo' });
    expect(r.error).toMatch(/en uso/);
    await cloud.signOut();
    expect(cloud.signedIn).toBe(false);
    expect(Save.getScope()).toBe('guest');
    r = await cloud.signIn({ email: 'leo@test.dev', password: 'incorrecta1' });
    expect(r.error).toBe('Correo o contraseña incorrectos.');
    r = await cloud.signIn({ email: 'leo@test.dev', password: 'segura123' });
    expect(r.error).toBeUndefined();
    expect(cloud.signedIn).toBe(true);
  });
});
