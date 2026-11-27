import { describe, it, expect } from 'vitest';
import { JOBS, makeMinigame, checkRound, minigameScore, minigameBonus, tasksAvailable, lockpickMultiplier, MINIGAMES } from '../shared/src/index.js';

describe('minijuegos de los trabajos', () => {
  it('cada trabajo tiene su minijuego con rondas válidas', () => {
    for (const job of Object.keys(JOBS)) {
      expect(MINIGAMES[job], job).toBeTruthy();
      for (let seed = 1; seed < 40; seed++) {
        const rounds = makeMinigame(job, seed, seed % 4);
        expect(rounds.length, job).toBeGreaterThanOrEqual(2);
        for (const r of rounds) {
          if (r.type === 'choice') {
            expect(r.options).toContain(r.answer);
            expect(new Set(r.options).size).toBe(r.options.length);
            expect(checkRound(r, r.answer)).toBe(true);
            expect(checkRound(r, r.options.find((o) => o !== r.answer))).toBe(false);
          } else if (r.type === 'sequence') {
            for (const a of r.answer) expect(r.pool).toContain(a);
            expect(checkRound(r, r.answer)).toBe(true);
            expect(checkRound(r, r.answer.slice(1))).toBe(false);
          } else {
            expect(r.zone[0]).toBeGreaterThan(0);
            expect(r.zone[1]).toBeLessThan(1);
            expect(checkRound(r, (r.zone[0] + r.zone[1]) / 2)).toBe(true);
            expect(checkRound(r, r.zone[1] + 0.05)).toBe(false);
          }
        }
      }
    }
  });

  it('el cambio y las sumas son correctos', () => {
    const r = makeMinigame('profesor', 5);
    for (const q of r) {
      const [, a, op, b, shown] = q.prompt.match(/(\d+) (.) (\d+) = (-?\d+)/);
      const real = op === '+' ? +a + +b : op === '×' ? a * b : a - b;
      expect(q.answer.startsWith('Correcto')).toBe(real === +shown);
    }
  });

  it('pago extra y tareas por turno', () => {
    expect(minigameScore([true, true, false, true])).toBe(0.75);
    expect(minigameBonus('barista', 0, 1)).toBe(Math.round(45 * 1.5));
    expect(minigameBonus('barista', 0, 0)).toBe(0);
    expect(tasksAvailable(0, 0)).toBe(1);
    expect(tasksAvailable(4.5, 1)).toBe(2);
    expect(tasksAvailable(10, 3)).toBe(0);
    expect(lockpickMultiplier(1)).toBeCloseTo(1.3);
  });
});
