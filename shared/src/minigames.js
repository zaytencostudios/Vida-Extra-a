/**
 * Minijuegos de los trabajos: durante un turno aparecen tareas que, bien
 * hechas, dan un dinero extra. Aquí sólo hay lógica pura (rondas y puntuación);
 * el cliente las dibuja en `client/src/ui/Minigames.js`.
 *
 * Tipos de ronda:
 * - choice:   { prompt, options[], answer }       elegir la opción correcta
 * - sequence: { prompt, pool[], answer[], show }  pulsar los elementos en orden (show: se ve sólo al principio → memoria)
 * - timing:   { prompt, zone:[a,b], speed }        parar la aguja dentro de la zona (0..1)
 */
import { Random } from './rng.js';
import { hourlyPay } from './careers.js';

export const MINIGAME_SECONDS = 9; // por ronda (choice / sequence)
export const TASK_EVERY_HOURS = 2; // una tarea nueva cada 2 h de turno
export const MAX_TASKS = 3;

const money = (n) => '§ ' + n.toLocaleString('es');

const DRINKS = {
  Espresso: ['Café'],
  Americano: ['Café', 'Agua'],
  Cortado: ['Café', 'Leche'],
  Capuchino: ['Café', 'Leche', 'Espuma'],
  Moca: ['Café', 'Chocolate', 'Leche'],
  'Latte de vainilla': ['Café', 'Vainilla', 'Leche', 'Espuma'],
  Chocolate: ['Chocolate', 'Leche', 'Canela'],
};
const DRINK_POOL = ['Café', 'Agua', 'Leche', 'Espuma', 'Chocolate', 'Vainilla', 'Canela'];

const DISHES = {
  'Tacos al pastor': ['Tortilla', 'Carne', 'Piña', 'Cebolla', 'Salsa'],
  'Ensalada': ['Lechuga', 'Tomate', 'Queso', 'Aceite'],
  'Hamburguesa': ['Pan', 'Carne', 'Queso', 'Tomate', 'Lechuga'],
  'Pasta': ['Agua', 'Pasta', 'Tomate', 'Queso'],
  'Quesadilla': ['Tortilla', 'Queso', 'Salsa'],
};
const DISH_POOL = ['Tortilla', 'Carne', 'Piña', 'Cebolla', 'Salsa', 'Lechuga', 'Tomate', 'Queso', 'Aceite', 'Pan', 'Agua', 'Pasta'];

const CATEGORIES = {
  Camisas: ['Camisa a cuadros', 'Blusa de seda', 'Camiseta básica', 'Polo azul'],
  Pantalones: ['Vaqueros', 'Falda plisada', 'Pantalón de vestir', 'Shorts'],
  Calzado: ['Tenis blancos', 'Botas de piel', 'Sandalias', 'Zapatos de tacón'],
  Complementos: ['Gorra', 'Bufanda', 'Cinturón', 'Gafas de sol'],
};

const SYMPTOMS = [
  ['Fiebre alta y dolor de cuerpo', 'Antitérmico y reposo'],
  ['Tos con mocos desde hace días', 'Jarabe para la tos'],
  ['Corte profundo en la mano', 'Puntos de sutura'],
  ['Tobillo hinchado tras una caída', 'Radiografía y vendaje'],
  ['Picor de ojos y estornudos en primavera', 'Antihistamínico'],
  ['Dolor de muela', 'Enviar al dentista'],
  ['Quemadura leve de sol', 'Crema hidratante y sombra'],
  ['Mareo por no haber comido', 'Comer algo y beber agua'],
];

const SUSPECT = {
  ropa: ['sudadera negra', 'chaqueta roja', 'camisa a rayas', 'abrigo verde'],
  pelo: ['pelo rubio', 'pelo castaño', 'calvo', 'pelo rizado'],
  extra: ['gafas', 'gorra', 'mochila', 'bigote'],
};

