import { h, icon, modal, uiRoot } from './dom.js';
import { toast } from './Toast.js';
import { JOBS, JOB_IDS, ROBBERY_TARGETS, BUILDING_DEFS, levelTitle, jobTitle, nextLevelAt, canTakeJob, fmtHour, sentenceHours, bailFor, makeExam, gradeExam, examBlocked, hasExam, EXAM_PASS, EXAM_QUESTIONS } from '@vida/shared';

const money = (v) => '§ ' + Math.round(v).toLocaleString('es');

function fmtDuration(min) {
  const hh = Math.floor(min / 60);
  const mm = Math.floor(min % 60);
  return hh ? `${hh} h ${String(mm).padStart(2, '0')} min` : `${mm} min`;
}

/**
 * Panel «Trabajo»: empleo actual (sueldo, horario, ascensos), carrera de ladrón
 * y bolsa de trabajo para cambiar de empleo.
 */
export function openJobs(scene) {
  const cr = scene.careers;
  const gender = scene.player.appearance.gender;
  const m = modal('Trabajo', { wide: true });
  const render = () => {
    m.body.innerHTML = '';
    const c = cr.career;
    const J = cr.job;

    // ── Empleo actual
    if (J) {
      const next = nextLevelAt(c.job, c.level);
      const progress = J.criminal ? c.xp || 0 : c.shifts || 0;
      const prevAt = J.criminal ? J.levels[c.level].xp : J.levels[c.level].shifts;
      const pct = next === null ? 100 : Math.round(((progress - prevAt) / (next - prevAt)) * 100);
      const rows = [];
      if (J.criminal) {
        rows.push(
          h('div', { class: 'job-stat' }, h('b', {}, String(c.xp || 0)), h('span', {}, 'golpes con éxito')),
          h('div', { class: 'job-stat' }, h('b', {}, String(cr.crime.arrests || 0)), h('span', {}, 'arrestos')),
          h('div', { class: 'job-stat' }, h('b', {}, `${Math.round(Math.min(90, 60 + 8 * c.level))} %`), h('span', {}, 'éxito con carteras'))
        );
      } else {
        rows.push(
          h('div', { class: 'job-stat' }, h('b', {}, money(J.levels[c.level].pay) + '/h'), h('span', {}, 'sueldo')),
          h('div', { class: 'job-stat' }, h('b', {}, `${fmtHour(J.start)}–${fmtHour(J.end)}`), h('span', {}, 'horario (todos los días)')),
          h('div', { class: 'job-stat' }, h('b', {}, money(c.earned || 0)), h('span', {}, 'ganado en total'))
        );
      }
      const work = cr.workplaces(scene.player.x, scene.player.y)[0];
      m.body.append(
        h(
          'div',
          { class: 'job-current' + (J.criminal ? ' criminal' : '') },
          h('div', { class: 'job-head' }, h('div', {}, h('div', { class: 'job-title' }, levelTitle(c.job, c.level, gender)), h('div', { class: 'muted' }, J.criminal ? 'Carrera ilegal' : `${jobTitle(c.job, gender)} · ${BUILDING_DEFS[J.place]?.label || ''}`)), h('span', { class: 'badge' + (J.criminal ? ' warn' : '') }, `Nivel ${c.level + 1}/4`)),
          h('div', { class: 'job-stats' }, ...rows),
          h(
            'div',
            { class: 'job-progress' },
            h('div', { class: 'bar' }, h('i', { style: { width: Math.max(0, Math.min(100, pct)) + '%' } })),
            h('span', { class: 'muted' }, next === null ? 'Nivel máximo alcanzado' : J.criminal ? `${next - progress} golpe(s) más para ${levelTitle(c.job, c.level + 1, gender).toLowerCase()}` : `${next - progress} turno(s) más para ${levelTitle(c.job, c.level + 1, gender).toLowerCase()}`)
          ),
          J.criminal
            ? h(
                'div',
                { class: 'muted small' },
                'Acércate a la puerta de una tienda o banco y pulsa E para asaltarlo. Habla con un vecino para robarle la cartera. Si te atrapan con estrellas de búsqueda, irás a la cárcel. Pierdes a la policía alejándote de los agentes.'
              )
            : h('div', { class: 'muted small' }, 'Ve a la puerta de tu lugar de trabajo durante tu horario y pulsa E. Completar el turno da un 10 % extra; cada turno completo cuenta para ascender.'),
          h(
            'div',
            { class: 'row-end' },
            h('button', { class: 'btn ghost danger', onclick: () => (cr.quitJob(), render()) }, 'Renunciar'),
            work
              ? h(
                  'button',
                  {
                    class: 'btn primary',
                    onclick: () => {
                      m.close();
                      scene.player.goTo(work.door.x, work.door.y);
                      scene.markerPos = { x: work.door.x, y: work.door.y };
                      scene.markerT = 1;
                    },
                  },
                  icon('play'),
                  `Ir a ${work.name}`
                )
              : null
          )
        )
      );
    } else m.body.append(h('p', { class: 'muted' }, 'No tienes trabajo. Elige uno de la bolsa de trabajo: cada empleo tiene su horario, su sueldo y cuatro niveles de ascenso.'));

    // ── Bolsa de trabajo
    m.body.append(h('h3', { class: 'section-title' }, 'Bolsa de trabajo'));
    const grid = h('div', { class: 'job-grid' });
    for (const id of JOB_IDS) {
      const O = JOBS[id];
      const why = canTakeJob(id, cr.crime, scene.clock.day) || (hasExam(id) ? examBlocked(c, id, scene.clock.day) : null);
      const mine = c.job === id;
      const pays = O.criminal ? 'Botines: tiendas y bancos' : `${money(O.levels[0].pay)}–${money(O.levels[3].pay)}/h`;
      grid.append(
        h(
          'div',
          { class: 'job-card' + (O.criminal ? ' criminal' : '') + (mine ? ' mine' : '') },
          h('div', { class: 'job-title' }, jobTitle(id, gender), O.criminal ? h('span', { class: 'badge warn' }, 'Ilegal') : null),
          h('div', { class: 'muted small' }, O.criminal ? 'Sin horario · cuidado con la policía' : `${BUILDING_DEFS[O.place]?.label} · ${fmtHour(O.start)}–${fmtHour(O.end)}`),
          h('div', { class: 'job-pay' }, pays),
          h(
            'button',
            {
              class: 'btn small' + (mine ? ' ghost' : O.criminal ? ' danger' : ' primary'),
              disabled: mine || !!why,
              title: why || '',
              onclick: () => {
                if (c.job && !confirmSwitch(c, id)) return;
                // los empleos legales piden aprobar un examen
                if (hasExam(id)) {
                  m.close();
                  openExam(scene, id);
                  return;
                }
                if (cr.takeJob(id)) render();
              },
            },
            mine ? 'Tu trabajo' : why ? 'No disponible' : hasExam(id) ? 'Hacer examen' : 'Aceptar'
          ),
          why && !mine ? h('div', { class: 'job-why' }, why) : null
        )
      );
    }
    m.body.append(grid);
    if (c.job === 'ladron') {
      m.body.append(h('h3', { class: 'section-title' }, 'Golpes posibles'));
      const list = h('div', { class: 'heist-list' });
      for (const [type, T] of Object.entries(ROBBERY_TARGETS)) {
        list.append(
          h(
            'div',
            { class: 'heist' + (c.level < T.minLevel ? ' locked' : '') },
            h('b', {}, BUILDING_DEFS[type]?.label || type),
            h('span', {}, `${money(T.loot[0])}–${money(T.loot[1])}`),
            h('span', { class: 'stars' }, '★'.repeat(T.stars)),
            h('span', { class: 'muted small' }, c.level < T.minLevel ? `Requiere ${levelTitle('ladron', T.minLevel, gender).toLowerCase()}` : `Cárcel: ${sentenceHours(T.stars)} h · fianza ${money(bailFor(T.stars))}`)
          )
        );
      }
      m.body.append(list);
    }
  };
  // confirmación en línea (sin diálogos del navegador)
  let pendingSwitch = null;
  const confirmSwitch = (c, id) => {
    if (pendingSwitch === id) {
      pendingSwitch = null;
      return true;
    }
    pendingSwitch = id;
    toast(`Cambiar de trabajo reinicia tu progreso como ${levelTitle(c.job, c.level, gender).toLowerCase()}. Pulsa «Aceptar» otra vez para confirmar.`, 'warn', 4200);
    return false;
  };
  render();
  return m;
}

