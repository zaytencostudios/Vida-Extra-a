/**
 * Relaciones (Fase 7): amistad (0–60, la de NpcSocial) + romance (0–100) y
 * estado de pareja. Interacciones con aceptación mutua: el vecino decide si
 * acepta según la relación, su personalidad y tu estado de ánimo.
 */

export const STATUSES = Object.freeze({
  none: { label: '' },
  novios: { label: 'Pareja', partner: true },
  prometidos: { label: 'Compromiso', f: 'Compromiso', partner: true },
  casados: { label: 'Matrimonio', partner: true },
});

export const FRIEND_LEVELS = [
  { min: 0, name: 'Desconocido', f: 'Desconocida' },
  { min: 5, name: 'Conocido', f: 'Conocida' },
  { min: 15, name: 'Amigo', f: 'Amiga' },
  { min: 30, name: 'Mejor amigo', f: 'Mejor amiga' },
];

/** Título de la relación tal como se muestra («Novio», «Esposa», «Amigo»…). */
export function relationTitle(friend, rel, gender) {
  const fem = gender === 'mujer';
  const s = rel?.s || 'none';
  if (s === 'casados') return fem ? 'Esposa' : 'Esposo';
  if (s === 'prometidos') return fem ? 'Prometida' : 'Prometido';
  if (s === 'novios') return fem ? 'Novia' : 'Novio';
  if ((rel?.r || 0) >= 30) return fem ? 'Ilusión' : 'Ilusión';
  let L = FRIEND_LEVELS[0];
  for (const lv of FRIEND_LEVELS) if (friend >= lv.min) L = lv;
  return fem ? L.f : L.name;
}

export function emptyRel() {
  return { r: 0, s: 'none', since: 0 };
}

export function normalizeRels(rels) {
  const out = {};
  for (const [id, v] of Object.entries(rels || {})) {
    if (!v || typeof v !== 'object') continue;
    out[id] = { r: Math.max(0, Math.min(100, Number(v.r) || 0)), s: STATUSES[v.s] ? v.s : 'none', since: v.since || 0, call: v.call || 0, gift: v.gift || 0 };
    // relaciones con otros jugadores (multijugador): amistad propia y nombre
    if (id.startsWith('pl:')) Object.assign(out[id], { f: Math.max(0, Math.min(60, Number(v.f) || 0)), name: String(v.name || '').slice(0, 40) });
    // hijos con un vecino (pareja casada)
    if (Array.isArray(v.kids)) out[id].kids = v.kids.slice(0, 4).filter((k) => k && k.id).map((k) => ({ id: String(k.id), seed: Number(k.seed) || 1, name: String(k.name || ''), first: String(k.first || ''), gender: k.gender === 'mujer' ? 'mujer' : 'hombre', born: Number(k.born) || 0 }));
    if (v.seen) out[id].seen = v.seen;
  }
  return out;
}

/** Id del vecino con el que el jugador tiene pareja (o null). */
export function partnerOf(rels) {
  for (const [id, v] of Object.entries(rels || {})) if (STATUSES[v.s]?.partner) return id;
  return null;
}

// ───────────── Interacciones ─────────────

/**
 * kind: 'friend' | 'romance'.  minF/minR: relación mínima recomendada.
 * gainF/gainR: puntos si acepta.  loseF/loseR: puntos que se pierden si rechaza.
 * social: cuánto llena tu necesidad social si acepta.
 */