const BUGS = [
  ['if (vida > 0) {', 'if (vida > 0 {'],
  ['let total = precio * 2;', 'let total = precio * ;'],
  ['for (let i = 0; i < 10; i++) {', 'for (let i = 0; i < 10; i++ {'],
  ["print('Hola');", "print('Hola);"],
  ['return a + b;', 'retrun a + b;'],
  ['const lista = [1, 2, 3];', 'const lista = [1, 2, 3;'],
  ['x = x + 1', 'x = x +'],
  ['while (abierto) {', 'whle (abierto) {'],
];

/** Nombre y descripción de la tarea de cada trabajo. */
export const MINIGAMES = Object.freeze({
  barista: { title: 'Preparar pedidos', help: 'Pulsa los ingredientes en el orden de la receta.' },
  panadero: { title: 'Hornear en su punto', help: 'Saca el pan cuando la aguja esté en la zona dorada.' },
  cajero: { title: 'Dar el cambio', help: 'Elige el cambio correcto para cada cliente.' },
  dependiente: { title: 'Colocar la ropa', help: 'Lleva cada prenda a su sección.' },
  cocinero: { title: 'Seguir la receta', help: 'Memoriza los ingredientes y repítelos en orden.' },
  programador: { title: 'Encontrar el bug', help: 'Toca la línea de código que tiene el error.' },
  banquero: { title: 'Contar billetes', help: 'Suma los billetes y elige el total.' },
  profesor: { title: 'Corregir exámenes', help: '¿Está bien la respuesta del alumno?' },
  medico: { title: 'Pasar consulta', help: 'Elige el tratamiento adecuado para cada paciente.' },
  policia: { title: 'Identificar al sospechoso', help: 'Elige a la persona que coincide con la descripción.' },
  ladron: { title: 'Forzar la caja fuerte', help: 'Para la aguja en la zona verde para mover cada pestillo.' },
});

const choice = (r, prompt, answer, wrong, n = 4) => {
  const opts = [answer, ...r.shuffle([...new Set(wrong)].filter((w) => w !== answer)).slice(0, n - 1)];
  return { type: 'choice', prompt, options: r.shuffle(opts), answer };
};

