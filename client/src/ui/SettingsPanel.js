import { h, modal, icon } from './dom.js';
import { settings, ACTIONS, keyLabel } from '../systems/Settings.js';
import { input } from '../systems/Input.js';
import { music } from '../systems/Music.js';

function toggle(label, key, hint) {
  const inp = h('input', { type: 'checkbox' });
  inp.checked = !!settings.get(key);
  inp.addEventListener('change', () => settings.set(key, inp.checked));
  return h('label', { class: 'setting-row' }, h('div', {}, h('div', { class: 'setting-label' }, label), hint ? h('div', { class: 'setting-hint' }, hint) : null), h('span', { class: 'switch' }, inp, h('span', { class: 'slider' })));
}

function range(label, key, min, max, step, fmt) {
  const out = h('span', { class: 'range-val' }, fmt(settings.get(key)));
  const inp = h('input', { type: 'range', min, max, step, value: settings.get(key) });
  inp.addEventListener('input', () => {
    const v = Number(inp.value);
    out.textContent = fmt(v);
    settings.set(key, v);
  });
  return h('div', { class: 'setting-row' }, h('div', { class: 'setting-label' }, label), h('div', { class: 'range' }, inp, out));
}

/** Pestaña de sonido: activar o silenciar la música y su volumen. */
function soundTab() {
  const inp = h('input', { type: 'checkbox' });
  inp.checked = !settings.get('musicMuted');
  inp.addEventListener('change', () => settings.set('musicMuted', !inp.checked));
  const unsub = music.onChange((muted) => (inp.checked = !muted));
  const el = h(
    'div',
    {},
    h('label', { class: 'setting-row' }, h('div', {}, h('div', { class: 'setting-label' }, 'Música'), h('div', { class: 'setting-hint' }, 'Banda sonora original que cambia de día, de noche, con lluvia y en las persecuciones. Atajo: tecla N.')), h('span', { class: 'switch' }, inp, h('span', { class: 'slider' }))),
    range('Volumen de la música', 'musicVolume', 0, 1, 0.05, (v) => `${Math.round(v * 100)} %`)
  );
  // dejar de escuchar cuando se cierre la ventana
  setTimeout(() => {
    const obs = new MutationObserver(() => {
      if (!el.isConnected) {
        unsub();
        obs.disconnect();
      }
    });
    obs.observe(document.body, { childList: true, subtree: true });
  }, 0);
  return el;
}

function controlsTab() {
  const list = h('div', { class: 'keys-list' });
  const render = () => {
    list.innerHTML = '';
    const keys = settings.get('keys');
    for (const a of ACTIONS) {
      const btns = (keys[a.id] || []).map((code, i) =>
        h(
          'button',
          {
            class: 'keycap',
            title: 'Clic para cambiar',
            onclick: (e) => {
              const btn = e.currentTarget;
              btn.textContent = '…';
              btn.classList.add('waiting');
              input.captureNext((newCode) => {
                const arr = [...(settings.get('keys')[a.id] || [])];
                if (newCode !== 'Escape' || a.id === 'pause') arr[i] = newCode;
                settings.setKeys(a.id, arr);
                render();
              });
            },
          },
          keyLabel(code)
        )
      );
      list.append(h('div', { class: 'key-row' }, h('span', {}, a.label), h('div', { class: 'key-btns' }, btns)));
    }
  };
  render();
  return h(
    'div',
    {},
    h('p', { class: 'muted' }, 'Haz clic en una tecla y pulsa la nueva. Clic izquierdo sobre el terreno: caminar hasta ese punto. Botón derecho o central + arrastrar: mover la cámara. Rueda: zoom.'),
    list,
    h('div', { class: 'row-end' }, h('button', { class: 'btn ghost', onclick: () => (settings.resetKeys(), render()) }, 'Restablecer controles'))
  );
}

export function openSettings(onClose) {
  const m = modal('Configuración', { wide: true, onClose });
  const tabs = [
    [
      'General',
      () =>
        h(
          'div',
          {},
          range('Duración de un día del juego', 'dayMinutes', 6, 96, 2, (v) => `${v} min reales`),
          range('Zoom inicial', 'zoom', 1, 4, 0.5, (v) => `${v}×`),
          toggle('Mostrar FPS', 'showFps')
        ),
    ],
    ['Sonido', soundTab],
    ['Gráficos', () => h('div', {}, toggle('Sombras proyectadas', 'shadows', 'Sombras de edificios, árboles y mobiliario.'), toggle('Efectos de clima', 'weatherFx', 'Lluvia, niebla, nubes y relámpagos.'))],
    ['Controles', controlsTab],
  ];
  const content = h('div', { class: 'tab-content' });
  const bar = h('div', { class: 'tabs' });
  tabs.forEach(([name, build], i) => {
    const b = h('button', { class: 'tab' + (i === 0 ? ' active' : '') }, name);
    b.addEventListener('click', () => {
      bar.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      b.classList.add('active');
      content.innerHTML = '';
      content.append(build());
    });
    bar.append(b);
  });
  content.append(tabs[0][1]());
  m.body.append(bar, content);
  return m;
}

export function openCredits() {
  const m = modal('Créditos');
  m.body.append(
    h('div', { class: 'credits' },
      h('p', {}, h('strong', {}, 'Vida Extraña'), ' — simulación de vida multijugador en pixel art isométrico.'),
      h('p', {}, 'Todo el arte del juego (edificios, personajes, vehículos, vegetación y suelos) se genera proceduralmente con un raycaster isométrico propio; no utiliza recursos de terceros.'),
      h('h3', {}, 'Tecnología'),
      h('ul', {}, h('li', {}, 'Phaser 3 — motor gráfico (MIT)'), h('li', {}, 'Vite — entorno de desarrollo (MIT)'), h('li', {}, 'Node.js, Express y Socket.IO — servidor (MIT)'), h('li', {}, 'Pixelify Sans e Inter — tipografías (SIL OFL 1.1)')),
      h('p', {}, 'Creado por ', h('strong', {}, 'Zaytenco Studios'), '.'),
      h('p', { class: 'muted' }, 'Versión 1.0.0')
    ),
    h('div', { class: 'row-end' }, h('button', { class: 'btn', onclick: m.close }, icon('back'), 'Volver'))
  );
  return m;
}