/** Panel mientras el jugador trabaja dentro del edificio (el tiempo pasa rápido). */
export class WorkOverlay {
  constructor({ place, title, from, end, onLeave, task, onTask }) {
    this.from = from;
    this.end = end;
    this.taskBtn = h('button', { class: 'btn primary wo-task', onclick: onTask, style: { display: 'none' } }, '');
    this.taskName = task;
    this.bar = h('i');
    this.info = h('div', { class: 'muted' });
    this.payEl = h('b', { class: 'price-tag small' }, '§ 0');
    this.el = h(
      'div',
      { class: 'work-overlay panel' },
      h('div', { class: 'wo-head' }, icon('briefcase', 22), h('div', {}, h('div', { class: 'wo-title' }, `Trabajando en ${place}`), h('div', { class: 'muted' }, title))),
      h('div', { class: 'bar' }, this.bar),
      h('div', { class: 'wo-row' }, this.info, this.payEl),
      this.taskBtn,
      h('button', { class: 'btn ghost', onclick: onLeave }, 'Salir antes')
    );
    uiRoot().append(this.el);
  }

  update({ hour, worked, pay, tasks = 0, bonus = 0 }) {
    const total = this.end - this.from;
    this.taskBtn.style.display = tasks > 0 && this.taskName ? '' : 'none';
    const label = `⭐ Tarea: ${this.taskName}${tasks > 1 ? ` (${tasks})` : ''}`;
    if (this.taskBtn.textContent !== label) this.taskBtn.textContent = label;
    pay += bonus;
    this.bar.style.width = Math.min(100, (worked / total) * 100) + '%';
    this.info.textContent = `${fmtHour(hour)} · termina a las ${fmtHour(this.end)}`;
    this.payEl.textContent = money(pay);
  }

