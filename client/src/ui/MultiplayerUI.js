import { h, icon, modal, uiRoot } from './dom.js';
import { toast } from './Toast.js';
import { input } from '../systems/Input.js';
import { NET } from '@vida/shared';

/** Chat del mundo: registro de mensajes recientes y barra para escribir (Enter). */
export class ChatBox {
  constructor(onSend) {
    this.onSend = onSend;
    this.log = h('div', { class: 'chat-log' });
    this.inp = h('input', { class: 'chat-input', maxlength: NET.CHAT_MAX, placeholder: 'Escribe un mensaje… (Enter para enviar, Esc para cerrar)', enterkeyhint: 'send', autocomplete: 'off' });
    this.bar = h('div', { class: 'chat-bar hidden' }, this.inp, h('button', { class: 'btn small primary', onclick: () => this.send() }, 'Enviar'));
    this.el = h('div', { class: 'chat' }, this.log, this.bar);
    uiRoot().append(this.el);
    this.inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') this.send();
      else if (e.key === 'Escape') this.close();
    });
  }

  get isOpen() {
    return !this.bar.classList.contains('hidden');
  }

  open() {
    this.bar.classList.remove('hidden');
    this.el.classList.add('open');
    input.enabled = false;
    setTimeout(() => this.inp.focus(), 0);
  }

  close() {
    this.bar.classList.add('hidden');
    this.el.classList.remove('open');
    this.inp.blur();
    input.enabled = true;
  }

  send() {
    const t = this.inp.value.trim();
    if (t) this.onSend(t);
    this.inp.value = '';
    this.close();
  }

  add({ name, text, system, self }) {
    const row = h('div', { class: 'chat-msg' + (system ? ' system' : '') + (self ? ' self' : '') }, system ? null : h('b', {}, name + ': '), text);
    this.log.append(row);
    while (this.log.children.length > 40) this.log.firstChild.remove();
    this.log.scrollTop = this.log.scrollHeight;
    // los mensajes se desvanecen si el chat está cerrado
    setTimeout(() => row.classList.add('old'), 14000);
  }

  destroy() {
    if (this.isOpen) input.enabled = true;
    this.el.remove();
  }
}

/** Botón con los jugadores conectados y el código del mundo. */
export class RosterChip {
  constructor(onOpen) {
    this.count = h('span', {}, '1');
    this.net = h('span', { class: 'net-dot', title: 'Conexión' });
    this.el = h('button', { class: 'roster-chip panel compact', title: 'Jugadores e invitación', onclick: onOpen }, icon('user', 16), this.count, this.net);
    uiRoot().append(this.el);
  }

  set(n, status) {
    this.count.textContent = String(n);
    this.net.dataset.s = status;
    this.net.title = { online: 'Conectado', connecting: 'Reconectando…', offline: 'Sin conexión' }[status] || '';
  }

  destroy() {
    this.el.remove();
  }
}

/** Ventana con los jugadores, el código de invitación y el enlace para compartir. */
export function openRoster(mp) {
  const m = modal(`${mp.world.name}`, { medium: true });
  const render = () => {
    m.body.innerHTML = '';
    const code = mp.world.code;
    const link = mp.inviteLink();
    const copy = async (text, what) => {
      try {
        await navigator.clipboard.writeText(text);
        toast(`${what} copiado`, 'ok', 1500);
      } catch {
        toast(text, 'info', 6000);
      }
    };
    m.body.append(
      h(
        'div',
        { class: 'invite-card' },
        h('div', { class: 'muted small' }, 'Código de invitación'),
        h('div', { class: 'invite-code' }, code),
        h('div', { class: 'muted small' }, mp.world.hasPassword ? 'Este mundo tiene contraseña: compártela sólo con quien quieras invitar.' : 'Cualquiera con el código puede entrar.'),
        h(
          'div',
          { class: 'row-end' },
          h('button', { class: 'btn small', onclick: () => copy(code, 'Código') }, 'Copiar código'),
          navigator.share
            ? h('button', { class: 'btn small primary', onclick: () => navigator.share({ title: 'Vida Extraña', text: `¡Juega conmigo en Vida Extraña! Código: ${code}`, url: link }).catch(() => {}) }, 'Compartir enlace')
            : h('button', { class: 'btn small primary', onclick: () => copy(link, 'Enlace') }, 'Copiar enlace')
        )
      ),
      h('h3', { class: 'section-title' }, `Jugadores conectados (${mp.roster.length}/${mp.world.maxPlayers})`)
    );
    const roles = { owner: 'Dueño', admin: 'Administrador', member: 'Invitado' };
    const statusName = { novios: 'Novios', prometidos: 'Prometidos', casados: 'Casados' };
    for (const p of mp.roster) {
      const isMe = p.id === mp.you;
      const cp = Object.values(mp.couples || {}).find((c) => c.s !== 'none' && (c.a === p.id || c.b === p.id));
      const partnerName = cp ? mp.nameOf(cp.a === p.id ? cp.b : cp.a) : '';
      m.body.append(
        h(
          'div',
          { class: 'rel' },
          h('div', { class: 'rel-main' }, h('div', {}, h('b', {}, p.name), isMe ? ' (tú)' : '', ' ', h('span', { class: 'badge' + (p.role === 'owner' ? ' love' : '') }, roles[p.role] || p.role)), p.user ? h('div', { class: 'muted small' }, '@' + p.user) : null,
            cp ? h('div', { class: 'small' }, `❤ ${statusName[cp.s]} con ${partnerName}${cp.children?.length ? ` · 👶 ${cp.children.map((k) => k.first).join(', ')}` : ''}`) : null,
            p.jail ? h('div', { class: 'small danger-text' }, `🔒 En la cárcel · fianza § ${p.jail.bail.toLocaleString('es')}`) : null
          ),
          p.jail && !isMe ? h('button', { class: 'btn small primary', onclick: () => mp.payBail(p.id, p.name, p.jail.bail).then(() => setTimeout(render, 400)) }, 'Pagar fianza') : null,
          mp.world.role === 'owner' && !isMe && p.role !== 'owner'
            ? h(
                'button',
                {
                  class: 'btn small ghost',
                  onclick: async () => {
                    const r = await mp.setRole(p.id, p.role === 'admin' ? 'member' : 'admin');
                    if (!r.ok) toast(r.error, 'warn');
                    setTimeout(render, 300);
                  },
                },
                p.role === 'admin' ? 'Quitar administrador' : 'Hacer administrador'
              )
            : null
        )
      );
    }
    m.body.append(h('p', { class: 'muted small' }, mp.world.build === 'admins' ? 'Sólo el dueño y los administradores pueden comprar terrenos.' : 'Todos pueden comprar terrenos y construir en los suyos.'));
  };
  render();
  mp.rosterModal = { render, m };
  return m;
}

/** Solicitud de otro jugador (abrazo, beso…): aceptar o rechazar. */
export function askPrompt(text, onAnswer, ms = 20000) {
  const el = h(
    'div',
    { class: 'ask-prompt panel' },
    h('div', { class: 'ask-text' }, text),
    h(
      'div',
      { class: 'row-end' },
      h('button', { class: 'btn small ghost', onclick: () => done(false) }, 'Rechazar'),
      h('button', { class: 'btn small primary', onclick: () => done(true) }, 'Aceptar')
    )
  );
  let finished = false;
  const done = (v) => {
    if (finished) return;
    finished = true;
    el.remove();
    onAnswer(v);
  };
  uiRoot().append(el);
  setTimeout(() => done(false), ms);
  return el;
}
