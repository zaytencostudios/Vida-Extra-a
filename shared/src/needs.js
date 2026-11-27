/**
 * Necesidades del personaje (Fase 5). Cada necesidad va de 0 (desesperado) a
 * 100 (satisfecho) y baja con el tiempo de juego. Lógica pura y determinista.
 */

export const NEEDS = Object.freeze([
  { id: 'hunger', label: 'Hambre', decay: 5.5, color: '#f4a261' },
  { id: 'thirst', label: 'Sed', decay: 7.5, color: '#4fb3d9' },
  { id: 'energy', label: 'Energía', decay: 4.2, color: '#f2c94c' },
  { id: 'hygiene', label: 'Higiene', decay: 3.4, color: '#7fd1c7' },
  { id: 'fun', label: 'Diversión', decay: 4, color: '#c084fc' },
  { id: 'social', label: 'Social', decay: 3, color: '#ff8fab' },
  { id: 'bladder', label: 'Baño', decay: 6.5, color: '#a3c4f3' },
  { id: 'health', label: 'Salud', decay: 0, color: '#7bd88f' },
]);

export const NEED_IDS = NEEDS.map((n) => n.id);
export const NEED_BY_ID = Object.fromEntries(NEEDS.map((n) => [n.id, n]));

export function freshNeeds() {
  return { hunger: 85, thirst: 85, energy: 90, hygiene: 90, fun: 75, social: 70, bladder: 90, health: 100 };
}

export function normalizeNeeds(n) {
  const out = freshNeeds();
  if (n) for (const k of NEED_IDS) if (typeof n[k] === 'number' && Number.isFinite(n[k])) out[k] = clamp(n[k]);
  return out;
}

const clamp = (v) => Math.max(0, Math.min(100, v));

/**
 * Multiplicadores de desgaste según lo que hace el personaje.
 * mode: 'idle' | 'walk' | 'run' | 'sit' | 'sleep' | 'work' | 'social'
 */
export const MODE_MODS = Object.freeze({
  idle: {},
  walk: { energy: 1.1, thirst: 1.05 },
  run: { energy: 2.2, thirst: 1.6, hygiene: 1.5, hunger: 1.2 },
  sit: { energy: 0.5 },
  sleep: { energy: 0, hunger: 0.45, thirst: 0.45, bladder: 0.4, fun: 0.2, social: 0.3 },
  work: { energy: 1.4, fun: 1.4, hygiene: 1.2 },
  social: { social: -1.8, fun: 0.6 },
  jail: { fun: 1.8, social: 1.4, hygiene: 1.3 },
});

/**
 * Avanza las necesidades `hours` horas de juego.
 * Devuelve { needs, events } donde events puede incluir:
 *  'faint' (energía a 0), 'accident' (vejiga a 0), 'collapse' (salud a 0).
 */
export function tickNeeds(needs, hours, mode = 'idle') {
  const mods = MODE_MODS[mode] || {};
  const n = { ...needs };
  const before = { ...needs };
  for (const def of NEEDS) {
    if (def.id === 'health') continue;
    const m = mods[def.id] ?? 1;
    n[def.id] = clamp(n[def.id] - def.decay * m * hours);
  }
  if (mode === 'sit') n.energy = clamp(n.energy + 3 * hours);
  // salud: baja con hambre, sed o agotamiento extremos y se recupera si todo va bien
  let dh = 0;
  if (n.hunger <= 0) dh -= 6;
  if (n.thirst <= 0) dh -= 9;
  if (n.energy <= 0) dh -= 3;
  if (n.hygiene < 8) dh -= 1.5;
  if (dh === 0 && NEED_IDS.every((k) => k === 'health' || n[k] > 45)) dh = 1.5;
  n.health = clamp(n.health + dh * hours);
  const events = [];
  if (before.energy > 0 && n.energy <= 0 && mode !== 'sleep') events.push('faint');
  if (before.bladder > 0 && n.bladder <= 0) events.push('accident');
  if (before.health > 0 && n.health <= 0) events.push('collapse');
  return { needs: n, events };
}

/** Aplica efectos ({need: delta}) sin salirse de 0..100. */
export function applyEffects(needs, effects, k = 1) {
  const n = { ...needs };
  for (const [key, d] of Object.entries(effects || {})) if (key in n) n[key] = clamp(n[key] + d * k);
  return n;
}

