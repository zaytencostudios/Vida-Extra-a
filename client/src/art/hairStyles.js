/**
 * Peinados paramétricos para los personajes chibi.
 *
 * Un peinado combina:
 *  - len:   largo (rapado, corto, medio, melena, largo, muy largo)
 *  - bangs: flequillo (mechones de referencia, recto, de lado, raya al medio,
 *           cortina, hacia atrás, desfilado)
 *  - vol:   volumen/textura (normal, esponjado, pegado, ondulado, rizado, afro)
 *  - top:   adorno superior (mechón rebelde, puntas, cresta, tupé, moño, dos moños, chonguito)
 *  - tail:  recogido (coleta alta/baja/lateral, dos coletas altas/bajas, trenza, dos trenzas)
 *  - sides: laterales normales o rapados (undercut)
 *
 * Todas las coordenadas están en la rejilla de la referencia de 25×25 px.
 */

export const HEAD_ROWS = { 4: [8, 16], 5: [7, 17], 6: [6, 18], 7: [5, 19], 8: [5, 19], 9: [4, 20], 10: [4, 20], 11: [4, 20], 12: [4, 20], 13: [4, 20], 14: [4, 20], 15: [5, 20], 16: [5, 19], 17: [5, 19], 18: [5, 19] };
export const BALD_ROWS = { 6: [8, 16], 7: [7, 17], 8: [6, 18], 9: [5, 19], 10: [5, 19], 11: [5, 19], 12: [5, 19], 13: [5, 19], 14: [5, 19], 15: [5, 19], 16: [6, 18], 17: [6, 18], 18: [7, 17] };

const key = (x, y) => x + ',' + y;

/** Centro de la cara por vista (o null si no se ve). */
function faceCenter(view) {
  return view === 'front' ? 12 : view === 'front34' ? 14 : view === 'side' ? 16 : null;
}

/**
 * Construye las capas de pelo para una vista.
 * @returns {{mask:Set, behind:Set, front:Set, overlay:Set, reveal:Set, stubble:Set, ties:Array, braid:Set}}
 */