  close() {
    this.el.remove();
  }
}

/** Pantalla de la cárcel: cuenta atrás de la condena y opción de pagar la fianza. */
export class JailOverlay {
  constructor({ station, stars, fine, bail, canPay, onBail, onAsk }) {
    this.canPay = canPay;
    this.left = h('b', { class: 'jail-left' }, '');
    this.payBtn = h('button', { class: 'btn primary small', onclick: onBail }, `Pagar fianza (${money(bail)})`);
    this.el = h(
      'div',
      { class: 'jail-card panel' },
      h('div', { class: 'jail-bars' }),
      h('div', { class: 'jail-title' }, `🔒 En la cárcel · ${'★'.repeat(stars)}`),
      h('div', { class: 'muted small' }, `${station}${fine ? ` · multa ${money(fine)}` : ''}`),
      h('div', { class: 'jail-time' }, h('span', { class: 'muted small' }, 'Condena: '), this.left),
      h('div', { class: 'jail-btns' }, this.payBtn, h('button', { class: 'btn small', onclick: onAsk }, 'Pedir ayuda')),
      h('div', { class: 'muted small' }, 'Puedes caminar por la cárcel y hablar con los presos.')
    );
    uiRoot().append(this.el);
  }

  update(minutesLeft) {
    this.left.textContent = fmtDuration(minutesLeft);
    this.payBtn.disabled = !this.canPay();
  }

