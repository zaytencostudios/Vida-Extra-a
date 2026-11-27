import { h, icon, modal, uiRoot } from './dom.js';
import { listWorlds, lastWorld, createWorld, deleteWorld, onSavesChanged } from '../systems/SaveSystem.js';
import { accountChip, openAccount, openNewPassword } from './Account.js';
import { cloud } from '../systems/Cloud.js';
import { validateWorldName } from '@vida/shared';
import { openSettings, openCredits } from './SettingsPanel.js';
import { openCharacterEditor } from './CharacterEditor.js';
import { toast } from './Toast.js';
import { music } from '../systems/Music.js';

function formatDate(ts) {
  try {
    return new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleString();
  }
}

function worldBadge(w) {
  if (!cloud.signedIn) return h('span', { class: 'badge ghost', title: 'Guardado en este dispositivo' }, 'Local');
  if (w.role && w.role !== 'owner') return h('span', { class: 'badge', title: 'Mundo de otra persona' }, 'Invitado');
  if (w.dirty) return h('span', { class: 'badge warn', title: 'Se subirá a la nube en unos segundos' }, 'Por subir');
  return h('span', { class: 'badge', title: 'Guardado en tu cuenta' }, 'En la nube');
}

function fmtPlay(s) {
  const m = Math.floor((s || 0) / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

/**
 * Menú principal superpuesto a la ciudad animada.
 * handlers: { onPlay(worldId), onCharacterChanged(ap) }
 */
export class MainMenu {
  constructor(handlers) {
    this.handlers = handlers;
  }

  show() {
    const last = lastWorld();
    if (!this.unsub) {
      // refrescar cuando llegan datos de la nube o cambia la cuenta
      this.unsub = onSavesChanged((kind) => {
        if (kind !== 'synced' && kind !== 'scope') return;
        if (this.el && !document.querySelector('.modal-backdrop')) this.refresh();
        else this.stale = true;
      });
      window.addEventListener('ve:modal-closed', () => {
        if (this.stale && this.el && !document.querySelector('.modal-backdrop')) {
          this.stale = false;
          this.refresh();
        }
      });
    }
    if (cloud.recovery && !this.recoveryShown) {
      this.recoveryShown = true;
      setTimeout(() => openNewPassword(), 300);
    }
    const item = (ic, label, sub, onclick, opts = {}) =>
      h(
        'button',
        { class: 'menu-item' + (opts.disabled ? ' disabled' : ''), onclick: opts.disabled ? () => toast(opts.reason, 'info') : onclick },
        icon(ic, 22),
        h('span', { class: 'mi-text' }, h('span', { class: 'mi-label' }, label), sub ? h('span', { class: 'mi-sub' }, sub) : null),
        opts.badge ? h('span', { class: 'badge' }, opts.badge) : null
      );

    this.el = h(
      'div',
      { class: 'main-menu' },
      h(
        'div',
        { class: 'menu-left' },
        h(
          'div',
          { class: 'logo' },
          h('span', { class: 'logo-a' }, 'VIDA'),
          h('span', { class: 'logo-b' }, 'EXTRAÑA'),
          h('span', { class: 'logo-sub' }, 'Villa Aurora · simulación de vida')
        ),
        h(
          'nav',
          { class: 'menu-list panel' },
          item('play', 'Continuar partida', last ? `${last.name} · ${formatDate(last.lastPlayed)}` : 'No hay partidas guardadas', () => this.handlers.onPlay(last.id), {
            disabled: !last,
            reason: 'Aún no tienes partidas. Crea un mundo para empezar.',
          }),
          item('plus', 'Crear mundo', 'Nuevo mundo en la ciudad', () => this.openCreate()),
          item('globe', 'Mis mundos', `${listWorlds().length} guardado(s)`, () => this.openWorlds()),
          item('join', 'Unirse a un mundo', 'Con código o enlace de invitación', () => this.openJoin(), { badge: 'Próximamente' }),
          item('user', 'Personalizar personaje', 'Apariencia, ropa y accesorios', () => openCharacterEditor((ap) => this.handlers.onCharacterChanged?.(ap))),
          item('gear', 'Configuración', 'Controles, gráficos y juego', () => openSettings()),
          item('star', 'Créditos', null, () => openCredits())
        )
      ),
      h('div', { class: 'menu-footer' }, h('span', {}, 'v1.0.0 · Zaytenco Studios'), h('span', {}, 'Rueda del ratón para acercar la vista'))
    );
    this.chip = accountChip(() => openAccount());
    const mbtn = h('button', { class: 'icon-btn music-btn', title: 'Música: activar o silenciar (N)', onclick: () => music.toggleMute() });
    const paint = (muted) => {
      mbtn.innerHTML = '';
      mbtn.append(icon(muted ? 'mute' : 'music', 20));
      mbtn.classList.toggle('off', muted);
    };
    paint(music.muted);
    this.unsubMusic?.();
    this.unsubMusic = music.onChange(paint);
    this.el.append(h('div', { class: 'menu-account' }, mbtn, this.chip));
    uiRoot().append(this.el);
  }

  hide() {
    this.unsubMusic?.();
    this.unsubMusic = null;
    this.chip?.destroy?.();
    this.el?.remove();
    this.el = null;
    document.querySelectorAll('.modal-backdrop').forEach((m) => m.remove());
  }

  refresh() {
    this.hide();
    this.show();
  }

  openCreate() {
    const m = modal('Crear mundo', { wide: true });
    const name = h('input', { class: 'input', maxlength: 32, placeholder: 'Ej. Barrio de los amigos', value: '' });
    let moneySel;
    const locked = (label, el) => h('label', { class: 'field locked', title: 'Disponible con el multijugador' }, h('span', {}, label, ' ', icon('lock', 14)), el);
    const dis = (attrs) => h('input', { class: 'input', disabled: true, ...attrs });
    m.body.append(
      h('p', { class: 'muted' }, 'El mundo se guarda en este dispositivo. Las opciones multijugador (invitaciones, contraseña, permisos) se activarán con el multijugador.'),
      h('div', { class: 'form-grid' },
        h('label', { class: 'field' }, 'Nombre del mundo', name),
        locked('Código de invitación', dis({ value: 'Se generará automáticamente' })),
        locked('Contraseña (opcional)', dis({ type: 'password', placeholder: '••••••' })),
        locked('Jugadores máximos', dis({ type: 'number', value: 8 })),
        h('label', { class: 'field' }, 'Dinero inicial', (moneySel = h('select', { class: 'input', id: 'world-money' }, ...[5000, 20000, 50000, 100000].map((v) => h('option', { value: v, selected: v === 20000 }, '§ ' + v.toLocaleString('es')))))),
        locked('Permisos de construcción', h('select', { class: 'input', disabled: true }, h('option', {}, 'Sólo propietario y administradores'))),
      ),
      h(
        'div',
        { class: 'row-end' },
        h('button', { class: 'btn ghost', onclick: m.close }, 'Cancelar'),
        h(
          'button',
          {
            class: 'btn primary',
            onclick: () => {
              const bad = name.value.trim() && validateWorldName(name.value);
              if (bad) return toast(bad, 'warn');
              const w = createWorld(name.value.trim() || 'Mi mundo', { money: Number(moneySel.value) });
              m.close();
              this.handlers.onPlay(w.id);
            },
          },
          icon('play'),
          'Crear y entrar'
        )
      )
    );
    setTimeout(() => name.focus(), 50);
  }

  openWorlds() {
    const m = modal('Mis mundos', { wide: true });
    const render = () => {
      m.body.innerHTML = '';
      const worlds = listWorlds();
      if (!worlds.length) {
        m.body.append(h('div', { class: 'empty' }, h('p', {}, 'Todavía no has creado ningún mundo.'), h('button', { class: 'btn primary', onclick: () => (m.close(), this.openCreate()) }, icon('plus'), 'Crear mundo')));
        return;
      }
      const list = h('div', { class: 'world-list' });
      for (const w of worlds) {
        list.append(
          h(
            'div',
            { class: 'world-card' },
            h('div', { class: 'wc-main' }, h('div', { class: 'wc-name' }, w.name), h('div', { class: 'wc-meta' }, `Día ${w.time?.day || 1} · jugado ${fmtPlay(w.playSeconds)} · ${formatDate(w.lastPlayed)}`)),
            worldBadge(w),
            h(
              'button',
              {
                class: 'icon-btn danger',
                title: 'Eliminar',
                onclick: (e) => {
                  const card = e.currentTarget.closest('.world-card');
                  card.replaceChildren(
                    h('div', { class: 'wc-main' }, h('div', { class: 'wc-name' }, `¿Eliminar «${w.name}»?`), h('div', { class: 'wc-meta' }, 'Esta acción no se puede deshacer.')),
                    h('button', { class: 'btn ghost', onclick: () => render() }, 'Cancelar'),
                    h(
                      'button',
                      {
                        class: 'btn danger',
                        onclick: () => {
                          deleteWorld(w.id);
                          render();
                          this.refresh();
                        },
                      },
                      icon('trash'),
                      'Eliminar'
                    )
                  );
                },
              },
              icon('trash')
            ),
            h('button', { class: 'btn primary', onclick: () => (m.close(), this.handlers.onPlay(w.id)) }, icon('play'), 'Jugar')
          )
        );
      }
      m.body.append(list);
    };
    render();
  }

  openJoin() {
    const m = modal('Unirse a un mundo');
    m.body.append(
      h('p', {}, 'Podrás unirte a los mundos privados de tus amigos con un código o enlace de invitación cuando el multijugador esté disponible.'),
      h('label', { class: 'field locked' }, 'Código de invitación', h('input', { class: 'input', disabled: true, placeholder: 'ABCD-1234' })),
      h('div', { class: 'row-end' }, h('button', { class: 'btn', onclick: m.close }, 'Entendido'))
    );
  }
}