export function buildHair(p, view, { headwear = false } = {}) {
  const mask = new Set();
  const behind = new Set();
  const front = new Set();
  const overlay = new Set();
  const reveal = new Set();
  const stubble = new Set();
  const braid = new Set();
  const ties = [];
  const back = view === 'back' || view === 'back34';
  const F = faceCenter(view);
  const L = view === 'front34' ? 1 : 0;
  const fill = (set, x0, x1, y0, y1) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set.add(key(x, y));
  };
  if (p.len === 'none') return { mask, behind, front, overlay, reveal, stubble, ties, braid };

  // ── Casco base según el largo
  for (const [ys, [x0, x1]] of Object.entries(HEAD_ROWS)) {
    const y = Number(ys);
    for (let x = x0; x <= x1; x++) {
      if (p.len === 'short') {
        if (back ? y > 16 : y > 13 && !(y <= 15 && (x <= 5 || x >= 19)) && !(view === 'side' && x < 13 && y <= 16)) continue;
      } else if (p.len === 'mid') {
        if (back ? y > 17 : y > 16 && !(view === 'side' && x < 12)) continue;
      } else if (p.len === 'buzz') {
        if (back ? y > 15 : y > 9 && !(view === 'side' && x < 10 && y <= 12)) continue;
        if (y < 6 || (BALD_ROWS[y] && (x < BALD_ROWS[y][0] || x > BALD_ROWS[y][1]))) continue;
      }
      mask.add(key(x, y));
    }
  }

  // ── Volumen
  if (p.vol === 'flat') {
    for (let x = 0; x < 25; x++) mask.delete(key(x, 4));
    mask.delete(key(7, 5));
    mask.delete(key(17, 5));
  }
  const dilate = (times, bumps) => {
    for (let t = 0; t < times; t++)
      for (const k of [...mask]) {
        const [x, y] = k.split(',').map(Number);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1]]) if (y + dy >= 2) mask.add(key(x + dx, y + dy));
      }
    if (bumps)
      for (const k of [...mask]) {
        const [x, y] = k.split(',').map(Number);
        const outer = !mask.has(key(x, y - 1)) || !mask.has(key(x - 1, y)) || !mask.has(key(x + 1, y));
        if (outer && (x + y * 2) % 4 === 0) mask.delete(k);
      }
  };
  if (p.vol === 'fluffy') dilate(1, false);
  if (p.vol === 'curly') dilate(1, true);
  if (p.vol === 'afro') dilate(2, true);
  if (p.vol === 'wavy') {
    // puntas onduladas en el borde inferior
    for (const k of [...mask]) {
      const [x, y] = k.split(',').map(Number);
      if (!mask.has(key(x, y + 1)) && y > 13 && x % 2 === 0) mask.add(key(x, y + 1));
    }
  }

  // ── Laterales rapados
  if (p.sides === 'shaved') {
    for (const k of [...mask]) {
      const [x, y] = k.split(',').map(Number);
      const side = back ? y >= 10 : view === 'side' ? y >= 9 && x < 13 : y >= 9 && (x <= 6 || x >= 18);
      if (side) {
        mask.delete(k);
        if (BALD_ROWS[y] && x >= BALD_ROWS[y][0] && x <= BALD_ROWS[y][1]) stubble.add(k);
      }
    }
  }

  // ── Adornos superiores
  if (!headwear) {
    if (p.top === 'ahoge' && view !== 'back') {
      mask.add(key(2, 11));
      mask.add(key(3, 11));
      mask.add(key(2, 12));
    }
    if (p.top === 'spikes') for (const [x, y] of [[7, 4], [8, 3], [10, 3], [11, 2], [13, 3], [14, 2], [16, 3], [17, 4]]) mask.add(key(x, y));
    if (p.top === 'mohawk') {
      const cx = view === 'side' ? 13 : 12;
      fill(mask, cx - 1, cx + 1, 1, view === 'back' ? 15 : 8);
    }
    if (p.top === 'quiff') {
      const x0 = view === 'side' ? 13 : view === 'front34' ? 10 : view === 'back34' ? 8 : 9;
      fill(mask, x0, x0 + 6, 3, 3);
      fill(mask, x0 + 1, x0 + 5, 2, 2);
    }
    const bun = (cx, y0, r) => {
      for (const [dy, a, b] of r === 'big' ? [[0, -1, 1], [1, -2, 2], [2, -3, 3], [3, -3, 3]] : [[0, -1, 1], [1, -2, 2], [2, -2, 2]]) for (let dx = a; dx <= b; dx++) mask.add(key(cx + dx, y0 + dy));
    };
    if (p.top === 'bun') {
      const cx = view === 'side' ? 8 : view === 'front34' || view === 'back34' ? 10 : 12;
      bun(cx, 0, 'big');
      ties.push([cx - 1, 4], [cx, 4], [cx + 1, 4]);
    }
    if (p.top === 'topknot') {
      const cx = view === 'side' ? 10 : 12;
      bun(cx, 1, 'small');
      ties.push([cx, 4]);
    }
    if (p.top === 'doublebun') {
      if (view === 'side') bun(8, 1, 'small');
      else {
        bun(7, 3, 'small');
        bun(17, 3, 'small');
      }
    }
  }

  // ── Flequillos (sólo vistas con cara)
  if (F !== null && view !== 'side') {
    const ov = (x0, x1, y) => {
      for (let x = x0; x <= x1; x++) overlay.add(key(x, y));
    };
    const rv = (x0, x1, y) => {
      for (let x = x0; x <= x1; x++) reveal.add(key(x, y));
    };
    const fl = F - 4 + L; // primera columna útil a la izquierda (ojo)
    switch (p.bangs) {
      case 'straight':
        for (const y of [12, 13, 14]) ov(fl, F + 4, y);
        rv(F, F + 1, 15);
        break;
      case 'sideL':
        ov(fl, F + 4, 12);
        ov(fl, F + 3, 13);
        ov(fl, F + 1, 14);
        ov(fl + 1, F - 1, 15);
        rv(F, F + 1, 15);
        break;
      case 'sideR':
        ov(fl, F + 4, 12);
        ov(fl + 1, F + 4, 13);
        ov(F - 1, F + 4, 14);
        ov(F + 1, F + 3, 15);
        rv(F, F, 15);
        break;
      case 'center':
        rv(F, F, 10);
        rv(F - 1, F + 1, 11);
        rv(F - 2, F + 2, 12);
        rv(F - 3 + L, F + 3, 13);
        rv(F - 3 + L, F + 3, 14);
        rv(F, F + 1, 15);
        break;
      case 'curtain':
        rv(F - 1, F + 1, 11);
        rv(F - 2, F + 2, 12);
        rv(F - 2, F + 2, 13);
        rv(F - 3 + L, F + 3, 14);
        rv(F, F + 1, 15);
        break;
      case 'none':
        for (let y = 9; y <= 15; y++) {
          const [a, b] = BALD_ROWS[y];
          rv(Math.max(a + 1, F - 5 + L), Math.min(b - 1, F + 5), y);
        }
        break;
      case 'jagged':
        ov(fl, F + 4, 12);
        ov(fl, F + 4, 13);
        for (let x = fl; x <= F + 4; x++) if ((x + 1) % 2 === 0) overlay.add(key(x, 14));
        rv(F, F + 1, 15);
        break;
      default:
        break; // mechones de la referencia (ya incluidos en la cara)
    }
  }
  if (view === 'side') {
    if (p.bangs === 'none') for (let y = 9; y <= 12; y++) for (let x = 15; x <= 19; x++) if (BALD_ROWS[y] && x <= BALD_ROWS[y][1]) reveal.add(key(x, y));
    if (['straight', 'sideL', 'sideR', 'jagged'].includes(p.bangs)) for (let x = 16; x <= 19; x++) overlay.add(key(x, 12));
  }

  // ── Largo extra (melena larga / muy larga)
  if (p.len === 'long' || p.len === 'xlong') {
    const y1 = p.len === 'xlong' ? 25 : 22;
    if (back) {
      fill(front, 6, 18, 19, y1);
      fill(front, 7, 17, y1 + 1, y1 + 1);
    } else if (view === 'side') fill(behind, 6, 11, 19, y1);
    else {
      fill(behind, 5, 19, 19, y1);
      fill(behind, 6, 18, y1 + 1, y1 + 1);
    }
  }

  // ── Recogidos
  const tail = (set, x0, y0, y1, wide = true) => {
    const right = x0 > 12;
    fill(set, x0, x0 + 1, y0, y0 + 1);
    fill(set, x0 - (wide && !right ? 1 : 0), x0 + 1 + (wide && right ? 1 : 0), y0 + 2, y1 - 2);
    fill(set, x0, x0 + 1, y1 - 1, y1);
    set.add(key(x0 + (right ? 1 : 0), y1 + 1));
  };
  switch (p.tail) {
    case 'pony':
      if (back) {
        fill(front, 11, 13, 17, 22);
        ties.push([11, 17], [12, 17], [13, 17]);
      } else if (view === 'side') {
        fill(front, 3, 5, 10, 14);
        fill(front, 4, 6, 15, 19);
        fill(front, 5, 6, 20, 21);
        ties.push([4, 10], [5, 10]);
      } else if (view === 'front34') fill(behind, 3, 4, 12, 17);
      break;
    case 'lowpony':
      if (back) {
        fill(front, 11, 13, 18, 24);
        ties.push([11, 18], [12, 18], [13, 18]);
      } else if (view === 'side') {
        fill(behind, 5, 7, 16, 23);
        ties.push([6, 16]);
      }
      break;
    case 'sidepony':
      if (view === 'front') {
        tail(behind, 21, 11, 21);
        ties.push([21, 11], [22, 11]);
      } else if (view === 'back') {
        tail(front, 2, 11, 21);
        ties.push([2, 11], [3, 11]);
      } else if (view === 'front34') tail(behind, 21, 11, 21);
      else if (view === 'back34') tail(front, 2, 11, 21);
      break;
    case 'twintails':
    case 'lowtwins': {
      const y0 = p.tail === 'twintails' ? 11 : 15;
      const y1 = p.tail === 'twintails' ? 20 : 24;
      if (view === 'side') {
        tail(front, 3, y0, y1);
        ties.push([3, y0], [4, y0]);
      } else {
        const set = back ? front : behind;
        tail(set, 2, y0, y1);
        tail(set, 21, y0, y1);
        ties.push([2, y0], [3, y0], [21, y0], [22, y0]);
      }
      break;
    }
    case 'braid':
      if (back) {
        fill(front, 11, 13, 17, 25);
        fill(braid, 11, 13, 17, 25);
        ties.push([12, 25]);
      } else if (view === 'side') {
        fill(behind, 5, 6, 14, 24);
        fill(braid, 5, 6, 14, 24);
      } else if (view === 'front34') fill(behind, 3, 4, 15, 22);
      break;
    case 'twinbraids':
      if (view === 'side') {
        fill(front, 14, 15, 17, 24);
        fill(braid, 14, 15, 17, 24);
        ties.push([14, 24], [15, 24]);
      } else {
        fill(front, 5, 6, 17, 24);
        fill(front, 18, 19, 17, 24);
        fill(braid, 5, 6, 17, 24);
        fill(braid, 18, 19, 17, 24);
        ties.push([5, 24], [6, 24], [18, 24], [19, 24]);
      }
      break;
    default:
      break;
  }
  return { mask, behind, front, overlay, reveal, stubble, ties, braid };
}

