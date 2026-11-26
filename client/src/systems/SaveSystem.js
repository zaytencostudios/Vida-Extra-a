import { load, save, remove } from './storage.js';
import { defaultAppearance, normalizeAppearance } from '../art/characterArt.js';
import { STARTER_IDS } from '../art/wardrobe.js';

/**
 * Guardado del juego.
 *
 * Siempre se escribe primero en una caché local (localStorage) para que el
 * juego funcione sin conexión. Cada cuenta tiene su propia caché ("ámbito");
 * el modo invitado usa las claves originales de la fase 1. Cuando hay sesión,
 * el motor de sincronización (Sync.js) sube los cambios marcados como
 * pendientes ("dirty") a Supabase y descarga los de otros dispositivos.
 */

let scope = 'guest';
const GUEST_KEYS = {
  worlds: 've.worlds.v1',
  last: 've.lastWorld',
  char: 've.character.v1',
  charMeta: 've.character.meta.v1',
  wardrobe: 've.wardrobe.v1',
  tomb: 've.tombstones.v1',
};
const key = (name, s = scope) => (s === 'guest' ? GUEST_KEYS[name] : `ve.u.${s}.${name}`);

const listeners = new Set();
/** Suscribirse a cambios ('dirty' = hay algo que subir, 'synced' = llegó de la nube, 'scope'). */
export function onSavesChanged(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit(kind) {
  for (const fn of [...listeners]) fn(kind);
}

export function setScope(s) {
  scope = s || 'guest';
  emit('scope');
}

export function getScope() {
  return scope;
}

export function newId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  // reserva compatible con UUID v4
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

// ───────── Mundos ─────────

export function listWorlds() {
  return load(key('worlds'), []).sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0));
}

export function getWorld(id) {
  return listWorlds().find((w) => w.id === id) || null;
}

export function createWorld(name, opts = {}) {
  const worlds = load(key('worlds'), []);
  const now = Date.now();
  const w = {
    id: newId(),
    name: (name || 'Mi mundo').slice(0, 40),
    createdAt: now,
    lastPlayed: now,
    updatedAt: now,
    player: null,
    time: { day: 1, minutes: 8 * 60 },
    weather: 'despejado',
    playSeconds: 0,
    npcRel: {},
    money: opts.money ?? 20000,
    properties: {},
    role: 'owner',
    dirty: true,
    synced: false,
  };
  worlds.push(w);
  save(key('worlds'), worlds);
  save(key('last'), w.id);
  emit('dirty');
  return w;
}

export function updateWorld(id, patch) {
  const worlds = load(key('worlds'), []);
  const i = worlds.findIndex((w) => w.id === id);
  if (i < 0) return null;
  const now = Date.now();
  // updatedAt siempre crece (aunque dos guardados caigan en el mismo milisegundo),
  // así la sincronización detecta cualquier cambio hecho mientras subía datos
  worlds[i] = { ...worlds[i], ...patch, lastPlayed: now, updatedAt: Math.max(now, (worlds[i].updatedAt || 0) + 1), dirty: true };
  save(key('worlds'), worlds);
  save(key('last'), id);
  emit('dirty');
  return worlds[i];
}

export function deleteWorld(id) {
  const worlds = load(key('worlds'), []);
  const w = worlds.find((x) => x.id === id);
  save(
    key('worlds'),
    worlds.filter((x) => x.id !== id)
  );
  if (w?.synced && (w.role || 'owner') === 'owner') {
    const tomb = load(key('tomb'), []);
    if (!tomb.includes(id)) tomb.push(id);
    save(key('tomb'), tomb);
    emit('dirty');
  }
  if (load(key('last'), null) === id) save(key('last'), null);
}

export function lastWorld() {
  const id = load(key('last'), null);
  return (id && getWorld(id)) || listWorlds()[0] || null;
}

// ───────── Personaje ─────────

export function loadCharacter() {
  const c = load(key('char'), null);
  return c ? normalizeAppearance(c) : defaultAppearance();
}

export function hasCharacter() {
  return !!load(key('char'), null);
}

export function saveCharacter(ap) {
  save(key('char'), ap);
  save(key('charMeta'), { ...load(key('charMeta'), {}), updatedAt: Date.now(), dirty: true });
  emit('dirty');
}

// ───────── Armario (ropa que posee el jugador) ─────────

/** Ids de prendas que posee el jugador (las iniciales siempre incluidas). */
export function ownedClothing() {
  return new Set([...STARTER_IDS, ...load(key('wardrobe'), [])]);
}

export function ownsClothing(id) {
  return ownedClothing().has(id);
}

/**
 * Añade una prenda al armario local (modo invitado). Con cuenta, las compras
 * las registra el servidor (fase 6) y llegan con la sincronización.
 */
export function grantClothing(id) {
  const list = load(key('wardrobe'), []);
  if (!list.includes(id)) {
    list.push(id);
    save(key('wardrobe'), list);
  }
}

// ───────── Datos de invitado → cuenta ─────────

export function guestWorldCount() {
  return load(GUEST_KEYS.worlds, []).length;
}

/**
 * Copia los mundos (y el personaje, si la cuenta aún no tiene) del modo
 * invitado a la cuenta actual. Devuelve cuántos mundos se importaron.
 */
export function importGuestData() {
  if (scope === 'guest') return 0;
  const guest = load(GUEST_KEYS.worlds, []);
  const mine = load(key('worlds'), []);
  const now = Date.now();
  for (const g of guest) {
    mine.push({ ...g, id: newId(), name: String(g.name || 'Mundo').slice(0, 40), role: 'owner', updatedAt: now, dirty: true, synced: false, importedFrom: g.id });
  }
  save(key('worlds'), mine);
  const gc = load(GUEST_KEYS.char, null);
  if (gc && !load(key('char'), null)) {
    save(key('char'), gc);
    save(key('charMeta'), { updatedAt: now, dirty: true });
  }
  save(GUEST_KEYS.worlds, []);
  save(GUEST_KEYS.last, null);
  emit('dirty');
  return guest.length;
}

/** Borra la caché local de una cuenta (al eliminarla). */
export function clearScope(s) {
  for (const n of Object.keys(GUEST_KEYS)) remove(key(n, s));
}

// ───────── Acceso para el motor de sincronización ─────────

export const store = {
  readWorlds: () => load(key('worlds'), []),
  writeWorlds: (list) => save(key('worlds'), list),
  readTombstones: () => load(key('tomb'), []),
  writeTombstones: (list) => save(key('tomb'), list),
  readCharacter: () => ({ appearance: load(key('char'), null), meta: load(key('charMeta'), {}) }),
  writeCharacter: (appearance, meta) => {
    if (appearance) save(key('char'), appearance);
    save(key('charMeta'), meta);
  },
  // se une con lo comprado en este dispositivo (las compras en tienda se guardan en local)
  writeWardrobe: (ids) => save(key('wardrobe'), [...new Set([...load(key('wardrobe'), []), ...(ids || [])])]),
  scope: () => scope,
  notify: (kind) => emit(kind),
};
