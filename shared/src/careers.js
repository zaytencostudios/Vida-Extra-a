/**
 * Trabajos y delincuencia (lógica pura, compartida por cliente y servidor).
 *
 * - Trabajos legales: turnos con horario, sueldo por hora y ascensos por turnos trabajados.
 * - Ladrón: carrera ilegal que sube de nivel con cada golpe exitoso.
 * - Policía: nivel de búsqueda (estrellas), condenas, multas y fianzas.
 *
 * El tiempo de juego se mide en «minutos absolutos»: día * 1440 + minutos del día.
 */

export const JOBS = Object.freeze({
  barista: {
    id: 'barista', title: 'Barista', place: 'cafe', start: 7, end: 14,
    levels: [
      { name: 'Barista en prácticas', pay: 45, shifts: 0 },
      { name: 'Barista', pay: 65, shifts: 3 },
      { name: 'Barista experto', pay: 90, shifts: 8 },
      { name: 'Encargado de cafetería', f: 'Encargada de cafetería', pay: 130, shifts: 15 },
    ],
  },
  panadero: {
    id: 'panadero', title: 'Panadero', f: 'Panadera', place: 'bakery', start: 5, end: 12,
    levels: [
      { name: 'Ayudante de panadería', pay: 45, shifts: 0 },
      { name: 'Panadero', f: 'Panadera', pay: 70, shifts: 3 },
      { name: 'Maestro panadero', f: 'Maestra panadera', pay: 100, shifts: 8 },
      { name: 'Dueño del obrador', f: 'Dueña del obrador', pay: 140, shifts: 15 },
    ],
  },
  cajero: {
    id: 'cajero', title: 'Cajero de supermercado', f: 'Cajera de supermercado', place: 'supermarket', start: 9, end: 17,
    levels: [
      { name: 'Reponedor', f: 'Reponedora', pay: 40, shifts: 0 },
      { name: 'Cajero', f: 'Cajera', pay: 60, shifts: 3 },
      { name: 'Jefe de sección', f: 'Jefa de sección', pay: 85, shifts: 8 },
      { name: 'Gerente de tienda', pay: 125, shifts: 15 },
    ],
  },
  dependiente: {
    id: 'dependiente', title: 'Dependiente de moda', f: 'Dependienta de moda', place: 'clothing', start: 10, end: 18,
    levels: [
      { name: 'Dependiente', f: 'Dependienta', pay: 45, shifts: 0 },
      { name: 'Asesor de imagen', f: 'Asesora de imagen', pay: 70, shifts: 3 },
      { name: 'Diseñador junior', f: 'Diseñadora junior', pay: 100, shifts: 8 },
      { name: 'Director creativo', f: 'Directora creativa', pay: 150, shifts: 15 },
    ],
  },
  cocinero: {
    id: 'cocinero', title: 'Cocinero', f: 'Cocinera', place: 'restaurant', start: 12, end: 20,
    levels: [
      { name: 'Lavaplatos', pay: 40, shifts: 0 },
      { name: 'Ayudante de cocina', pay: 65, shifts: 3 },
      { name: 'Cocinero', f: 'Cocinera', pay: 95, shifts: 8 },
      { name: 'Chef', pay: 145, shifts: 15 },
    ],
  },
  programador: {
    id: 'programador', title: 'Programador', f: 'Programadora', place: 'office', start: 9, end: 17,
    levels: [
      { name: 'Becario de TI', f: 'Becaria de TI', pay: 55, shifts: 0 },
      { name: 'Programador junior', f: 'Programadora junior', pay: 90, shifts: 3 },
      { name: 'Programador sénior', f: 'Programadora sénior', pay: 135, shifts: 8 },
      { name: 'Director de tecnología', f: 'Directora de tecnología', pay: 200, shifts: 15 },
    ],
  },
  banquero: {
    id: 'banquero', title: 'Empleado de banco', f: 'Empleada de banco', place: 'bank', start: 9, end: 16,
    levels: [
      { name: 'Cajero de ventanilla', f: 'Cajera de ventanilla', pay: 55, shifts: 0 },
      { name: 'Asesor financiero', f: 'Asesora financiera', pay: 90, shifts: 3 },
      { name: 'Gerente de sucursal', pay: 140, shifts: 8 },
      { name: 'Director del banco', f: 'Directora del banco', pay: 210, shifts: 15 },
    ],
  },
  profesor: {
    id: 'profesor', title: 'Profesor', f: 'Profesora', place: 'school', start: 8, end: 14,
    levels: [
      { name: 'Profesor sustituto', f: 'Profesora sustituta', pay: 55, shifts: 0 },
      { name: 'Profesor', f: 'Profesora', pay: 80, shifts: 3 },
      { name: 'Jefe de estudios', f: 'Jefa de estudios', pay: 110, shifts: 8 },
      { name: 'Director de la escuela', f: 'Directora de la escuela', pay: 150, shifts: 15 },
    ],
  },
  medico: {
    id: 'medico', title: 'Médico', f: 'Médica', place: 'hospital', start: 8, end: 18,
    levels: [
      { name: 'Enfermero en prácticas', f: 'Enfermera en prácticas', pay: 60, shifts: 0 },
      { name: 'Enfermero', f: 'Enfermera', pay: 95, shifts: 3 },
      { name: 'Médico residente', f: 'Médica residente', pay: 150, shifts: 8 },
      { name: 'Jefe de cirugía', f: 'Jefa de cirugía', pay: 230, shifts: 15 },
    ],
  },
  policia: {
    id: 'policia', title: 'Policía', place: 'police', start: 8, end: 16, police: true,
    levels: [
      { name: 'Cadete', pay: 50, shifts: 0 },
      { name: 'Agente', pay: 80, shifts: 3 },
      { name: 'Inspector', f: 'Inspectora', pay: 120, shifts: 8 },
      { name: 'Comisario', f: 'Comisaria', pay: 175, shifts: 15 },
    ],
  },
  ladron: {
    id: 'ladron', title: 'Ladrón', f: 'Ladrona', place: null, criminal: true,
    levels: [
      { name: 'Carterista', xp: 0 },
      { name: 'Ladrón de tiendas', f: 'Ladrona de tiendas', xp: 3 },
      { name: 'Atracador', f: 'Atracadora', xp: 8 },
      { name: 'Cerebro criminal', xp: 16 },
    ],
  },
});