// ───────────── Catálogo ─────────────

const LEN = { buzz: 'Rapado', short: 'Corto', mid: 'Media melena', bob: 'Melena corta', long: 'Melena larga', xlong: 'Muy largo' };
const BANGS = { ref: 'con mechones', straight: 'flequillo recto', sideL: 'flequillo de lado', sideR: 'flequillo al otro lado', center: 'raya al medio', curtain: 'flequillo cortina', none: 'peinado hacia atrás', jagged: 'flequillo desfilado' };
const VOL = { fluffy: 'esponjado', flat: 'pegado', wavy: 'ondulado', curly: 'rizado', afro: 'afro' };

function mk(gender, len, bangs, extra = {}, name = null) {
  const p = { len, bangs, vol: 'normal', top: 'none', tail: 'none', sides: 'normal', ...extra };
  let n = name;
  if (!n) {
    n = `${LEN[len]}${p.vol !== 'normal' ? ' ' + VOL[p.vol] : ''}, ${BANGS[bangs]}`;
  }
  return { gender, p, name: n };
}

function buildCatalog() {
  const list = [];
  const add = (...e) => list.push(mk(...e));
  // ── Hombre
  for (const b of ['ref', 'straight', 'sideL', 'sideR', 'none', 'center', 'jagged', 'curtain']) add('h', 'short', b, b === 'ref' ? { top: 'ahoge' } : {});
  add('h', 'buzz', 'none', {}, 'Rapado al ras');
  add('h', 'buzz', 'none', { top: 'spikes' }, 'Rapado con puntas');
  for (const b of ['ref', 'straight', 'sideL', 'sideR', 'center', 'curtain', 'jagged']) add('h', 'mid', b);
  for (const b of ['ref', 'center', 'sideL', 'straight']) add('h', 'bob', b);
  add('h', 'long', 'center');
  add('h', 'long', 'straight');
  add('h', 'xlong', 'center');
  for (const len of ['short', 'mid']) for (const b of ['straight', 'none', 'center']) add('h', len, b, { vol: 'curly' });
  add('h', 'short', 'none', { vol: 'afro' }, 'Afro');
  add('h', 'short', 'straight', { vol: 'afro' }, 'Afro con flequillo');
  for (const b of ['straight', 'sideL', 'ref']) add('h', 'short', b, { vol: 'fluffy' });
  add('h', 'mid', 'center', { vol: 'wavy' });
  add('h', 'mid', 'sideL', { vol: 'wavy' });
  add('h', 'short', 'none', { sides: 'shaved' }, 'Undercut hacia atrás');
  add('h', 'short', 'sideL', { sides: 'shaved' }, 'Undercut de lado');
  add('h', 'short', 'straight', { sides: 'shaved' }, 'Undercut con flequillo');
  add('h', 'short', 'none', { sides: 'shaved', top: 'spikes' }, 'Undercut de punta');
  add('h', 'buzz', 'none', { sides: 'shaved', top: 'mohawk' }, 'Cresta');
  add('h', 'short', 'none', { top: 'quiff' }, 'Tupé');
  add('h', 'short', 'sideL', { top: 'quiff' }, 'Tupé de lado');
  add('h', 'buzz', 'none', { sides: 'shaved', top: 'topknot' }, 'Chonguito samurái');
  add('h', 'mid', 'center', { top: 'bun' }, 'Moño masculino');
  add('h', 'long', 'center', { tail: 'lowpony' }, 'Coleta baja');
  add('h', 'short', 'straight', { vol: 'flat' });
  add('h', 'short', 'none', { vol: 'flat' });
  add('h', 'mid', 'jagged', { top: 'spikes' }, 'Puntas desfiladas');
  add('h', 'short', 'jagged', { top: 'spikes' }, 'De punta');
  add('h', 'long', 'center', { tail: 'braid' }, 'Trenza larga');
  add('h', 'none', 'none', {}, 'Calvo');
  // ── Mujer
  for (const b of ['ref', 'straight', 'sideL', 'sideR', 'center', 'curtain', 'jagged', 'none']) add('m', 'bob', b, b === 'ref' ? { top: 'ahoge' } : {});
  for (const b of ['ref', 'straight', 'sideL', 'sideR', 'center', 'curtain']) add('m', 'long', b);
  for (const b of ['straight', 'center', 'sideL']) add('m', 'xlong', b);
  for (const b of ['ref', 'straight', 'sideL', 'center']) add('m', 'mid', b);
  for (const b of ['sideL', 'sideR', 'straight']) add('m', 'short', b, {}, `Pixie, ${BANGS[b]}`);
  for (const b of ['ref', 'straight', 'none', 'sideL']) add('m', 'bob', b, { tail: 'pony' }, `Coleta alta, ${BANGS[b]}`);
  for (const b of ['center', 'straight']) add('m', 'long', b, { tail: 'lowpony' }, `Coleta baja, ${BANGS[b]}`);
  for (const b of ['straight', 'ref']) add('m', 'bob', b, { tail: 'sidepony' }, `Coleta lateral, ${BANGS[b]}`);
  for (const b of ['ref', 'straight', 'center']) add('m', 'bob', b, { tail: 'twintails' }, `Dos coletas, ${BANGS[b]}`);
  for (const b of ['straight', 'center']) add('m', 'bob', b, { tail: 'lowtwins' }, `Dos coletas bajas, ${BANGS[b]}`);
  for (const b of ['straight', 'center']) add('m', 'long', b, { tail: 'braid' }, `Trenza, ${BANGS[b]}`);
  for (const b of ['straight', 'center']) add('m', 'bob', b, { tail: 'twinbraids' }, `Dos trenzas, ${BANGS[b]}`);
  for (const b of ['ref', 'straight', 'none']) add('m', 'bob', b, { top: 'bun' }, `Moño alto, ${BANGS[b]}`);
  for (const b of ['straight', 'ref']) add('m', 'bob', b, { top: 'doublebun' }, `Dos moños, ${BANGS[b]}`);
  for (const b of ['straight', 'center']) add('m', 'long', b, { vol: 'curly' });
  for (const b of ['ref', 'none']) add('m', 'bob', b, { vol: 'curly' });
  add('m', 'bob', 'none', { vol: 'afro' }, 'Afro');
  add('m', 'bob', 'straight', { vol: 'afro' }, 'Afro con flequillo');
  add('m', 'bob', 'center', { vol: 'afro', top: 'bun' }, 'Afro con moño');
  for (const b of ['center', 'sideL']) add('m', 'long', b, { vol: 'wavy' });
  add('m', 'bob', 'straight', { vol: 'wavy' });
  add('m', 'bob', 'ref', { vol: 'fluffy' });
  add('m', 'buzz', 'none', {}, 'Rapado');
  add('m', 'short', 'sideL', { sides: 'shaved' }, 'Undercut de lado');
  add('m', 'xlong', 'curtain', { vol: 'wavy' });
  return list.map((e, i) => ({ id: (e.gender === 'h' ? 'h' : 'm') + String(i).padStart(2, '0'), ...e }));
}

