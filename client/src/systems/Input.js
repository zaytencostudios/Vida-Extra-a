import { settings } from './Settings.js';

/**
 * Gestor de entrada basado en acciones. Usa KeyboardEvent.code para que la
 * reasignación funcione igual en cualquier distribución de teclado.
 */
class InputManager {
  constructor() {
    this.down = new Set();
    this.pressedQueue = [];
    this.enabled = true;
    /** Joystick táctil: { x, y, run } en coordenadas de pantalla (-1..1) o null. */
    this.stick = null;
    this.listeners = new Map();
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => this.down.clear());
  }

  isTyping() {
    const el = document.activeElement;
    return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  }

  onKey(e, isDown) {
    if (this.capture) {
      if (isDown) {
        e.preventDefault();
        const cb = this.capture;
        this.capture = null;
        cb(e.code);
      }
      return;
    }
    if (this.isTyping()) return;
    if (isDown) {
      if (!this.down.has(e.code)) {
        for (const action of this.actionsFor(e.code)) this.emit(action);
      }
      this.down.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    } else this.down.delete(e.code);
  }

  actionsFor(code) {
    const keys = settings.get('keys');
    return Object.keys(keys).filter((a) => keys[a].includes(code));
  }

  isDown(action) {
    if (!this.enabled) return false;
    const codes = settings.get('keys')[action] || [];
    for (const c of codes) if (this.down.has(c)) return true;
    return false;
  }

  on(action, fn) {
    if (!this.listeners.has(action)) this.listeners.set(action, new Set());
    this.listeners.get(action).add(fn);
    return () => this.listeners.get(action).delete(fn);
  }

  emit(action) {
    const set = this.listeners.get(action);
    if (!set) return;
    for (const fn of [...set]) fn();
  }

  /** Captura la siguiente tecla pulsada (para reasignar controles). */
  captureNext(cb) {
    this.capture = cb;
  }
}

export const input = new InputManager();
