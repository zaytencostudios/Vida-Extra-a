/**
 * Exámenes para conseguir trabajo. Cada empleo legal tiene un banco de
 * preguntas; el examen elige 5 al azar (y, en los trabajos con dinero, añade
 * una cuenta de cambio generada) y hay que acertar al menos 4.
 * Si se suspende, se puede repetir al día siguiente.
 */
import { Random } from './rng.js';

export const EXAM_QUESTIONS = 5;
export const EXAM_PASS = 4;

/** [pregunta, [opciones], índice correcto] */
const Q = {
  barista: [
    ['¿Qué lleva un capuchino?', ['Café y agua caliente', 'Espresso, leche y espuma de leche', 'Té y leche', 'Chocolate y crema'], 1],
    ['¿Qué es un espresso?', ['Café concentrado hecho a presión', 'Café con hielo', 'Café descafeinado', 'Café con canela'], 0],
    ['Un cliente pide un café «americano». ¿Qué le sirves?', ['Espresso con agua caliente', 'Café con leche condensada', 'Café frío con helado', 'Un té negro'], 0],
    ['¿Cada cuánto conviene limpiar la máquina de café?', ['Una vez al mes', 'Todos los días', 'Nunca', 'Sólo si se rompe'], 1],
    ['¿A qué temperatura aproximada se calienta bien la leche para un latte?', ['30 °C', '60–65 °C', '100 °C (hirviendo)', '0 °C'], 1],
    ['Un cliente es alérgico a la lactosa. ¿Qué le ofreces?', ['Leche entera', 'Leche vegetal o sin lactosa', 'Nata', 'Nada, que se vaya'], 1],
    ['¿Qué es un «latte art»?', ['Un tipo de grano', 'Dibujos con la espuma de leche', 'Café con arte en la taza de cerámica', 'Una galería'], 1],
    ['¿Qué haces si se cae café al suelo?', ['Nada', 'Avisar y limpiarlo enseguida para que nadie resbale', 'Taparlo con una servilleta', 'Esperar a cerrar'], 1],
  ],
  panadero: [
    ['¿Qué hace que la masa de pan suba?', ['La sal', 'La levadura', 'El azúcar glas', 'El aceite'], 1],
    ['¿Qué significa «amasar»?', ['Hornear', 'Trabajar la masa con las manos para darle cuerpo', 'Cortar el pan', 'Congelar la masa'], 1],
    ['¿Cómo se llama el tiempo de reposo para que la masa crezca?', ['Fermentación', 'Cocción', 'Glaseado', 'Rebanado'], 0],
    ['¿Qué ingrediente básico NO lleva un pan blanco?', ['Harina', 'Agua', 'Levadura', 'Queso'], 3],
    ['¿Por qué el panadero empieza a trabajar muy temprano?', ['Para dormir menos', 'Para tener el pan recién hecho al abrir', 'Porque hace frío', 'Por costumbre'], 1],
    ['¿Qué es un «cuernito» (croissant)?', ['Un pan de masa hojaldrada con mantequilla', 'Un pan de maíz', 'Una galleta', 'Un pastel de queso'], 0],
    ['¿Qué haces antes de tocar la masa?', ['Lavarte las manos', 'Ponerte perfume', 'Comer algo', 'Nada'], 0],
    ['Si el pan sale quemado por fuera y crudo por dentro, el horno estaba…', ['demasiado frío', 'demasiado caliente', 'apagado', 'perfecto'], 1],
  ],
  cajero: [
    ['Un cliente paga con un billete falso. ¿Qué haces?', ['Lo acepto', 'No lo acepto y aviso al encargado', 'Le doy cambio de más', 'Lo rompo'], 1],
    ['¿Qué es el «ticket» de compra?', ['Un cupón de regalo', 'El comprobante de lo que pagó el cliente', 'Una multa', 'La lista de precios'], 1],
    ['Un producto no tiene precio. ¿Qué haces?', ['Invento un precio', 'Lo consulto en el sistema o con un compañero', 'Lo regalo', 'Lo escondo'], 1],
    ['¿Qué haces al cerrar la caja?', ['Me voy sin más', 'Cuento el dinero y lo cuadro con las ventas', 'Me llevo el dinero', 'Apago la luz'], 1],
    ['Hay una fila muy larga. ¿Qué es lo mejor?', ['Ir más despacio', 'Pedir que abran otra caja', 'Cerrar la caja', 'Irme al descanso'], 1],
    ['Un cliente está molesto por una oferta que no se aplicó. ¿Qué haces?', ['Le grito', 'Lo escucho, reviso la oferta y busco una solución', 'Lo ignoro', 'Le cobro más'], 1],
  ],
  dependiente: [
    ['Un cliente busca una talla que no hay. ¿Qué haces?', ['Le digo que no hay y ya', 'Reviso el almacén u ofrezco pedírsela', 'Le vendo otra talla a la fuerza', 'Me escondo'], 1],
    ['¿Para qué sirve el probador?', ['Para guardar cajas', 'Para que el cliente se pruebe la ropa', 'Para descansar', 'Para cobrar'], 1],
    ['¿Qué colores combinan mejor con casi todo?', ['Neutros: blanco, negro, gris y beige', 'Sólo el fucsia', 'Rojo con verde siempre', 'Ninguno'], 0],
    ['¿Cómo se doblan las camisetas en la tienda?', ['Hechas bola', 'Todas iguales y ordenadas por talla', 'Al revés', 'No se doblan'], 1],
    ['Un cliente quiere devolver una prenda con su ticket. ¿Qué haces?', ['Me niego siempre', 'Reviso que esté en buen estado y aplico la política de devoluciones', 'Le cobro de nuevo', 'La tiro'], 1],
    ['¿Qué es un «outfit»?', ['Un conjunto de ropa', 'Un tipo de tela', 'Una tienda', 'Un zapato'], 0],
  ],
  cocinero: [
    ['¿Por qué no se debe usar la misma tabla para carne cruda y verduras?', ['Por el color', 'Por la contaminación cruzada', 'Porque se raya', 'No pasa nada'], 1],
    ['¿A qué temperatura debe estar un refrigerador?', ['Entre 1 y 5 °C', '20 °C', '-30 °C', '40 °C'], 0],
    ['¿Qué significa «saltear»?', ['Cocinar rápido a fuego fuerte con poco aceite', 'Hervir dos horas', 'Congelar', 'Servir frío'], 0],
    ['Un cliente avisa de una alergia. ¿Qué haces?', ['Lo ignoro', 'Reviso los ingredientes y evito ese alimento y el contacto con él', 'Le quito sólo el adorno', 'Le cobro más'], 1],
    ['¿Qué haces si se prende el aceite de la sartén?', ['Echarle agua', 'Taparla con una tapa y apagar el fuego', 'Soplar', 'Salir corriendo sin avisar'], 1],
    ['¿Qué es el «mise en place»?', ['Tener todo preparado y ordenado antes de cocinar', 'Un plato francés', 'Una salsa', 'Lavar los platos'], 0],
    ['¿Cuál de estos se cocina «al dente»?', ['La pasta', 'El agua', 'El helado', 'El pan'], 0],
  ],
  programador: [
    ['¿Qué es un «bug»?', ['Un error en el programa', 'Un tipo de teclado', 'Un virus de la gripe', 'Un lenguaje'], 0],
    ['¿Qué hace un bucle «for»?', ['Repite instrucciones varias veces', 'Borra el programa', 'Apaga el equipo', 'Dibuja ventanas'], 0],
    ['¿Para qué sirve Git?', ['Para controlar versiones del código', 'Para editar fotos', 'Para jugar en línea', 'Para pedir comida'], 0],
    ['¿Qué es HTML?', ['El lenguaje para estructurar páginas web', 'Un sistema operativo', 'Un antivirus', 'Una base de datos'], 0],
    ['¿Cuál es una buena contraseña?', ['123456', 'Una frase larga con números y símbolos', 'Tu nombre', 'contraseña'], 1],
    ['¿Qué número da 7 en binario?', ['111', '101', '1001', '11'], 0],
    ['¿Qué es una variable?', ['Un nombre que guarda un valor', 'Un error', 'Un cable', 'Una pantalla'], 0],
    ['Antes de subir código a producción conviene…', ['probarlo', 'borrarlo', 'cambiarle el nombre', 'nada'], 0],
  ],
  banquero: [
    ['¿Qué es el interés de una cuenta de ahorro?', ['Dinero que el banco te paga por tener ahorros', 'Una multa', 'Un impuesto de la luz', 'Un préstamo'], 0],
    ['Un cliente pide la contraseña de otra persona. ¿Qué haces?', ['Se la doy', 'Me niego: los datos son privados', 'Le doy la mitad', 'La publico'], 1],
    ['¿Qué es un préstamo?', ['Dinero que el banco presta y se devuelve con intereses', 'Un regalo', 'Un sueldo', 'Una tarjeta de regalo'], 0],
    ['¿Qué debes hacer si sospechas de un fraude?', ['Nada', 'Avisar a seguridad y seguir el protocolo', 'Ayudar al estafador', 'Irme a casa'], 1],
    ['¿Qué es un depósito?', ['Meter dinero en la cuenta', 'Sacar dinero', 'Cerrar la cuenta', 'Pagar una multa'], 0],
    ['Una cuenta tiene § 1.000 con 10 % de interés anual. ¿Cuánto tendrá en un año?', ['§ 1.010', '§ 1.100', '§ 2.000', '§ 900'], 1],
  ],
  profesor: [
    ['Un alumno no entiende la lección. ¿Qué haces?', ['Lo regaño', 'Se lo explico de otra forma, con ejemplos', 'Lo ignoro', 'Lo saco de clase'], 1],
    ['¿Cuánto es 15 × 4?', ['45', '60', '54', '75'], 1],
    ['¿Cuál es la capital de España?', ['Barcelona', 'Madrid', 'Sevilla', 'Valencia'], 1],
    ['¿Qué planeta es el más cercano al Sol?', ['Venus', 'Mercurio', 'Marte', 'La Tierra'], 1],
    ['¿Cuál es el plural de «lápiz»?', ['lápizes', 'lápices', 'lápis', 'lápizs'], 1],
    ['Dos alumnos se pelean. ¿Qué haces primero?', ['Mirar', 'Separarlos con calma y hablar con ellos', 'Grabarlo', 'Irme'], 1],
    ['¿Cuántos lados tiene un hexágono?', ['5', '6', '7', '8'], 1],
    ['¿Qué es un sustantivo?', ['Una palabra que nombra personas, animales, cosas o ideas', 'Un verbo', 'Un número', 'Una oración'], 0],
  ],
  medico: [
    ['¿Cuál es la temperatura normal del cuerpo humano?', ['Unos 36,5 °C', '40 °C', '30 °C', '45 °C'], 0],
    ['Ante una persona inconsciente que no respira, ¿qué haces primero?', ['Darle agua', 'Pedir ayuda y empezar la reanimación (RCP)', 'Esperar a que despierte', 'Irme'], 1],
    ['¿Para qué sirve el estetoscopio?', ['Para escuchar el corazón y los pulmones', 'Para medir la altura', 'Para operar', 'Para ver los oídos'], 0],
    ['¿Qué haces antes y después de atender a un paciente?', ['Lavarme las manos', 'Comer', 'Nada', 'Cambiarme de zapatos'], 0],
    ['¿Para qué sirven los antibióticos?', ['Contra las infecciones por bacterias', 'Contra todos los virus', 'Para dormir', 'Para adelgazar'], 0],
    ['¿Cuántas veces late más o menos un corazón en reposo por minuto?', ['10 a 20', '60 a 100', '200 a 300', '1.000'], 1],
    ['La información del paciente es…', ['pública', 'confidencial', 'para las redes sociales', 'para los vecinos'], 1],
  ],
  policia: [
    ['¿Qué significa un semáforo en rojo?', ['Acelerar', 'Detenerse', 'Girar siempre', 'Tocar el claxon'], 1],
    ['¿Cuál es la principal tarea de la policía?', ['Proteger a las personas y hacer cumplir la ley', 'Vender multas', 'Cobrar impuestos', 'Arreglar calles'], 0],
    ['Ves un robo en la calle. ¿Qué haces?', ['Nada', 'Proteger a la víctima, detener al ladrón si es seguro y pedir refuerzos', 'Unirte al ladrón', 'Grabarlo y ya'], 1],
    ['¿Se puede detener a alguien sin motivo?', ['Sí, siempre', 'No: hace falta un motivo legal', 'Sólo los lunes', 'Si me cae mal'], 1],
    ['¿Qué número de emergencias se usa en muchos países?', ['911 o 112', '123', '000', '555'], 0],
    ['Una persona perdida te pide ayuda. ¿Qué haces?', ['La ignoro', 'La ayudo a llegar a su destino', 'La multo', 'La arresto'], 1],
    ['¿Qué haces con un objeto perdido que te entregan?', ['Me lo quedo', 'Lo registro y busco a su dueño', 'Lo vendo', 'Lo tiro'], 1],
    ['En un paso de cebra, ¿quién tiene preferencia?', ['El coche', 'El peatón', 'El que vaya más rápido', 'Nadie'], 1],
  ],
};