export const INTERACTIONS = Object.freeze({
  high_five: { label: 'Chocar los cinco', kind: 'friend', minF: 3, minR: 0, base: 0.85, gainF: 2, gainR: 0, loseF: 1, social: 6, emote: 'wave', yes: ['¡Choca esos cinco!', '¡Eso!'], no: ['Mmm… mejor no.', 'Ahora no, gracias.'] },
  hug: { label: 'Abrazar', kind: 'friend', minF: 12, minR: 0, base: 0.8, gainF: 3, gainR: 1, loseF: 3, social: 12, emote: 'talk', yes: ['¡Qué buen abrazo!', '¡Un abrazo!'], no: ['¡Uy! No me gustan mucho los abrazos.', 'Prefiero que no.'] },
  flirt: { label: 'Coquetear', kind: 'romance', minF: 3, minR: 0, base: 0.6, gainF: 1, gainR: 6, loseF: 1, loseR: 2, social: 8, emote: 'talk', yes: ['Jiji… ¿me estás coqueteando?', '¡Qué cosas dices!'], no: ['Eh… solo somos amigos.', 'No estoy interesado, perdona.', 'No estoy interesada, perdona.'] },
  hold_hands: { label: 'Tomar de la mano', kind: 'romance', minF: 8, minR: 25, base: 0.75, gainF: 1, gainR: 5, loseR: 4, social: 10, emote: 'talk', yes: ['*te toma de la mano*', 'Me gusta estar así.'], no: ['¡Oye! Vamos más despacio.', 'Todavía no…'] },
  kiss: { label: 'Besar', kind: 'romance', minF: 12, minR: 45, base: 0.72, gainF: 1, gainR: 7, loseF: 2, loseR: 6, social: 14, emote: 'talk', yes: ['*beso*', '❤'], no: ['¡Eh! ¿Qué haces?', 'No, por favor.'] },
});

/**
 * Probabilidad de que el vecino acepte.
 * ctx: { f, rel, personality, playerMoodBonus, partnerElsewhere, late }
 */
export function acceptChance(id, ctx) {
  const A = INTERACTIONS[id] || INVITES[id];
  if (!A) return 0;
  const f = ctx.f || 0;
  const r = ctx.rel?.r || 0;
  const partner = STATUSES[ctx.rel?.s]?.partner;
  let p = A.base;
  if (f < (A.minF || 0)) p -= ((A.minF || 0) - f) * 0.05;
  if (r < (A.minR || 0)) p -= ((A.minR || 0) - r) * 0.025;
  const pers = ctx.personality;
  if (A.kind === 'romance') {
    if (pers === 'romantico') p += 0.15;
    if (pers === 'timido') p -= 0.1;
    if (pers === 'grunon') p -= 0.15;
    if (partner) p += 0.4;
    if (ctx.partnerElsewhere) p -= 0.12;
  } else {
    if (pers === 'alegre') p += 0.1;
    if (pers === 'grunon') p -= 0.12;
    if (pers === 'timido' && id === 'hug') p -= 0.1;
    if (partner) p += 0.2;
  }
  if (ctx.late) p -= 0.35;
  p += ctx.playerMoodBonus || 0;
  return Math.max(0.03, Math.min(0.97, p));
}

/** Resultado de una interacción: { ok, df, dr, social, line }. rnd y pickRnd ∈ [0,1). */
export function resolveInteraction(id, ctx, rnd, pickRnd = 0) {
  const A = INTERACTIONS[id];
  const ok = rnd < acceptChance(id, ctx);
  const lines = ok ? A.yes : A.no;
  return {
    ok,
    df: ok ? A.gainF : -(A.loseF || 0),
    dr: ok ? A.gainR : -(A.loseR || 0),
    social: ok ? A.social : 0,
    line: lines[Math.floor(pickRnd * lines.length) % lines.length],
  };
}

// ───────────── Pasos de pareja ─────────────

export const MILESTONES = Object.freeze({
  ask_out: { label: 'Pedirle que sea tu pareja', from: 'none', to: 'novios', minF: 15, minR: 40, base: 0.7, yes: '¡Sí! Me encantaría ser tu pareja.', no: 'Me caes muy bien, pero… todavía no.' },
  propose: { label: 'Pedirle matrimonio', from: 'novios', to: 'prometidos', minF: 30, minR: 75, base: 0.75, needs: 'anillo', yes: '¡¡Sí, quiero!! ❤', no: 'Es demasiado pronto… necesito tiempo.' },
  marry: { label: 'Celebrar la boda', from: 'prometidos', to: 'casados', minF: 30, minR: 75, base: 0.97, cost: 2000, yes: '¡Es el mejor día de mi vida!', no: 'Quizás otro día…' },
  break_up: { label: 'Terminar la relación', from: '*', to: 'none', base: 1, yes: 'Está bien… Cuídate.', no: '' },
});

