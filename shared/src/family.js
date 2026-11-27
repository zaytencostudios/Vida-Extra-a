/**
 * Familias: parejas entre jugadores (en línea) o con un vecino, y sus hijos.
 * Los hijos nacen como bebés y crecen con los días de juego.
 */
import { Random } from './rng.js';

export const MAX_CHILDREN = 4;
const NAMES_F = ['Sofía', 'Valentina', 'Regina', 'Camila', 'Luna', 'Emma', 'Mía', 'Julia', 'Renata', 'Abril', 'Paula', 'Victoria'];
const NAMES_M = ['Mateo', 'Santiago', 'Leo', 'Hugo', 'Emiliano', 'Lucas', 'Diego', 'Bruno', 'Gael', 'Thiago', 'Nico', 'Daniel'];

/** Crea un hijo (determinista para una semilla). */
export function makeChild(seed, day, surname = '') {
  const r = new Random(seed * 131 + 17);
  const gender = r.chance(0.5) ? 'mujer' : 'hombre';
  const first = r.pick(gender === 'mujer' ? NAMES_F : NAMES_M);
  return { id: 'ch' + seed, seed, name: surname ? `${first} ${surname}` : first, first, gender, born: day };
}

/** Etapa según los días de juego desde que nació. */
export function childStage(child, day) {
  const age = Math.max(0, day - (child.born || day));
  if (age < 3) return { id: 'bebe', label: child.gender === 'mujer' ? 'Bebé (niña)' : 'Bebé (niño)', scale: 0.55, age };
  if (age < 10) return { id: 'nino', label: child.gender === 'mujer' ? 'Niña' : 'Niño', scale: 0.72, age };
  return { id: 'joven', label: child.gender === 'mujer' ? 'Adolescente (chica)' : 'Adolescente (chico)', scale: 0.86, age };
}

/** Pasos de pareja entre jugadores: estado necesario → estado nuevo. */
export const COUPLE_STEPS = Object.freeze({
  ask_out: { label: 'Pedirle que sea tu pareja', from: 'none', to: 'novios', minR: 20 },
  propose: { label: 'Pedirle matrimonio', from: 'novios', to: 'prometidos', needs: 'anillo' },
  marry: { label: 'Celebrar la boda', from: 'prometidos', to: 'casados', cost: 2000 },
  baby: { label: 'Tener un bebé', from: 'casados', to: 'casados' },
  break_up: { label: 'Terminar la relación', from: '*', to: 'none' },
});

export const coupleKey = (a, b) => [a, b].sort().join('|');

/** Pareja (registro) de un jugador en el mapa de parejas, o null. */
export function coupleOf(couples, uid) {
  for (const c of Object.values(couples || {})) if (c.s !== 'none' && (c.a === uid || c.b === uid)) return c;
  return null;
}

/**
 * ¿Se puede dar ese paso entre `from` y `to`? Devuelve null si sí o el motivo.
 * couples: { key: { a, b, s, since, children } }
 */
export function coupleStepBlocked(couples, from, to, kind, day) {
  const S = COUPLE_STEPS[kind];
  if (!S) return 'No disponible.';
  if (from === to) return 'No contigo mismo.';
  const c = couples?.[coupleKey(from, to)];
  const status = c?.s || 'none';
  if (S.from === '*') return status === 'none' ? 'No tenéis una relación.' : null;
  if (status !== S.from) {
    if (S.from === 'none') return 'Ya sois pareja.';
    return { novios: 'Primero tenéis que ser pareja.', prometidos: 'Primero tenéis que prometeros.', casados: 'Primero tenéis que casaros.' }[S.from];
  }
  if (kind === 'ask_out') {
    if (coupleOf(couples, from)) return 'Ya tienes pareja.';
    if (coupleOf(couples, to)) return 'Esa persona ya tiene pareja.';
  }
  if (kind === 'baby') {
    if ((c.children || []).length >= MAX_CHILDREN) return `Ya tenéis ${MAX_CHILDREN} hijos.`;
    const last = (c.children || []).reduce((m, ch) => Math.max(m, ch.born || 0), -99);
    if (day !== undefined && day - last < 2) return 'Esperad unos días para tener otro bebé.';
  }
  return null;
}

/** Aplica un paso aceptado. Devuelve las parejas nuevas (no modifica las anteriores). */
export function applyCoupleStep(couples, from, to, kind, day, seed) {
  const out = { ...(couples || {}) };
  const key = coupleKey(from, to);
  const prev = out[key] || { a: [from, to].sort()[0], b: [from, to].sort()[1], s: 'none', since: day, children: [] };
  const S = COUPLE_STEPS[kind];
  const next = { ...prev, children: [...(prev.children || [])] };
  if (kind === 'baby') next.children.push(makeChild(seed, day));
  else {
    next.s = S.to;
    next.since = day;
  }
  out[key] = next;
  return out;
}