/** Pregunta de cambio de dinero (cajeros y empleados de banco). */
function changeQuestion(r) {
  const price = r.int(12, 180);
  const paid = [50, 100, 200, 500].find((b) => b > price);
  const change = paid - price;
  const opts = r.shuffle ? r.shuffle([change, change + 10, change + 5, change + 1]) : [change, change + 10, change + 5, change + 1];
  return { q: `Un cliente compra algo de § ${price} y paga con un billete de § ${paid}. ¿Cuánto cambio le das?`, options: opts.map((v) => `§ ${v}`), answer: opts.indexOf(change) };
}

/** Banco de preguntas (sólo lectura): [pregunta, opciones, índice correcto]. */
export const EXAM_BANK = Q;

/** Respuesta correcta de una pregunta mostrada (útil para pruebas y ayudas). */
export function correctOption(job, question) {
  const m = question.match(/compra algo de § (\d+) y paga con un billete de § (\d+)/);
  if (m) return `§ ${Number(m[2]) - Number(m[1])}`;
  const row = (Q[job] || []).find((r) => r[0] === question);
  return row ? row[1][row[2]] : null;
}

export function hasExam(job) {
  return !!Q[job];
}

/**
 * Genera el examen de un trabajo (determinista para una semilla).
 * Devuelve [{ q, options, answer }]; las opciones se barajan.
 */
