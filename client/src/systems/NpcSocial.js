import { Random } from '@vida/shared';

/**
 * Vida social de los vecinos: perfil (oficio, personalidad, gustos), diálogos
 * generados según contexto (hora, clima, barrio) y nivel de amistad.
 * El sistema de relaciones completo (pareja, familia…) llega en la fase 7.
 */

export const PERSONALITIES = {
  alegre: { label: 'Alegre', joke: 3, chat: 2 },
  timido: { label: 'Tímido', joke: 1, chat: 2 },
  grunon: { label: 'Gruñón', joke: -1, chat: 1 },
  curioso: { label: 'Curioso', joke: 2, chat: 3 },
  romantico: { label: 'Soñador', joke: 2, chat: 2 },
  deportista: { label: 'Deportista', joke: 2, chat: 2 },
};

const JOBS = [
  { job: 'Programador', f: 'Programadora', place: 'office', hobby: 'los videojuegos' },
  { job: 'Médico', f: 'Médica', place: 'hospital', hobby: 'correr por el parque' },
  { job: 'Cocinero', f: 'Cocinera', place: 'restaurant', hobby: 'probar recetas nuevas' },
  { job: 'Policía', f: 'Policía', place: null, hobby: 'las novelas de misterio' },
  { job: 'Vendedor', f: 'Vendedora', place: 'supermarket', hobby: 'las ofertas' },
  { job: 'Arquitecto', f: 'Arquitecta', place: 'office', hobby: 'dibujar edificios' },
  { job: 'Barista', f: 'Barista', place: 'cafe', hobby: 'el café de especialidad' },
  { job: 'Profesor', f: 'Profesora', place: 'school', hobby: 'leer' },
  { job: 'Entrenador', f: 'Entrenadora', place: 'gym', hobby: 'el fútbol' },
  { job: 'Estudiante', f: 'Estudiante', place: 'school', hobby: 'la música' },
  { job: 'Panadero', f: 'Panadera', place: 'bakery', hobby: 'madrugar' },
  { job: 'Diseñador de moda', f: 'Diseñadora de moda', place: 'clothing', hobby: 'la ropa vintage' },
  { job: 'Jubilado', f: 'Jubilada', place: null, hobby: 'dar de comer a las palomas' },
  { job: 'Empresario', f: 'Empresaria', place: 'office', hobby: 'los negocios' },
  { job: 'Taquillero', f: 'Taquillera', place: 'cinema', hobby: 'el cine clásico' },
];

export const LEVELS = [
  { min: 0, name: 'Desconocido', f: 'Desconocida' },
  { min: 5, name: 'Conocido', f: 'Conocida' },
  { min: 15, name: 'Amigo', f: 'Amiga' },
  { min: 30, name: 'Mejor amigo', f: 'Mejor amiga' },
];

export function levelFor(points) {
  let lv = 0;
  for (let i = 0; i < LEVELS.length; i++) if (points >= LEVELS[i].min) lv = i;
  return lv;
}

export function levelName(points, gender) {
  const L = LEVELS[levelFor(points)];
  return gender === 'mujer' ? L.f : L.name;
}

/** Perfil estable de un vecino a partir de su índice y apariencia. */
const NAMES_F = ['Lucía', 'Sofía', 'Valeria', 'Camila', 'Renata', 'Ximena', 'Daniela', 'Paula', 'Elena', 'Marina', 'Regina', 'Fernanda', 'Mariana', 'Andrea', 'Natalia', 'Gabriela', 'Isabela', 'Victoria', 'Ana', 'Julia', 'Carla', 'Paola', 'Lorena', 'Alma', 'Rosa', 'Teresa', 'Inés', 'Abril', 'Luna', 'Emilia'];
const NAMES_M = ['Mateo', 'Diego', 'Santiago', 'Emilio', 'Andrés', 'Tomás', 'Iker', 'Bruno', 'Leo', 'Hugo', 'Sebastián', 'Nicolás', 'Gael', 'Rodrigo', 'Joaquín', 'Pablo', 'Adrián', 'Luis', 'Carlos', 'Javier', 'Raúl', 'Óscar', 'Ernesto', 'Ramón', 'Manuel', 'Arturo', 'Iván', 'Daniel', 'Marco', 'Alonso'];
const SURNAMES = ['García', 'López', 'Martínez', 'Hernández', 'Torres', 'Ramírez', 'Flores', 'Navarro', 'Castillo', 'Ortega', 'Vargas', 'Mendoza', 'Rojas', 'Silva', 'Cruz', 'Morales', 'Reyes', 'Gutiérrez', 'Jiménez', 'Ruiz', 'Díaz', 'Aguilar', 'Medina', 'Castro', 'Romero', 'Herrera', 'Delgado', 'Vega', 'Campos', 'Ríos', 'Salazar', 'Domínguez', 'Fuentes', 'Peña', 'Ibarra', 'Luna'];
const usedNames = new Set();

