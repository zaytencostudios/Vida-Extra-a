import { h, modal, icon } from './dom.js';
import { settings, ACTIONS, keyLabel } from '../systems/Settings.js';
import { cloud } from '../systems/Cloud.js';

export function openPause({ onResume, onSettings, onMenu, worldName }) {
  let resumed = false;
  const m = modal('Pausa', {
    medium: true,
    onClose: () => {
      if (!resumed) onResume();
    },
  });
  const go = (fn) => () => {
    resumed = true;
    m.close();
    fn();
  };
  const keys = settings.get('keys');
  const quick = ['up', 'down', 'left', 'right', 'run', 'interact', 'map', 'recenter'].map((id) => {
    const a = ACTIONS.find((x) => x.id === id);
    return h('div', { class: 'key-row small' }, h('span', {}, a.label), h('span', { class: 'keycap small' }, keyLabel(keys[id]?.[0] || '')));
  });
  m.body.append(
    h('p', { class: 'muted' }, `Mundo: ${worldName} · ${cloud.signedIn ? `cuenta @${cloud.profile?.username || ''}: se guarda en la nube` : 'invitado: se guarda en este dispositivo'}`),
    h(
      'div',
      { class: 'pause-grid' },
      h(
        'div',
        { class: 'pause-actions' },
        h('button', { class: 'btn primary block', onclick: () => m.close() }, icon('play'), 'Reanudar'),
        h('button', { class: 'btn block', onclick: go(onSettings) }, icon('gear'), 'Configuración'),
        h('button', { class: 'btn ghost block', onclick: go(onMenu) }, icon('door'), 'Guardar y salir al menú')
      ),
      h('div', { class: 'pause-keys' }, h('h4', {}, 'Controles'), ...quick, h('div', { class: 'key-row small' }, h('span', {}, 'Caminar a un punto'), h('span', { class: 'keycap small' }, 'Clic')), h('div', { class: 'key-row small' }, h('span', {}, 'Mover cámara'), h('span', { class: 'keycap small' }, 'Clic der. + arrastrar')))
    )
  );
  return m;
}
