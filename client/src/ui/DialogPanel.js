import { h, uiRoot, icon } from './dom.js';
import { LEVELS, levelFor, levelName, PERSONALITIES } from '../systems/NpcSocial.js';

/** Panel de conversación con un vecino (retrato, amistad, texto y opciones). */
export class DialogPanel {
  constructor() {
    this.el = null;
  }

  get isOpen() {
    return !!this.el;
  }

  open({ profile, points, portrait, onClose }) {
    this.close(true);
    this.onClose = onClose;
    this.profile = profile;
    const pc = h('canvas', { width: 54, height: 54, class: 'dlg-portrait' });
    if (portrait) {
      const ctx = pc.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(portrait.image, portrait.x + 7, portrait.y + 8, 18, 18, 0, 0, 54, 54);
    }
    this.levelEl = h('span', { class: 'badge' });
    this.meter = h('div', { class: 'heart-fill' });
    this.textEl = h('p', { class: 'dlg-text' });
    this.opts = h('div', { class: 'dlg-opts' });
    this.el = h(
      'div',
      { class: 'dialog panel', role: 'dialog', 'aria-label': `Conversación con ${profile.name}` },
      h(
        'div',
        { class: 'dlg-head' },
        pc,
        h(
          'div',
          { class: 'dlg-id' },
          h('div', { class: 'dlg-name' }, profile.name, ' ', this.levelEl),
          h('div', { class: 'dlg-meta' }, `${profile.job} · ${PERSONALITIES[profile.personality].label} · ${profile.age} años`),
          h('div', { class: 'heart-bar', title: 'Amistad' }, icon('heart', 12), h('div', { class: 'heart-track' }, this.meter))
        ),
        h('button', { class: 'icon-btn', title: 'Despedirse (Esc)', onclick: () => this.close() }, icon('close'))
      ),
      this.textEl,
      this.opts
    );
    uiRoot().append(this.el);
    this.setPoints(points);
    this.onKey = (e) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        this.close();
      } else if (/^Digit[1-9]$/.test(e.code)) this.pressKey(Number(e.code.slice(5)));
    };
    setTimeout(() => window.addEventListener('keydown', this.onKey), 0);
  }

  setPoints(points) {
    if (!this.el) return;
    const lv = levelFor(points);
    const cur = LEVELS[lv].min;
    const next = LEVELS[lv + 1]?.min;
    this.levelEl.textContent = levelName(points, this.profile.gender);
    this.meter.style.width = next ? `${Math.round(((points - cur) / (next - cur)) * 100)}%` : '100%';
  }

  say(text) {
    if (!this.el) return;
    clearInterval(this.typer);
    this.textEl.textContent = '';
    let i = 0;
    this.typer = setInterval(() => {
      i += 2;
      this.textEl.textContent = text.slice(0, i);
      if (i >= text.length) clearInterval(this.typer);
    }, 16);
  }

  /** options: [{label, onClick, disabled?, hint?}] */
  setOptions(options) {
    if (!this.el) return;
    this.opts.innerHTML = '';
    options.forEach((o, i) => {
      this.opts.append(
        h('button', { class: 'dlg-opt' + (o.primary ? ' primary' : ''), disabled: o.disabled, title: o.hint || '', onclick: o.onClick }, h('span', { class: 'dlg-key' }, String(i + 1)), o.label)
      );
    });
  }

  /** Atajos 1..9 para elegir opción. */
  pressKey(n) {
    const b = this.opts?.querySelectorAll('.dlg-opt')[n - 1];
    if (b && !b.disabled) b.click();
  }

  close(silent = false) {
    if (!this.el) return;
    clearInterval(this.typer);
    window.removeEventListener('keydown', this.onKey);
    this.el.remove();
    this.el = null;
    const cb = this.onClose;
    this.onClose = null;
    if (!silent) cb?.();
  }
}