/** Nombre propio y único para el vecino número `index`. */
function uniqueName(index, gender) {
  const r = new Random(index * 977 + 31);
  for (let tries = 0; tries < 50; tries++) {
    const first = r.pick(gender === 'mujer' ? NAMES_F : NAMES_M);
    const last = r.pick(SURNAMES);
    if (!usedNames.has(first + last)) {
      usedNames.add(first + last);
      return { first, last };
    }
  }
  return { first: gender === 'mujer' ? 'Ana' : 'Luis', last: `${r.pick(SURNAMES)} ${index}` };
}

export function makeProfile(index, appearance, districts) {
  const r = new Random(index * 131 + 7);
  if (index === 0) usedNames.clear();
  const nm = uniqueName(index, appearance.gender);
  appearance = { ...appearance, firstName: nm.first, lastName: nm.last };
  const j = r.pick(JOBS);
  const fem = appearance.gender === 'mujer';
  const pers = r.pick(Object.keys(PERSONALITIES));
  return {
    id: 'npc' + index,
    name: `${appearance.firstName} ${appearance.lastName}`,
    first: appearance.firstName,
    gender: appearance.gender,
    job: fem ? j.f : j.job,
    workplace: j.place,
    hobby: j.hobby,
    personality: pers,
    home: districts.length ? r.pick(districts.filter((d) => d.kind === 'residencial')).name : 'Villa Aurora',
    age: r.int(18, 72),
  };
}

function greetingFor(hour) {
  if (hour < 6) return 'Buenas noches';
  if (hour < 12.5) return 'Buenos días';
  if (hour < 20) return 'Buenas tardes';
  return 'Buenas noches';
}

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/** Frases de saludo según personalidad y amistad. */
export function greetLine(p, ctx, points) {
  const g = greetingFor(ctx.hour);
  const lv = levelFor(points);
  const name = ctx.playerName || 'vecino';
  if (lv >= 2)
    return pick([`¡${name}! ${g}, qué alegría verte.`, `¡Hola, ${name}! Justo pensaba en ti.`, `${g}, ${name}. ¿Cómo va todo?`]);
  switch (p.personality) {
    case 'timido':
      return pick([`Ah… ${g.toLowerCase()}. Me llamo ${p.first}.`, `H-hola… soy ${p.first}.`]);
    case 'grunon':
      return pick([`${g}. ¿Qué se te ofrece?`, `Mmm. ${g}. Soy ${p.first}, ¿y tú?`]);
    case 'curioso':
      return pick([`¡${g}! No te había visto por aquí. Soy ${p.first}, ¿eres nuevo en Villa Aurora?`, `¡Hola! Soy ${p.first}. ¿De qué barrio eres?`]);
    case 'deportista':
      return pick([`¡${g}! Soy ${p.first}, voy entrenando un rato.`, `¡Ey! ${p.first}, encantado. ¿Haces deporte?`]);
    case 'romantico':
      return pick([`${g}… qué cielo tan bonito hoy, ¿no? Soy ${p.first}.`, `Hola, soy ${p.first}. Este barrio tiene algo especial.`]);
    default:
      return pick([`¡${g}! Soy ${p.first}, ¡encantado de conocerte!`, `¡Hola, hola! Me llamo ${p.first}. ¡Qué buen día!`]);
  }
}

