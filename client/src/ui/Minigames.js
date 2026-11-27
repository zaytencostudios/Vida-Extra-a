import { checkRound, minigameScore, MINIGAME_SECONDS } from '@vida/shared';
import { h, modal } from './dom.js';

/**
 * Ventana de minijuego (tareas de los trabajos y la caja fuerte del ladrón).
 * rounds: ver shared/src/minigames.js.  result(score) → texto del premio.
 * onDone(score) se llama una sola vez (score = null si se abandona).
 */
export function openMinigame({ title, help, rounds, result, onDone }) {
  let finished = false;
  let timers = [];
  let raf = 0;
  const clear = () => {
    timers.forEach(clearTimeout);
    timers.forEach(clearInterval);
    timers = [];
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey);
  };
  let onKey = () => {};
  const done = (score) => {
    if (finished) return;
    finished = true;
    clear();
    onDone(score);
  };
  const m = modal(title, { medium: true, onClose: () => done(null) });
  m.el.classList.add('minigame');
  const results = [];

  const intro = () => {
    m.body.innerHTML = '';
    m.body.append(
      h('p', {}, help),
      h('p', { class: 'muted small' }, `${rounds.length} rondas. Cuantas más aciertes, más cobras.`),
      h('div', { class: 'row-end' }, h('button', { class: 'btn ghost', onclick: m.close }, 'Ahora no'), h('button', { class: 'btn primary', onclick: () => play(0) }, '¡Empezar!'))
    );
  };

  const header = (i, r) => {
    const dots = h('div', { class: 'mg-dots' }, ...rounds.map((_, k) => h('i', { class: k < i ? (results[k] ? 'ok' : 'ko') : k === i ? 'cur' : '' })));
    return [dots, h('p', { class: 'exam-q' }, r.prompt)];
  };

  /** barra de tiempo; al acabar cuenta como fallo */
  const timeBar = (i, secs) => {
    const bar = h('i', { style: { width: '100%' } });
    const start = performance.now();
    const t = setInterval(() => {
      const left = 1 - (performance.now() - start) / (secs * 1000);
      bar.style.width = Math.max(0, left * 100) + '%';
      if (left <= 0) answer(i, false);
    }, 100);
    timers.push(t);
    return h('div', { class: 'bar mg-time' }, bar);
  };

  let answered = -1;
  const answer = (i, ok, delay = ok ? 600 : 1200) => {
    if (answered >= i) return;
    answered = i;
    results[i] = ok;
    clear();
    timers.push(setTimeout(() => play(i + 1), delay));
  };

  const play = (i) => {
    if (finished) return;
    if (i >= rounds.length) return finish();
    clear();
    const r = rounds[i];
    m.body.innerHTML = '';
    m.body.append(...header(i, r));
    if (r.type === 'choice') {
      const opts = h('div', { class: 'exam-opts' + (r.code ? ' mg-code' : '') });
      r.options.forEach((o, k) =>
        opts.append(
          h(
            'button',
            {
              class: 'choice',
              onclick: (e) => {
                if (answered >= i) return;
                const ok = checkRound(r, o);
                opts.querySelectorAll('button').forEach((b) => (b.disabled = true));
                e.currentTarget.classList.add(ok ? 'right' : 'wrong');
                if (!ok) opts.children[r.options.indexOf(r.answer)].classList.add('right');
                answer(i, ok);
              },
            },
            h('span', { class: 'keycap small' }, String(k + 1)),
            h('span', { class: 'choice-label' }, o)
          )
        )
      );
      onKey = (e) => {
        const k = +e.key - 1;
        if (k >= 0 && k < r.options.length) opts.children[k].click();
      };
      window.addEventListener('keydown', onKey);
      m.body.append(timeBar(i, MINIGAME_SECONDS), opts);
    } else if (r.type === 'sequence') {
      const picked = [];
      const slots = h('div', { class: 'mg-slots' });
      const recipe = h('div', { class: 'mg-recipe' }, ...r.answer.map((a, k) => h('span', { class: 'badge' }, `${k + 1}. ${a}`)));
      const pool = h('div', { class: 'mg-pool' });
      const renderSlots = () => {
        slots.innerHTML = '';
        r.answer.forEach((_, k) => slots.append(h('span', { class: 'mg-slot' + (picked[k] ? ' full' : '') }, picked[k] || '?')));
      };
      const press = (item, btn) => {
        if (answered >= i || pool.classList.contains('locked')) return;
        const k = picked.length;
        picked.push(item);
        renderSlots();
        if (item !== r.answer[k]) {
          btn.classList.add('wrong');
          return answer(i, false);
        }
        btn.classList.add('right');
        timers.push(setTimeout(() => btn.classList.remove('right'), 250));
        if (picked.length === r.answer.length) answer(i, true);
      };
      for (const item of r.pool) {
        const b = h('button', { class: 'btn small', onclick: () => press(item, b) }, item);
        pool.append(b);
      }
      renderSlots();
      if (r.show) m.body.append(recipe, timeBar(i, MINIGAME_SECONDS + r.answer.length), slots, pool);
      else {
        // memoria: la receta se ve unos segundos y luego hay que repetirla
        pool.classList.add('locked');
        const memo = h('div', { class: 'muted small' }, 'Memoriza la receta…');
        m.body.append(memo, recipe, slots, pool);
        timers.push(
          setTimeout(() => {
            if (finished || answered >= i) return;
            recipe.remove();
            memo.textContent = 'Ahora repítela en orden:';
            pool.classList.remove('locked');
            m.body.insertBefore(timeBar(i, MINIGAME_SECONDS + r.answer.length), slots);
          }, 1400 + r.answer.length * 600)
        );
      }
    } else if (r.type === 'timing') {
      const track = h('div', { class: 'mg-track' });
      const zone = h('div', { class: 'mg-zone', style: { left: r.zone[0] * 100 + '%', width: (r.zone[1] - r.zone[0]) * 100 + '%' } });
      const needle = h('div', { class: 'mg-needle' });
      track.append(zone, needle);
      let pos = 0;
      let dir = 1;
      let last = performance.now();
      const tick = (now) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        pos += dir * r.speed * dt;
        if (pos > 1) (pos = 1), (dir = -1);
        if (pos < 0) (pos = 0), (dir = 1);
        needle.style.left = pos * 100 + '%';
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      const stop = () => {
        if (answered >= i) return;
        cancelAnimationFrame(raf);
        const ok = checkRound(r, pos);
        track.classList.add(ok ? 'ok' : 'ko');
        answer(i, ok);
      };
      onKey = (e) => {
        if (e.code === 'Space' || e.key === 'Enter') {
          e.preventDefault();
          stop();
        }
      };
      window.addEventListener('keydown', onKey);
      m.body.append(track, h('div', { class: 'row-center' }, h('button', { class: 'btn primary mg-stop', onclick: stop }, '¡Ahora!')), h('p', { class: 'muted small center' }, 'Toca el botón (o pulsa Espacio) cuando la aguja esté en la zona.'));
    }
  };

  const finish = () => {
    clear();
    const score = minigameScore(results);
    const ok = results.filter(Boolean).length;
    const text = result(score);
    done(score);
    m.body.innerHTML = '';
    m.body.append(
      h('div', { class: 'exam-result ' + (score >= 0.5 ? 'pass' : 'fail') }, h('div', { class: 'exam-score' }, `${ok}/${rounds.length}`), h('h3', {}, score === 1 ? '¡Perfecto!' : score >= 0.5 ? '¡Bien hecho!' : 'Podría ir mejor…')),
      h('p', { class: 'center' }, text),
      h('div', { class: 'row-end' }, h('button', { class: 'btn primary', onclick: m.close }, 'Continuar'))
    );
  };

  intro();
  return { close: m.close };
}