export const MOODS = Object.freeze({
  radiante: { label: 'Radiante', tone: 'great', bonus: 0.15 },
  feliz: { label: 'Feliz', tone: 'good', bonus: 0.1 },
  bien: { label: 'Bien', tone: 'ok', bonus: 0 },
  hambriento: { label: 'Hambriento', f: 'Hambrienta', tone: 'bad', bonus: -0.1, need: 'hunger' },
  sediento: { label: 'Sediento', f: 'Sedienta', tone: 'bad', bonus: -0.1, need: 'thirst' },
  agotado: { label: 'Agotado', f: 'Agotada', tone: 'bad', bonus: -0.15, need: 'energy' },
  sucio: { label: 'Incómodo (sucio)', f: 'Incómoda (sucia)', tone: 'bad', bonus: -0.1, need: 'hygiene' },
  aburrido: { label: 'Aburrido', f: 'Aburrida', tone: 'bad', bonus: -0.05, need: 'fun' },
  solo: { label: 'Solo', f: 'Sola', tone: 'bad', bonus: -0.05, need: 'social' },
  urgido: { label: 'Necesita ir al baño', tone: 'bad', bonus: -0.1, need: 'bladder' },
  enfermo: { label: 'Enfermo', f: 'Enferma', tone: 'bad', bonus: -0.2, need: 'health' },
});

const MOOD_FOR_NEED = { hunger: 'hambriento', thirst: 'sediento', energy: 'agotado', hygiene: 'sucio', fun: 'aburrido', social: 'solo', bladder: 'urgido', health: 'enfermo' };

/** Estado de ánimo a partir de las necesidades. */
export function moodFor(needs) {
  if (needs.health < 30) return 'enfermo';
  let worst = null;
  let wv = 100;
  for (const k of NEED_IDS) {
    if (needs[k] < wv) {
      wv = needs[k];
      worst = k;
    }
  }
  if (wv < 20) return MOOD_FOR_NEED[worst];
  const avg = NEED_IDS.reduce((s, k) => s + needs[k], 0) / NEED_IDS.length;
  if (avg >= 80 && wv >= 55) return 'radiante';
  if (avg >= 62 && wv >= 35) return 'feliz';
  if (wv < 30) return MOOD_FOR_NEED[worst];
  return 'bien';
}

export function moodLabel(id, gender) {
  const m = MOODS[id];
  if (!m) return '';
  return gender === 'mujer' && m.f ? m.f : m.label;
}

/** Multiplicador de velocidad al caminar según la energía. */
export function speedFactor(needs) {
  if (needs.energy < 8) return 0.7;
  if (needs.energy < 20) return 0.85;
  return 1;
}

// ───────────── Actividades ─────────────

/**
 * Actividades que llenan necesidades. `minutes` = duración en minutos de juego,
 * `effects` = cambio total al completarla, `cost` = precio (§).
 * `untilFull`: dura lo necesario para llenar esa necesidad (hasta maxMinutes).
 * `rate` = minutos de juego por segundo real mientras dura (el tiempo se acelera).
 */