/** Charla: depende del clima, la hora, el oficio y los gustos. */
export function chatLine(p, ctx) {
  const lines = [
    `Trabajo como ${p.job.toLowerCase()}. ${p.workplace ? 'No está lejos de aquí.' : 'Me paso el día de un lado a otro.'}`,
    `Me encanta ${p.hobby}. ¿Y a ti qué te gusta hacer?`,
    `Vivo en ${p.home}. Es un barrio tranquilo.`,
  ];
  if (ctx.weather === 'lluvia' || ctx.weather === 'tormenta') lines.push('Con esta lluvia, lo mejor es un café calentito.', '¡Qué manera de llover! Olvidé el paraguas.');
  else if (ctx.weather === 'niebla') lines.push('Con esta niebla casi no veo ni mis zapatos.');
  else if (ctx.hour > 19 || ctx.hour < 6) lines.push('De noche la ciudad brilla distinto, ¿verdad?', 'Ya debería irme a dormir…');
  else lines.push('Hace un día precioso para pasear por el Parque Central.', '¿Has probado el pan de la Panadería La Espiga?');
  if (p.personality === 'grunon') lines.push('Los coches de la avenida no dejan de pitar. ¡Qué ruido!', 'Antes esta ciudad era más tranquila.');
  if (p.personality === 'curioso') lines.push('¿Sabías que el Cinema Estrella tiene más de cincuenta años?', 'Dicen que en la Torre Aurora hay una oficina secreta…');
  if (p.personality === 'deportista') lines.push('Mañana hay partido en la Unidad Deportiva. ¡Ven!', 'Corro cinco kilómetros cada mañana.');
  if (p.personality === 'romantico') lines.push('Me gusta ver el atardecer desde la plaza.', 'La fuente del parque de noche es preciosa.');
  return pick(lines);
}

export function jokeReaction(p) {
  const pers = PERSONALITIES[p.personality];
  if (pers.joke >= 3) return { text: pick(['¡Jajaja! ¡Ese es buenísimo!', '¡Me muero de risa! Cuéntame otro.']), delta: 3 };
  if (pers.joke === 2) return { text: pick(['Jeje, no está mal.', '¡Ja! Ese no me lo sabía.']), delta: 2 };
  if (pers.joke === 1) return { text: pick(['*sonríe tímidamente*', 'Je… gracioso.']), delta: 1 };
  return { text: pick(['Eso no tiene gracia.', '…¿Ese era el chiste?']), delta: -1 };
}

export const PLAYER_JOKES = [
  '¿Qué le dice un semáforo a otro? ¡No me mires, me estoy cambiando!',
  '¿Por qué el libro de matemáticas está triste? Porque tiene muchos problemas.',
  '¿Cómo se despiden los químicos? Ácido un placer.',
  '¿Qué hace una abeja en el gimnasio? ¡Zumba!',
];

/** Recomienda un lugar de la ciudad (con puerta para ir caminando). */
export function recommendPlace(p, map) {
  const r = new Random(Math.floor(Math.random() * 1e9));
  const buildings = map.objects.filter((o) => o.cat === 'building' && o.type !== 'house' && o.door);
  const fav = p.workplace ? buildings.filter((b) => b.type === p.workplace) : [];
  const b = fav.length && r.chance(0.5) ? r.pick(fav) : r.pick(buildings);
  const district = map.districts.find((d) => b.x >= d.x && b.y >= d.y && b.x < d.x + d.w && b.y < d.y + d.h);
  const isWork = p.workplace === b.type;
  const text = isWork ? `Yo trabajo en ${b.name}, en ${district?.name || 'el centro'}. ¡Pásate cuando quieras!` : `Te recomiendo ${b.name}, en ${district?.name || 'la ciudad'}. ${pick(['Está genial.', 'Te va a encantar.', 'Vale mucho la pena.'])}`;
  return { text, door: b.door, name: b.name };
}

export const AMBIENT_LINES = ['¡Qué buen día!', '¿Viste el partido?', 'Jajaja', '¡No me digas!', '¿Un café?', 'Mmm…', '¡Qué bonito!', 'Te lo juro', '¿En serio?', '¡Hasta luego!', 'Hace calor…', '¡Hola!'];
