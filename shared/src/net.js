/**
 * Reglas del multijugador compartidas por el cliente y el servidor:
 * validación de movimiento, mensajes de chat, códigos de invitación y ajustes.
 */
import { RUN_SPEED, PLAYER_RADIUS } from './constants.js';

export const NET = Object.freeze({
  SNAPSHOT_HZ: 10,
  SEND_HZ: 10,
  MAX_PLAYERS: 16,
  CHAT_MAX: 200,
  CHAT_PER_10S: 6,
  NAME_MAX: 32,
  /** Margen de velocidad sobre la de correr (latencia, saltos de fotogramas). */
  SPEED_SLACK: 1.35,
  INTERP_MS: 120,
});

export const BUILD_MODES = Object.freeze({
  all: 'Todos pueden comprar terrenos y construir en los suyos',
  admins: 'Sólo el dueño y los administradores pueden comprar terrenos',
});

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I

/** Código de invitación tipo «ABCD-2345». rnd: () => [0,1) */
export function makeInviteCode(rnd = Math.random) {
  let s = '';
  for (let i = 0; i < 8; i++) s += CODE_CHARS[Math.floor(rnd() * CODE_CHARS.length)];
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

/** Normaliza lo que escribe el jugador («abcd 2345», «abcd2345»…) o devuelve null. */
export function normalizeCode(input) {
  const raw = String(input || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (raw.length !== 8 || [...raw].some((c) => !CODE_CHARS.includes(c))) return null;
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

/** Ajustes de un mundo en línea saneados. */
export function sanitizeWorldSettings(s = {}) {
  const max = Math.max(2, Math.min(NET.MAX_PLAYERS, Math.floor(Number(s.maxPlayers) || 8)));
  return { maxPlayers: max, build: BUILD_MODES[s.build] ? s.build : 'all' };
}

export function sanitizeName(name, fallback = 'Jugador') {
  const t = String(name || '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, NET.NAME_MAX);
  return t || fallback;
}

/** Limpia un mensaje de chat; null si queda vacío. */
export function sanitizeChat(text) {
  const t = String(text || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NET.CHAT_MAX);
  return t || null;
}

/**
 * Valida un movimiento del jugador.
 * prev: {x, y, t}  next: {x, y}  now: ms.  isBlocked(tx, ty) → bool.
 * Devuelve { ok, x, y }: si no es válido, la posición corregida (la anterior).
 */
export function validateMove(prev, next, now, isBlocked, size) {
  const x = Number(next.x);
  const y = Number(next.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { ok: false, x: prev.x, y: prev.y };
  if (x < 1 || y < 1 || x > size - 1 || y > size - 1) return { ok: false, x: prev.x, y: prev.y };
  const dt = Math.max(0.05, Math.min(2, (now - prev.t) / 1000));
  const dist = Math.hypot(x - prev.x, y - prev.y);
  if (dist > RUN_SPEED * NET.SPEED_SLACK * dt + 0.6) return { ok: false, x: prev.x, y: prev.y };
  // el centro del personaje no puede estar dentro de un obstáculo
  if (isBlocked(Math.floor(x), Math.floor(y))) return { ok: false, x: prev.x, y: prev.y };
  return { ok: true, x, y };
}

/** Viajes permitidos (autobús, taxi, cárcel, hospital, trabajo): sólo a casillas libres. */
export function validateTeleport(next, isBlocked, size) {
  const x = Number(next.x);
  const y = Number(next.y);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 1 || y < 1 || x > size - 1 || y > size - 1) return false;
  return !isBlocked(Math.floor(x), Math.floor(y));
}

/** Interacciones entre jugadores (con aceptación) y su efecto. */
export const PLAYER_SOCIAL = Object.freeze({
  wave: { label: 'Saludar', emote: 'wave', ask: false, social: 4, f: 1 },
  high_five: { label: 'Chocar los cinco', emote: 'wave', ask: true, social: 6, f: 2 },
  hug: { label: 'Abrazar', emote: 'talk', ask: true, social: 12, f: 3 },
  dance: { label: 'Bailar juntos', emote: 'dance', ask: true, social: 10, f: 2 },
  flirt: { label: 'Coquetear', emote: 'talk', ask: true, social: 8, r: 5 },
  kiss: { label: 'Besar', emote: 'talk', ask: true, social: 14, r: 7 },
});

export const PLAYER_RADIUS_NET = PLAYER_RADIUS;