  close() {
    this.el.remove();
  }
}

/**
 * Examen para conseguir un empleo: 5 preguntas, hay que acertar 4.
 * Si apruebas te contratan; si suspendes, puedes repetirlo mañana.
 */
export function openExam(scene, jobId) {
  const cr = scene.careers;
  const gender = scene.player.appearance.gender;
  const blocked = examBlocked(cr.career, jobId, scene.clock.day) || canTakeJob(jobId, cr.crime, scene.clock.day);
  if (blocked) return toast(blocked, 'warn', 3200);
  const exam = makeExam(jobId, Math.floor(Math.random() * 1e9));
  const answers = [];
  const m = modal(`Examen: ${jobTitle(jobId, gender)}`, { medium: true });
  const intro = () => {
    m.body.innerHTML = '';
    m.body.append(
      h('p', {}, `Para trabajar como ${jobTitle(jobId, gender).toLowerCase()} tienes que aprobar este examen.`),
      h('ul', { class: 'exam-rules' }, h('li', {}, `${EXAM_QUESTIONS} preguntas de opción múltiple.`), h('li', {}, `Apruebas con ${EXAM_PASS} respuestas correctas.`), h('li', {}, 'Si suspendes, podrás repetirlo mañana.')),
      h('div', { class: 'row-end' }, h('button', { class: 'btn ghost', onclick: m.close }, 'Ahora no'), h('button', { class: 'btn primary', onclick: () => ask(0) }, 'Empezar'))
    );
  };
  const ask = (i) => {
    if (i >= exam.length) return finish();
    const q = exam[i];
    m.body.innerHTML = '';
    const bar = h('div', { class: 'bar' }, h('i', { style: { width: (i / exam.length) * 100 + '%' } }));
    const opts = h('div', { class: 'exam-opts' });
    q.options.forEach((o, k) =>
      opts.append(
        h(
          'button',
          {
            class: 'choice',
            onclick: (e) => {
              answers[i] = k;
              opts.querySelectorAll('button').forEach((b) => (b.disabled = true));
              const ok = k === q.answer;
              e.currentTarget.classList.add(ok ? 'right' : 'wrong');
              if (!ok) opts.children[q.answer].classList.add('right');
              setTimeout(() => ask(i + 1), ok ? 650 : 1300);
            },
          },
          h('span', { class: 'keycap small' }, String.fromCharCode(65 + k)),
          h('span', { class: 'choice-label' }, o)
        )
      )
    );
    m.body.append(h('div', { class: 'muted small' }, `Pregunta ${i + 1} de ${exam.length}`), bar, h('p', { class: 'exam-q' }, q.q), opts);
  };
  const finish = () => {
    const r = gradeExam(exam, answers);
    m.body.innerHTML = '';
    if (r.passed) {
      m.body.append(h('div', { class: 'exam-result pass' }, h('div', { class: 'exam-score' }, `${r.correct}/${r.total}`), h('h3', {}, '¡Aprobaste!')), h('p', {}, 'Estás contratado. Ve a tu lugar de trabajo en tu horario y entra a trabajar.'));
      cr.takeJob(jobId);
      m.body.append(h('div', { class: 'row-end' }, h('button', { class: 'btn primary', onclick: m.close }, 'Genial')));
    } else {
      cr.career.examFails = { ...(cr.career.examFails || {}), [jobId]: scene.clock.day };
      scene.saveGame();
      m.body.append(h('div', { class: 'exam-result fail' }, h('div', { class: 'exam-score' }, `${r.correct}/${r.total}`), h('h3', {}, 'No aprobaste')), h('p', {}, `Necesitabas ${EXAM_PASS} respuestas correctas. Estudia un poco y vuelve a intentarlo mañana.`));
      m.body.append(h('div', { class: 'row-end' }, h('button', { class: 'btn', onclick: m.close }, 'Entendido')));
    }
  };
  intro();
  return m;
}