/** ¿Está disponible ese paso? Devuelve null si sí o el motivo si no. */
export function milestoneBlocked(id, ctx) {
  const M = MILESTONES[id];
  const s = ctx.rel?.s || 'none';
  if (M.from === '*') return s === 'none' ? 'No tenéis una relación.' : null;
  if (s !== M.from) return 'No es el momento.';
  if (id === 'ask_out' && ctx.otherPartner) return 'Ya tienes pareja.';
  if (M.needs && !ctx.hasItem?.(M.needs)) return 'Necesitas un anillo de compromiso (centro comercial).';
  if (M.cost && (ctx.money || 0) < M.cost) return `La boda cuesta § ${M.cost.toLocaleString('es')}.`;
  return null;
}

export function milestoneChance(id, ctx) {
  const M = MILESTONES[id];
  if (id === 'break_up') return 1;
  const f = ctx.f || 0;
  const r = ctx.rel?.r || 0;
  let p = M.base;
  if (f < M.minF) p -= (M.minF - f) * 0.04;
  if (r < M.minR) p -= (M.minR - r) * 0.03;
  if (ctx.personality === 'romantico') p += 0.1;
  p += ctx.playerMoodBonus || 0;
  return Math.max(0.03, Math.min(0.98, p));
}

// ───────────── Actividades juntos ─────────────

/**
 * Invitaciones: el vecino te acompaña y, si hay `venue`, al llegar a la puerta
 * de ese tipo de edificio podéis hacer la actividad juntos.
 */
export const INVITES = Object.freeze({
  pasear: { label: 'Dar un paseo', kind: 'friend', minF: 5, base: 0.8, venue: null, minutes: 0, cost: 0, effects: {}, gainF: 2 },
  cafe: { label: 'Tomar un café', kind: 'friend', minF: 5, base: 0.78, venue: 'cafe', minutes: 45, cost: 60, effects: { thirst: 25, energy: 12, social: 35, fun: 10 }, gainF: 5, gainR: 2 },
  comer: { label: 'Ir a comer', kind: 'friend', minF: 8, base: 0.75, venue: 'restaurant', minutes: 60, cost: 220, effects: { hunger: 70, thirst: 20, social: 35, fun: 10 }, gainF: 6, gainR: 3 },
  cine: { label: 'Ir al cine', kind: 'friend', minF: 10, base: 0.72, venue: 'cinema', minutes: 120, cost: 180, effects: { fun: 65, social: 25 }, gainF: 6, gainR: 4 },
  gimnasio: { label: 'Entrenar juntos', kind: 'friend', minF: 8, base: 0.65, venue: 'gym', minutes: 60, cost: 80, effects: { health: 12, fun: 18, social: 20, energy: -20, hygiene: -25 }, gainF: 5 },
  cita: { label: 'Tener una cita', kind: 'romance', minF: 10, minR: 30, base: 0.7, venue: 'restaurant', minutes: 90, cost: 300, effects: { hunger: 70, fun: 25, social: 45 }, gainF: 3, gainR: 10 },
});

/** Sitios donde vale una invitación (la cita puede ser en restaurante, café o cine). */
export function inviteVenues(id) {
  if (id === 'cita') return ['restaurant', 'cafe', 'cinema'];
  const v = INVITES[id]?.venue;
  return v ? [v] : [];
}

/** Puntos de un regalo (romance sólo si el regalo es romántico y hay interés). */
export function giftPoints(item, rel) {
  if (!item?.gift) return { df: 0, dr: 0 };
  const dr = item.romantic && ((rel?.r || 0) >= 15 || STATUSES[rel?.s]?.partner) ? Math.round(item.gift * 0.8) : 0;
  return { df: item.gift, dr };
}