export function makeExam(job, seed = 1) {
  const bank = Q[job];
  if (!bank) return [];
  const r = new Random(seed * 7919 + job.length * 31);
  const pool = bank.map((x, i) => i);
  const picked = [];
  const n = Math.min(EXAM_QUESTIONS, bank.length);
  while (picked.length < n) picked.push(pool.splice(r.int(0, pool.length - 1), 1)[0]);
  const out = picked.map((i) => {
    const [q, options, answer] = bank[i];
    const order = options.map((_, k) => k);
    for (let k = order.length - 1; k > 0; k--) {
      const j = r.int(0, k);
      [order[k], order[j]] = [order[j], order[k]];
    }
    return { q, options: order.map((k) => options[k]), answer: order.indexOf(answer) };
  });
  if (job === 'cajero' || job === 'banquero') out[out.length - 1] = changeQuestion(r);
  return out;
}

/** Corrige: answers = índices elegidos. Devuelve { correct, total, passed }. */
export function gradeExam(exam, answers) {
  const correct = exam.reduce((n, q, i) => n + (answers[i] === q.answer ? 1 : 0), 0);
  return { correct, total: exam.length, passed: correct >= Math.min(EXAM_PASS, exam.length) };
}

/** ¿Puede presentar el examen hoy? (si suspendió, debe esperar al día siguiente) */
export function examBlocked(career, job, day) {
  const last = career?.examFails?.[job];
  return last !== undefined && last >= day ? 'Suspendiste el examen hoy. Podrás repetirlo mañana.' : null;
}
