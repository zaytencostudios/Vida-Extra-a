import { describe, it, expect } from 'vitest';
import {
  generateCity,
  JOBS,
  JOB_IDS,
  emptyCareer,
  emptyCrime,
  normalizeCareer,
  canTakeJob,
  shiftStatus,
  finishShift,
  levelForProgress,
  nextLevelAt,
  ROBBERY_TARGETS,
  robberyBlocked,
  robberyLoot,
  robberySeconds,
  addHeist,
  registerArrest,
  sentenceHours,
  arrestFine,
  bailFor,
  chasersFor,
  pickpocketChance,
  POLICE_CLEAN_DAYS,
} from '../shared/src/index.js';

const map = generateCity();

describe('trabajos', () => {
  it('cada trabajo legal tiene un edificio en la ciudad donde trabajar', () => {
    for (const id of JOB_IDS) {
      const J = JOBS[id];
      if (J.criminal) continue;
      const places = map.objects.filter((o) => o.cat === 'building' && o.type === J.place && o.door);
      expect(places.length, id).toBeGreaterThan(0);
      expect(J.end).toBeGreaterThan(J.start);
    }
  });

  it('el sueldo sube con cada nivel', () => {
    for (const id of JOB_IDS) {
      const L = JOBS[id].levels;
      expect(L.length).toBe(4);
      if (JOBS[id].criminal) continue;
      for (let i = 1; i < L.length; i++) expect(L[i].pay).toBeGreaterThan(L[i - 1].pay);
    }
  });

  it('el turno sólo se puede empezar en horario y una vez al día', () => {
    const c = { ...emptyCareer(), job: 'barista' };
    expect(shiftStatus(c, 1, 6).ok).toBe(false);
    const s = shiftStatus(c, 1, 9);
    expect(s.ok).toBe(true);
    expect(s.hours).toBe(5);
    expect(shiftStatus(c, 1, 13.8).ok).toBe(false);
    expect(shiftStatus({ ...c, lastShiftDay: 1 }, 1, 9).ok).toBe(false);
    expect(shiftStatus({ ...c, job: 'ladron' }, 1, 9).ok).toBe(false);
  });

  it('asciende al completar los turnos necesarios y cobra por horas', () => {
    let c = { ...emptyCareer(), job: 'programador' };
    let promoted = 0;
    for (let d = 1; d <= 15; d++) {
      const r = finishShift(c, d, 8, true);
      expect(r.pay).toBe(Math.round(JOBS.programador.levels[c.level].pay * 8 * 1.1));
      if (r.promoted) promoted++;
      c = r.career;
    }
    expect(c.level).toBe(3);
    expect(promoted).toBe(3);
    expect(nextLevelAt('programador', 3)).toBeNull();
    // un turno muy corto paga, pero no cuenta para ascender
    const short = finishShift({ ...emptyCareer(), job: 'barista' }, 1, 1, false);
    expect(short.career.shifts).toBe(0);
    expect(short.pay).toBe(45);
  });

  it('la policía no contrata a quien fue arrestado hace poco', () => {
    const crime = { ...emptyCrime(), lastArrestDay: 10 };
    expect(canTakeJob('policia', crime, 11)).toBeTruthy();
    expect(canTakeJob('policia', crime, 10 + POLICE_CLEAN_DAYS)).toBeNull();
    expect(canTakeJob('ladron', crime, 11)).toBeNull();
  });

  it('normaliza datos guardados inválidos', () => {
    expect(normalizeCareer({ job: 'astronauta', level: 9 })).toMatchObject({ job: null, level: 0 });
    expect(normalizeCareer({ job: 'medico', level: 9 }).level).toBe(3);
  });
});