export const HAIR_CATALOG = buildCatalog();
const BY_ID = new Map(HAIR_CATALOG.map((e) => [e.id, e]));

/** Peinados disponibles para un género ('hombre' | 'mujer'). */
export function hairsFor(gender) {
  const g = gender === 'mujer' ? 'm' : 'h';
  return HAIR_CATALOG.filter((e) => e.gender === g);
}

/** Compatibilidad con los nombres de peinado de versiones anteriores. */
const LEGACY = {
  short: { len: 'short', bangs: 'ref' },
  bob: { len: 'bob', bangs: 'ref', top: 'ahoge' },
  long: { len: 'long', bangs: 'ref', top: 'ahoge' },
  ponytail: { len: 'bob', bangs: 'ref', tail: 'pony' },
  twintails: { len: 'bob', bangs: 'ref', tail: 'twintails' },
  bun: { len: 'bob', bangs: 'ref', top: 'bun' },
  curly: { len: 'bob', bangs: 'ref', vol: 'curly' },
  spiky: { len: 'short', bangs: 'ref', top: 'spikes' },
  buzz: { len: 'buzz', bangs: 'none' },
  bald: { len: 'none', bangs: 'none' },
};

export function hairParams(style) {
  const e = BY_ID.get(style);
  const base = { len: 'bob', bangs: 'ref', vol: 'normal', top: 'none', tail: 'none', sides: 'normal' };
  if (e) return e.p;
  if (LEGACY[style]) return { ...base, ...LEGACY[style] };
  return base;
}

export function hairName(style) {
  return BY_ID.get(style)?.name || style;
}