export const JOB_IDS = Object.keys(JOBS);

/** Días que hay que esperar tras un arresto para poder entrar en la policía. */
export const POLICE_CLEAN_DAYS = 3;
export const MAX_WANTED = 5;
/** Recompensas por detener a un ladrón (vecino) en plena huida. */
export const CATCH_REWARD = { citizen: 100, police: 300 };

export function absMinutes(day, minutes) {
  return day * 1440 + minutes;
}

export function emptyCareer() {
  return { job: null, level: 0, shifts: 0, xp: 0, lastShiftDay: 0, earned: 0 };
}

export function emptyCrime() {
  return { arrests: 0, lastArrestDay: -99, cooldowns: {}, jail: null, heists: 0 };
}

/** Normaliza datos guardados (por si vienen de versiones antiguas o incompletas). */
export function normalizeCareer(c) {
  const out = { ...emptyCareer(), ...(c || {}) };
  if (out.job && !JOBS[out.job]) out.job = null;
  const max = out.job ? JOBS[out.job].levels.length - 1 : 0;
  out.level = Math.max(0, Math.min(max, out.level | 0));
  return out;
}

export function normalizeCrime(c) {
  const out = { ...emptyCrime(), ...(c || {}) };
  out.cooldowns = { ...(out.cooldowns || {}) };
  return out;
}