describe('ladrones y policía', () => {
  const bank = map.objects.find((o) => o.type === 'bank');
  const shop = map.objects.find((o) => o.type === 'supermarket');
  const thief = { ...emptyCareer(), job: 'ladron' };

  it('hay bancos y comisarías en la ciudad', () => {
    expect(map.objects.filter((o) => o.type === 'bank' && o.door).length).toBeGreaterThan(0);
    expect(map.objects.filter((o) => o.type === 'police' && o.door).length).toBeGreaterThan(0);
  });

  it('sólo los ladrones asaltan, el banco exige experiencia y hay enfriamiento', () => {
    expect(robberyBlocked(shop, emptyCareer(), emptyCrime(), 1)).toBeTruthy();
    expect(robberyBlocked(shop, thief, emptyCrime(), 1)).toBeNull();
    expect(robberyBlocked(bank, thief, emptyCrime(), 1)).toMatch(/Ladrón de tiendas/);
    expect(robberyBlocked(bank, { ...thief, level: 1 }, emptyCrime(), 1)).toBeNull();
    const crime = { ...emptyCrime(), cooldowns: { [shop.id]: 3 } };
    expect(robberyBlocked(shop, thief, crime, 2)).toBeTruthy();
    expect(robberyBlocked(shop, thief, crime, 3)).toBeNull();
    expect(robberyBlocked({ type: 'house', id: 1 }, thief, emptyCrime(), 1)).toBeTruthy();
  });

  it('el botín está en rango y crece con el nivel', () => {
    const [a, b] = ROBBERY_TARGETS.bank.loot;
    expect(robberyLoot('bank', 0, 0)).toBe(a);
    expect(robberyLoot('bank', 0, 0.999)).toBeLessThanOrEqual(b);
    expect(robberyLoot('bank', 3, 0.5)).toBeGreaterThan(robberyLoot('bank', 0, 0.5));
    expect(robberySeconds('bank', 3)).toBeLessThan(robberySeconds('bank', 0));
    expect(pickpocketChance(3)).toBeGreaterThan(pickpocketChance(0));
  });

  it('los golpes suben de nivel al ladrón', () => {
    let c = thief;
    for (let i = 0; i < 16; i++) c = addHeist(c).career;
    expect(c.level).toBe(3);
    expect(levelForProgress('ladron', 3)).toBe(1);
  });

  it('el arresto aplica condena, multa y fianza proporcionales', () => {
    const r = registerArrest(emptyCrime(), 5, 4, 5 * 1440 + 600);
    expect(r.arrests).toBe(1);
    expect(r.lastArrestDay).toBe(5);
    expect(r.jail.until - (5 * 1440 + 600)).toBe(sentenceHours(4) * 60);
    expect(sentenceHours(5)).toBeGreaterThan(sentenceHours(1));
    expect(arrestFine(3, 100)).toBe(100);
    expect(arrestFine(1, 99999)).toBe(300);
    expect(bailFor(4)).toBeGreaterThan(bailFor(1));
    expect(chasersFor(0)).toBe(0);
    expect(chasersFor(5)).toBeGreaterThan(chasersFor(1));
  });
});

import { makeExam, gradeExam, examBlocked, hasExam, EXAM_PASS } from '../shared/src/index.js';
describe('exámenes de trabajo', () => {
  it('todos los empleos legales tienen examen con respuestas válidas', () => {
    for (const id of JOB_IDS) {
      if (JOBS[id].criminal) {
        expect(hasExam(id)).toBe(false);
        continue;
      }
      expect(hasExam(id), id).toBe(true);
      for (let seed = 1; seed < 30; seed++) {
        const ex = makeExam(id, seed);
        expect(ex).toHaveLength(5);
        expect(new Set(ex.map((q) => q.q)).size, `${id} preguntas repetidas`).toBe(5);
        for (const q of ex) {
          expect(q.options.length).toBeGreaterThanOrEqual(3);
          expect(q.answer).toBeGreaterThanOrEqual(0);
          expect(q.answer).toBeLessThan(q.options.length);
          expect(new Set(q.options).size, `${id}: opciones repetidas en «${q.q}»`).toBe(q.options.length);
        }
      }
    }
  });

  it('se aprueba con 4 de 5 y se repite al día siguiente', () => {
    const ex = makeExam('policia', 3);
    const good = ex.map((q) => q.answer);
    expect(gradeExam(ex, good)).toMatchObject({ correct: 5, passed: true });
    const oneWrong = [...good];
    oneWrong[0] = (oneWrong[0] + 1) % ex[0].options.length;
    expect(gradeExam(ex, oneWrong).passed).toBe(EXAM_PASS <= 4);
    const twoWrong = [...oneWrong];
    twoWrong[1] = (twoWrong[1] + 1) % ex[1].options.length;
    expect(gradeExam(ex, twoWrong).passed).toBe(false);
    expect(examBlocked({ examFails: { policia: 5 } }, 'policia', 5)).toBeTruthy();
    expect(examBlocked({ examFails: { policia: 5 } }, 'policia', 6)).toBeNull();
    expect(makeExam('cajero', 2)[4].q).toMatch(/cambio/);
  });
});