export const ACTIVITIES = Object.freeze({
  sleep: { label: 'Dormir', verb: 'Durmiendo', untilFull: 'energy', perHour: { energy: 12.5 }, maxMinutes: 600, minMinutes: 60, mode: 'sleep', rate: 150 },
  nap: { label: 'Echar una siesta', verb: 'Echando una siesta', minutes: 90, effects: { energy: 22, fun: 3 }, mode: 'sleep', rate: 60 },
  shower: { label: 'Ducharse', verb: 'Duchándote', minutes: 20, effects: { hygiene: 100, energy: 4 }, rate: 20 },
  bath: { label: 'Darse un baño de tina', verb: 'En la tina', minutes: 45, effects: { hygiene: 100, fun: 18, energy: 6 }, rate: 30 },
  toilet: { label: 'Usar el baño', verb: 'En el baño', minutes: 6, effects: { bladder: 100 }, rate: 12 },
  wash: { label: 'Lavarse las manos y la cara', verb: 'Lavándote', minutes: 4, effects: { hygiene: 18 }, rate: 10 },
  drink_water: { label: 'Beber agua', verb: 'Bebiendo agua', minutes: 3, effects: { thirst: 40, bladder: -6 }, rate: 10 },
  fridge_snack: { label: 'Prepararse un bocadillo', verb: 'Preparando un bocadillo', minutes: 12, effects: { hunger: 32, thirst: 8 }, cost: 12, rate: 15 },
  cook: { label: 'Cocinar una comida casera', verb: 'Cocinando', minutes: 45, effects: { hunger: 72, fun: 6, health: 2 }, cost: 25, rate: 25 },
  grill: { label: 'Hacer una carne asada', verb: 'Asando', minutes: 60, effects: { hunger: 70, fun: 22 }, cost: 40, rate: 25 },
  tv: { label: 'Ver la tele', verb: 'Viendo la tele', minutes: 60, effects: { fun: 40, energy: 4 }, rate: 30 },
  computer: { label: 'Jugar en la computadora', verb: 'Jugando', minutes: 60, effects: { fun: 48, energy: -4 }, rate: 30 },
  read: { label: 'Leer un libro', verb: 'Leyendo', minutes: 45, effects: { fun: 28 }, rate: 25 },
  exercise: { label: 'Hacer ejercicio', verb: 'Entrenando', minutes: 60, effects: { health: 14, fun: 16, energy: -22, hygiene: -30, thirst: -15 }, cost: 40, rate: 30 },
  doctor: { label: 'Consulta médica', verb: 'En consulta', minutes: 60, effects: { health: 100 }, cost: 250, rate: 30 },
  cinema: { label: 'Ver una película', verb: 'En el cine', minutes: 120, effects: { fun: 70, social: 8 }, cost: 90, rate: 40 },
  hotel: { label: 'Dormir en el hotel', verb: 'Durmiendo en el hotel', untilFull: 'energy', perHour: { energy: 14, hygiene: 4 }, maxMinutes: 600, minMinutes: 60, mode: 'sleep', cost: 300, rate: 150 },
  restroom: { label: 'Usar el baño del local', verb: 'En el baño', minutes: 6, effects: { bladder: 100, hygiene: 4 }, rate: 12 },
  fountain: { label: 'Beber de la fuente', verb: 'Bebiendo', minutes: 2, effects: { thirst: 35 }, rate: 8 },
  playground: { label: 'Jugar en el parque', verb: 'Jugando', minutes: 30, effects: { fun: 26, energy: -6 }, rate: 15 },
  basketball: { label: 'Echar unas canastas', verb: 'Jugando básquet', minutes: 40, effects: { fun: 30, health: 5, energy: -14, hygiene: -18 }, rate: 20 },
  library: { label: 'Leer en la biblioteca', verb: 'Leyendo', minutes: 60, effects: { fun: 30, social: 4 }, rate: 25 },
  eat_out: { label: 'Comer aquí', verb: 'Comiendo', minutes: 40, effects: {}, rate: 20 },
});

/** Duración (minutos de juego) de una actividad dadas las necesidades actuales. */
export function activityMinutes(id, needs) {
  const A = ACTIVITIES[id];
  if (!A) return 0;
  if (!A.untilFull) return A.minutes;
  const per = A.perHour[A.untilFull];
  const need = Math.max(0, 100 - (needs?.[A.untilFull] ?? 0));
  return Math.round(Math.max(A.minMinutes, Math.min(A.maxMinutes, (need / per) * 60)));
}

/** Efectos de la actividad tras `minutesDone` minutos (proporcional si se interrumpe). */
export function activityEffects(id, needs, minutesDone) {
  const A = ACTIVITIES[id];
  if (!A) return {};
  if (A.untilFull) {
    const h = minutesDone / 60;
    return Object.fromEntries(Object.entries(A.perHour).map(([k, v]) => [k, v * h]));
  }
  const total = activityMinutes(id, needs);
  const k = total > 0 ? Math.min(1, minutesDone / total) : 1;
  return Object.fromEntries(Object.entries(A.effects).map(([key, v]) => [key, v * k]));
}

/** Qué actividades ofrece cada mueble (ids de building.js FURNITURE). */
export const FURNITURE_ACTIVITIES = Object.freeze({
  bed_single: ['sleep', 'nap'],
  bed_double: ['sleep', 'nap'],
  sofa: ['nap'],
  armchair: ['read', 'nap'],
  lounger: ['nap'],
  counter: ['fridge_snack', 'cook'],
  dining_table: ['fridge_snack'],
  wardrobe: [], // cambiarse de ropa (lo añade el cliente)
  shower: ['shower'],
  bathtub: ['bath', 'shower'],
  toilet: ['toilet'],
  washbasin: ['wash', 'drink_water'],
  kitchen_sink: ['drink_water', 'wash'],
  fridge: ['fridge_snack', 'drink_water'],
  stove: ['cook'],
  grill: ['grill'],
  tv: ['tv'],
  desk: ['computer'],
  bookshelf: ['read'],
});

/** Actividades en la ciudad: por tipo de edificio (en la puerta) o de objeto urbano. */
export const PLACE_ACTIVITIES = Object.freeze({
  gym: ['exercise'],
  hospital: ['doctor'],
  cinema: ['cinema'],
  hotel: ['hotel'],
  library: ['library'],
  cafe: ['restroom'],
  restaurant: ['restroom'],
  mall: ['restroom'],
});

export const PROP_ACTIVITIES = Object.freeze({
  fountain: ['fountain'],
  swings: ['playground'],
  slide: ['playground'],
  hoop: ['basketball'],
});