export function jobTitle(job, gender) {
  const J = JOBS[job];
  if (!J) return 'Sin empleo';
  return gender === 'mujer' && J.f ? J.f : J.title;
}

export function levelTitle(job, level, gender) {
  const L = JOBS[job]?.levels[level];
  if (!L) return '';
  return gender === 'mujer' && L.f ? L.f : L.name;
}

/** Nivel que corresponde al progreso (turnos para empleos, golpes para ladrones). */
export function levelForProgress(job, progress) {
  const J = JOBS[job];
  if (!J) return 0;
  const key = J.criminal ? 'xp' : 'shifts';
  let lv = 0;
  J.levels.forEach((L, i) => {
    if (progress >= L[key]) lv = i;
  });
  return lv;
}

/** Progreso que falta para el siguiente nivel (null si ya está en el máximo). */
export function nextLevelAt(job, level) {
  const J = JOBS[job];
  const L = J?.levels[level + 1];
  if (!L) return null;
  return J.criminal ? L.xp : L.shifts;
}

/** ¿Puede aceptar este trabajo? Devuelve null si sí, o el motivo. */
export function canTakeJob(job, crime, day) {
  const J = JOBS[job];
  if (!J) return 'Ese trabajo no existe.';
  if (J.police && crime && day - crime.lastArrestDay < POLICE_CLEAN_DAYS)
    return `La policía no contrata a gente arrestada hace menos de ${POLICE_CLEAN_DAYS} días.`;
  return null;
}

/**
 * ¿Puede empezar su turno ahora? hour = hora decimal del día.
 * Devuelve { ok, reason, hours } con las horas que quedan del turno.
 */
export function shiftStatus(career, day, hour) {
  const J = JOBS[career?.job];
  if (!J || J.criminal) return { ok: false, reason: 'No tienes un trabajo con horario.' };
  if (career.lastShiftDay === day) return { ok: false, reason: 'Ya trabajaste hoy. Vuelve mañana.' };
  if (hour < J.start - 0.5) return { ok: false, reason: `Tu turno empieza a las ${fmtHour(J.start)}.` };
  if (hour >= J.end - 0.5) return { ok: false, reason: `Tu turno terminó a las ${fmtHour(J.end)}. Vuelve mañana.` };
  return { ok: true, hours: J.end - Math.max(hour, J.start) };
}

