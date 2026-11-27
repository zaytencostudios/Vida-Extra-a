import { h, icon, modal, uiRoot } from './dom.js';
import { listWorlds, lastWorld, createWorld, deleteWorld, onSavesChanged } from '../systems/SaveSystem.js';
import { accountChip, openAccount, openNewPassword } from './Account.js';
import { cloud } from '../systems/Cloud.js';
import { validateWorldName, normalizeCode, BUILD_MODES, NET } from '@vida/shared';
import { net } from '../systems/Net.js';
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
    // enlace de invitación: ?unirse=ABCD-2345
    const inv = new URLSearchParams(location.search).get('unirse');
    if (inv && !this.inviteShown) {
      this.inviteShown = true;
      history.replaceState(null, '', location.pathname);
      setTimeout(() => this.openJoin(normalizeCode(inv) || inv), 400);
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
          item('join', 'Unirse a un mundo', 'Con código o enlace de invitación', () => this.openJoin()),
          item('user', 'Personalizar personaje', 'Apariencia, ropa y accesorios', () => openCharacterEditor((ap) => this.handlers.onCharacterChanged?.(ap))),
          item('gear', 'Configuración', 'Controles, gráficos y juego', () => openSettings()),
          item('star', 'Créditos', null, () => openCredits())
        )
      ),
      h('div', { class: 'menu-footer' }, h('span', {}, `v1.0.0 · Zaytenco Studios · ${typeof __BUILD__ !== 'undefined' ? __BUILD__ : 'dev'}`), h('span', {}, 'Rueda del ratón para acercar la vista'))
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
    const onlineSw = h('input', { type: 'checkbox' });
    const pw = h('input', { class: 'input', type: 'password', maxlength: 64, placeholder: 'Sin contraseña', autocomplete: 'new-password' });
    const max = h('input', { class: 'input', type: 'number', min: 2, max: NET.MAX_PLAYERS, value: 8 });
    const build = h('select', { class: 'input' }, ...Object.entries(BUILD_MODES).map(([k, v]) => h('option', { value: k }, v)));
    const money = h('select', { class: 'input', id: 'world-money' }, ...[5000, 20000, 50000, 100000].map((v) => h('option', { value: v, selected: v === 20000 }, '§ ' + v.toLocaleString('es'))));
    const note = h('p', { class: 'muted small' });
    const onlineFields = h(
      'div',
      { class: 'form-grid online-fields' },
      h('label', { class: 'field' }, 'Contraseña (opcional)', pw),
      h('label', { class: 'field' }, 'Jugadores máximos', max),
      h('label', { class: 'field wide' }, 'Permisos de construcción', build)
    );
    const localFields = h('div', { class: 'form-grid' }, h('label', { class: 'field' }, 'Dinero inicial', money));
    const refresh = () => {
      const on = onlineSw.checked;
      onlineFields.classList.toggle('hidden', !on);
      localFields.classList.toggle('hidden', on);
      note.textContent = on
        ? `Se creará en el servidor con un código de invitación para tus amigos. ${cloud.signedIn ? '' : 'Si el servidor usa cuentas, tendrás que iniciar sesión.'} Cada jugador empieza con § 20.000.`
        : 'El mundo se guarda en este dispositivo (y en tu cuenta si has iniciado sesión). Sólo para ti.';
    };
    onlineSw.addEventListener('change', refresh);
    m.body.append(
      h('div', { class: 'form-grid' }, h('label', { class: 'field wide' }, 'Nombre del mundo', name)),
      h('label', { class: 'setting-row' }, h('div', {}, h('div', { class: 'setting-label' }, 'Mundo en línea (multijugador)'), h('div', { class: 'setting-hint' }, 'Invita a tus amigos con un código o un enlace.')), h('span', { class: 'switch' }, onlineSw, h('span', { class: 'slider' }))),
      onlineFields,
      localFields,
      note,
      h(
        'div',
        { class: 'row-end' },
        h('button', { class: 'btn ghost', onclick: m.close }, 'Cancelar'),
        h(
          'button',
          {
            class: 'btn primary',
            onclick: async () => {
              const bad = name.value.trim() && validateWorldName(name.value);
              if (bad) return toast(bad, 'warn');
              if (onlineSw.checked) {
                m.close();
                await this.handlers.onOnline?.({ create: { name: name.value.trim() || 'Mundo en línea', password: pw.value, maxPlayers: Number(max.value), build: build.value } });
                return;
              }
              const w = createWorld(name.value.trim() || 'Mi mundo', { money: Number(money.value) });
              m.close();
              this.handlers.onPlay(w.id);
            },
          },
          icon('play'),
          'Crear y entrar'
        )
      )
    );
    refresh();
    setTimeout(() => name.focus(), 50);
  }

  openWorlds() {
    const m = modal('Mis mundos', { wide: true });
    const render = () => {
      m.body.innerHTML = '';
      const worlds = listWorlds();
      if (!worlds.length) {
        m.body.append(h('div', { class: 'empty' }, h('p', {}, 'Todavía no has creado ningún mundo en este dispositivo.'), h('button', { class: 'btn primary', onclick: () => (m.close(), this.openCreate()) }, icon('plus'), 'Crear mundo')));
        const online = h('div', { class: 'world-list' });
        m.body.append(h('h3', { class: 'section-title' }, 'Mundos en línea'), online);
        this.loadOnlineWorlds(online);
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
      const online = h('div', { class: 'world-list' });
      m.body.append(h('h3', { class: 'section-title' }, 'Mundos en línea'), online);
      this.loadOnlineWorlds(online);
    };
    render();
  }

  /** Unirse con código (o enlace ?unirse=CÓDIGO) y contraseña. */
  openJoin(prefill = '') {
    const m = modal('Unirse a un mundo');
    const code = h('input', { class: 'input code-input', maxlength: 9, placeholder: 'ABCD-2345', value: prefill, autocapitalize: 'characters', autocomplete: 'off' });
    const pw = h('input', { class: 'input', type: 'password', maxlength: 64, placeholder: 'Sólo si el mundo tiene contraseña', autocomplete: 'off' });
    const go = async () => {
      const c = normalizeCode(code.value);
      if (!c) return toast('El código tiene 8 letras o números, como ABCD-2345', 'warn');
      m.close();
      await this.handlers.onOnline?.({ code: c, password: pw.value });
    };
    code.addEventListener('keydown', (e) => e.key === 'Enter' && go());
    pw.addEventListener('keydown', (e) => e.key === 'Enter' && go());
    m.body.append(
      h('p', { class: 'muted' }, 'Pide a tu amigo el código de su mundo (lo ve en el botón de jugadores, arriba a la izquierda) o abre su enlace de invitación.'),
      h('label', { class: 'field' }, 'Código de invitación', code),
      h('label', { class: 'field' }, 'Contraseña', pw),
      cloud.signedIn ? null : h('p', { class: 'muted small' }, 'Consejo: inicia sesión para que tu progreso en mundos en línea se guarde en tu cuenta.'),
      h('div', { class: 'row-end' }, h('button', { class: 'btn ghost', onclick: m.close }, 'Cancelar'), h('button', { class: 'btn primary', onclick: go }, icon('join'), 'Entrar'))
    );
    setTimeout(() => (prefill ? pw : code).focus(), 50);
  }

  /** Mundos en línea donde eres miembro (se piden al servidor). */
  async loadOnlineWorlds(box) {
    box.replaceChildren(h('p', { class: 'muted small' }, 'Buscando tus mundos en línea…'));
    try {
      await net.connect({ timeout: 20000, onWait: () => box.replaceChildren(h('p', { class: 'muted small' }, 'Despertando el servidor…')) });
      const r = await net.call('world:list');
      if (!r.ok) throw new Error(r.error);
      if (!r.worlds.length) return box.replaceChildren(h('p', { class: 'muted small' }, 'Todavía no estás en ningún mundo en línea.'));
      const roles = { owner: 'Tuyo', admin: 'Admin', member: 'Invitado' };
      box.replaceChildren(
        ...r.worlds.map((w) =>
          h(
            'div',
            { class: 'world-card' },
            h('div', { class: 'wc-main' }, h('div', { class: 'wc-name' }, w.name), h('div', { class: 'wc-meta' }, `Código ${w.code} · ${w.online} conectado(s)`)),
            h('span', { class: 'badge' }, roles[w.role] || w.role),
            h('button', { class: 'btn primary', onclick: () => (document.querySelectorAll('.modal-backdrop').forEach((x) => x.remove()), this.handlers.onOnline?.({ id: w.id })) }, icon('play'), 'Jugar')
          )
        )
      );
    } catch (e) {
      box.replaceChildren(h('p', { class: 'muted small' }, `Sin conexión con el servidor multijugador (${e.message}).`));
    }
  }
}
