import { h, icon, uiRoot } from './dom.js';
import { input } from '../systems/Input.js';
import { toggleFullscreen, fullscreenSupported } from '../systems/Touch.js';

const RADIUS = 52;

/**
 * Controles táctiles: joystick virtual (izquierda), botón de acción (la tecla E)
 * y gestos rápidos (derecha). El joystick escribe en input.stick, que lee Player.
 */
export class TouchControls {
  constructor(onAction) {
    this.onAction = onAction;
    this.knob = h('div', { class: 'joy-knob' });
    this.base = h('div', { class: 'joy-base' }, this.knob);
    this.joy = h('div', { class: 'joy', 'aria-label': 'Joystick: mover al personaje' }, this.base);
    this.actionBtn = h('button', { class: 'touch-action', 'aria-label': 'Acción (E)' }, h('span', {}, 'E'));
    this.actionBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.onAction('interact');
    });
    const small = (ic, label, action) => {
      const b = h('button', { class: 'touch-small', title: label, 'aria-label': label }, typeof ic === 'string' ? icon(ic, 18) : ic);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        action();
      });
      return b;
    };
    this.side = h(
      'div',
      { class: 'touch-side' },
      small(h('span', { class: 'emo' }, '👋'), 'Saludar', () => this.onAction('emoteWave')),
      small(h('span', { class: 'emo' }, '💃'), 'Bailar', () => this.onAction('emoteDance')),
      small(h('span', { class: 'emo' }, '💬'), 'Hablar', () => this.onAction('emoteTalk')),
      small('target', 'Centrar cámara', () => this.onAction('recenter')),
      fullscreenSupported() ? small('expand', 'Pantalla completa', () => toggleFullscreen()) : null
    );
    this.el = h('div', { class: 'touch-controls' }, this.joy, this.actionBtn, this.side);
    uiRoot().append(this.el);
    this.bindStick();
  }

  bindStick() {
    let id = null;
    let cx = 0;
    let cy = 0;
    const move = (e) => {
      if (e.pointerId !== id) return;
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const d = Math.hypot(dx, dy);
      if (d > RADIUS) {
        dx = (dx / d) * RADIUS;
        dy = (dy / d) * RADIUS;
      }
      this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const m = Math.min(1, d / RADIUS);
      // zona muerta pequeña para no moverse al apoyar el dedo
      if (m < 0.18) input.stick = null;
      else input.stick = { x: dx / RADIUS, y: dy / RADIUS, run: m > 0.92 };
    };
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      input.stick = null;
      this.knob.style.transform = '';
      this.joy.classList.remove('active');
    };
    this.joy.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (id !== null) return;
      id = e.pointerId;
      this.joy.setPointerCapture?.(e.pointerId);
      const r = this.base.getBoundingClientRect();
      cx = r.left + r.width / 2;
      cy = r.top + r.height / 2;
      this.joy.classList.add('active');
      move(e);
    });
    this.joy.addEventListener('pointermove', move);
    this.joy.addEventListener('pointerup', end);
    this.joy.addEventListener('pointercancel', end);
  }

  /** Muestra el texto de la acción disponible sobre el botón (o lo atenúa). */
  setAction(text) {
    this.actionBtn.classList.toggle('idle', !text);
    this.actionBtn.title = text || 'Nada cerca';
  }

  setVisible(v) {
    this.el.classList.toggle('hidden', !v);
  }

  destroy() {
    input.stick = null;
    this.el.remove();
  }
}