export function fmtHour(h) {
  return `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
}

export function hourlyPay(job, level) {
  return JOBS[job]?.levels[level]?.pay || 0;
}

/** Sueldo de un turno según horas trabajadas (completar el turno da un 10 % extra). */
export function shiftPay(job, level, hoursWorked, completed) {
  const base = hourlyPay(job, level) * Math.max(0, hoursWorked);
  return Math.round(base * (completed ? 1.1 : 1));
}

/**
 * Aplica el final de un turno y devuelve { career, pay, promoted }.
 * Sólo cuenta para ascender si trabajó al menos la mitad del turno.
 */
export function finishShift(career, day, hoursWorked, completed) {
  const J = JOBS[career.job];
  const pay = shiftPay(career.job, career.level, hoursWorked, completed);
  const counts = hoursWorked >= (J.end - J.start) / 2;
  const shifts = career.shifts + (counts ? 1 : 0);
  const level = Math.max(career.level, levelForProgress(career.job, shifts));
  return {
    career: { ...career, shifts, level, lastShiftDay: day, earned: (career.earned || 0) + pay },
    pay,
    promoted: level > career.level,
  };
}

// ───────────── Delincuencia ─────────────

/** Lugares que se pueden asaltar: tipo de edificio → botín, estrellas y duración (s). */
export const ROBBERY_TARGETS = Object.freeze({
  bank: { label: 'banco', loot: [3500, 7000], stars: 4, alarmStars: 2, seconds: 12, cooldownDays: 3, minLevel: 1 },
  supermarket: { label: 'supermercado', loot: [500, 1100], stars: 2, seconds: 6, cooldownDays: 1, minLevel: 0 },
  market: { label: 'mercado', loot: [350, 800], stars: 2, seconds: 5, cooldownDays: 1, minLevel: 0 },
  pharmacy: { label: 'farmacia', loot: [400, 900], stars: 2, seconds: 5, cooldownDays: 1, minLevel: 0 },
  clothing: { label: 'tienda de ropa', loot: [450, 1000], stars: 2, seconds: 5, cooldownDays: 1, minLevel: 0 },
  cafe: { label: 'cafetería', loot: [200, 500], stars: 1, seconds: 4, cooldownDays: 1, minLevel: 0 },
  bakery: { label: 'panadería', loot: [150, 400], stars: 1, seconds: 4, cooldownDays: 1, minLevel: 0 },
  restaurant: { label: 'restaurante', loot: [300, 700], stars: 2, seconds: 5, cooldownDays: 1, minLevel: 0 },
});

/** ¿Se puede asaltar este edificio ahora? Devuelve null si sí, o el motivo. */
export function robberyBlocked(building, career, crime, day) {
  const T = ROBBERY_TARGETS[building.type];
  if (!T) return 'Aquí no hay nada que robar.';
  if (career?.job !== 'ladron') return 'Sólo los ladrones asaltan negocios.';
  if (career.level < T.minLevel) return `Necesitas ser ${levelTitle('ladron', T.minLevel)} para asaltar un ${T.label}.`;
  const until = crime?.cooldowns?.[building.id];
  if (until !== undefined && day < until) return 'Este lugar sigue en alerta. Vuelve otro día.';
  return null;
}

/** Botín de un asalto: crece un 25 % por nivel de ladrón. rnd ∈ [0,1). */
export function robberyLoot(type, level, rnd) {
  const T = ROBBERY_TARGETS[type];
  if (!T) return 0;
  const [a, b] = T.loot;
  return Math.round((a + (b - a) * rnd) * (1 + 0.25 * level));
}

/** Duración del asalto en segundos (los ladrones expertos van más rápido). */
export function robberySeconds(type, level) {
  const T = ROBBERY_TARGETS[type];
  return T ? Math.max(2.5, T.seconds * (1 - 0.1 * level)) : 0;
}

/** Probabilidad de robar una cartera sin que se den cuenta. */
export function pickpocketChance(level) {
  return Math.min(0.9, 0.6 + 0.08 * level);
}

export function pickpocketLoot(level, rnd) {
  return Math.round((20 + 130 * rnd) * (1 + 0.25 * level));
}

/** Horas de cárcel según las estrellas que tenía al ser arrestado. */
export function sentenceHours(stars) {
  return 2 + 3 * Math.max(1, Math.min(MAX_WANTED, stars));
}

/** Multa que se descuenta al ser arrestado (nunca más de lo que tiene). */
export function arrestFine(stars, money) {
  return Math.min(Math.max(0, money), 300 * Math.max(1, stars) * Math.max(1, stars));
}

/** Fianza para salir antes de la cárcel. */
export function bailFor(stars) {
  return 1200 * Math.max(1, Math.min(MAX_WANTED, stars));
}

/** Policías que persiguen al jugador según sus estrellas. */
export function chasersFor(stars) {
  return stars <= 0 ? 0 : Math.min(10, 1 + stars * 2);
}

/** Aplica un golpe exitoso a la carrera de ladrón. */
export function addHeist(career) {
  const xp = (career.xp || 0) + 1;
  const level = Math.max(career.level, levelForProgress('ladron', xp));
  return { career: { ...career, xp, level }, promoted: level > career.level };
}

/** Registra un arresto. Devuelve el nuevo estado de crimen. */
export function registerArrest(crime, day, stars, nowAbs) {
  return {
    ...crime,
    arrests: (crime.arrests || 0) + 1,
    lastArrestDay: day,
    jail: { stars, until: nowAbs + sentenceHours(stars) * 60 },
  };
}