/** Rondas del minijuego de un trabajo (deterministas para una semilla). */
export function makeMinigame(job, seed, level = 0) {
  const r = new Random(seed * 7919 + 13);
  const rounds = [];
  const hard = Math.min(3, level);
  switch (job) {
    case 'barista':
      for (const name of r.shuffle(Object.keys(DRINKS)).slice(0, 3)) rounds.push({ type: 'sequence', prompt: `Pedido: ${name}`, pool: DRINK_POOL, answer: DRINKS[name], show: true });
      break;
    case 'cocinero':
      for (const name of r.shuffle(Object.keys(DISHES)).slice(0, 2)) rounds.push({ type: 'sequence', prompt: name, pool: DISH_POOL, answer: DISHES[name], show: false });
      break;
    case 'panadero':
      for (const p of ['Baguette', 'Conchas', 'Bolillos']) {
        const w = 0.2 - hard * 0.025;
        const a = r.float(0.15, 0.85 - w);
        rounds.push({ type: 'timing', prompt: p, zone: [a, a + w], speed: 0.55 + hard * 0.12 + r.float(0, 0.15) });
      }
      break;
    case 'ladron':
      for (let i = 1; i <= 3; i++) {
        const w = 0.16 - hard * 0.02;
        const a = r.float(0.15, 0.85 - w);
        rounds.push({ type: 'timing', prompt: `Pestillo ${i} de 3`, zone: [a, a + w], speed: 0.7 + i * 0.12 + hard * 0.08 });
      }
      break;
    case 'cajero':
      for (let i = 0; i < 4; i++) {
        const price = r.int(12, 180 + hard * 120) + (r.chance(0.5) ? 0.5 : 0);
        const paid = [20, 50, 100, 200, 500].find((b) => b > price) || 500;
        const ch = +(paid - price).toFixed(2);
        const wrong = [ch + 10, ch - 10, ch + 1, ch - 1, ch + 5, ch + 0.5].filter((v) => v > 0).map((v) => +v.toFixed(2));
        rounds.push(choice(r, `Total ${money(price)} · paga con ${money(paid)}. ¿Cambio?`, money(ch), wrong.map(money)));
      }
      break;
    case 'banquero':
      for (let i = 0; i < 4; i++) {
        const bills = Array.from({ length: r.int(3, 5 + hard) }, () => r.pick([20, 50, 100, 200, 500]));
        const sum = bills.reduce((a, b) => a + b, 0);
        rounds.push(choice(r, `Billetes: ${bills.map((b) => '§' + b).join(' + ')}`, money(sum), [sum + 50, sum - 50, sum + 100, sum - 20, sum + 20].map(money)));
      }
      break;
    case 'dependiente': {
      const cats = Object.keys(CATEGORIES);
      for (const c of r.shuffle(cats).concat(r.shuffle(cats)).slice(0, 5)) {
        const item = r.pick(CATEGORIES[c]);
        rounds.push({ type: 'choice', prompt: `¿Dónde va «${item}»?`, options: cats, answer: c });
      }
      break;
    }
    case 'profesor':
      for (let i = 0; i < 5; i++) {
        const a = r.int(2, 9 + hard * 2);
        const b = r.int(2, 9);
        const op = r.pick(['+', '×', '−']);
        const real = op === '+' ? a + b : op === '×' ? a * b : a - b;
        const shown = r.chance(0.5) ? real : real + r.pick([-2, -1, 1, 2, 10]);
        rounds.push({ type: 'choice', prompt: `El alumno escribió: ${a} ${op} ${b} = ${shown}`, options: ['Correcto ✔', 'Incorrecto ✘'], answer: shown === real ? 'Correcto ✔' : 'Incorrecto ✘' });
      }
      break;
    case 'medico':
      for (const [sym, cure] of r.shuffle(SYMPTOMS).slice(0, 4)) rounds.push(choice(r, `Paciente: ${sym}`, cure, SYMPTOMS.map((s) => s[1])));
      break;
    case 'policia':
      for (let i = 0; i < 3; i++) {
        const people = [];
        while (people.length < 4) {
          const p = `${r.pick(SUSPECT.ropa)}, ${r.pick(SUSPECT.pelo)}, ${r.pick(SUSPECT.extra)}`;
          if (!people.includes(p)) people.push(p);
        }
        const target = people[0];
        rounds.push({ type: 'choice', prompt: `Buscamos a alguien con ${target}.`, options: r.shuffle(people.map((p) => p.replace(/^./, (c) => c.toUpperCase()))), answer: target.replace(/^./, (c) => c.toUpperCase()) });
      }
      break;
    case 'programador':
      for (let i = 0; i < 3; i++) {
        const lines = r.shuffle(BUGS).slice(0, 4);
        const bad = r.int(0, 3);
        const options = lines.map((l, k) => (k === bad ? l[1] : l[0]));
        rounds.push({ type: 'choice', prompt: '¿Qué línea tiene el error?', options, answer: options[bad], code: true });
      }
      break;
    default:
      return [];
  }
  return rounds;
}

/** ¿Es correcta la respuesta a una ronda? (timing: posición 0..1 de la aguja) */
export function checkRound(round, value) {
  if (round.type === 'choice') return value === round.answer;
  if (round.type === 'sequence') return Array.isArray(value) && value.length === round.answer.length && value.every((v, i) => v === round.answer[i]);
  if (round.type === 'timing') return value >= round.zone[0] && value <= round.zone[1];
  return false;
}

/** Puntuación 0..1 a partir de los aciertos. */
export const minigameScore = (results) => (results.length ? results.filter(Boolean).length / results.length : 0);

/** Dinero extra de una tarea: hasta 1,5 horas de sueldo según la puntuación. */
export function minigameBonus(job, level, score) {
  return Math.round(hourlyPay(job, level) * 1.5 * Math.max(0, Math.min(1, score)));
}

/** Multiplicador del botín de un asalto según cómo se forzó la caja (0,6 – 1,3). */
export const lockpickMultiplier = (score) => 0.6 + 0.7 * Math.max(0, Math.min(1, score));

/** Tareas disponibles en un turno según las horas trabajadas (la primera, al empezar). */
export function tasksAvailable(hoursWorked, done) {
  return Math.max(0, Math.min(MAX_TASKS, 1 + Math.floor(hoursWorked / TASK_EVERY_HOURS)) - done);
}
