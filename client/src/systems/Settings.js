import { load, save } from './storage.js';

/** Acciones asignables y sus teclas por defecto (KeyboardEvent.code). */
export const ACTIONS = [
  { id: 'up', label: 'Mover arriba', keys: ['KeyW', 'ArrowUp'] },
  { id: 'down', label: 'Mover abajo', keys: ['KeyS', 'ArrowDown'] },
  { id: 'left', label: 'Mover izquierda', keys: ['KeyA', 'ArrowLeft'] },
  { id: 'right', label: 'Mover derecha', keys: ['KeyD', 'ArrowRight'] },
  { id: 'run', label: 'Correr', keys: ['ShiftLeft', 'ShiftRight'] },
  { id: 'interact', label: 'Interactuar', keys: ['KeyE'] },
  { id: 'inventory', label: 'Inventario', keys: ['KeyI'] },
  { id: 'build', label: 'Modo construcción', keys: ['KeyB'] },
  { id: 'jobs', label: 'Trabajo', keys: ['KeyJ'] },
  { id: 'phone', label: 'Teléfono', keys: ['KeyP'] },
  { id: 'relations', label: 'Relaciones', keys: ['KeyH'] },
  { id: 'music', label: 'Música (activar o silenciar)', keys: ['KeyN'] },
  { id: 'map', label: 'Mapa', keys: ['KeyM'] },
  { id: 'chat', label: 'Chat', keys: ['Enter'] },
  { id: 'pause', label: 'Menú de pausa', keys: ['Escape'] },
  { id: 'recenter', label: 'Centrar cámara', keys: ['Space'] },
  { id: 'zoomIn', label: 'Acercar', keys: ['Equal', 'NumpadAdd'] },
  { id: 'zoomOut', label: 'Alejar', keys: ['Minus', 'NumpadSubtract'] },
  { id: 'emoteWave', label: 'Saludar', keys: ['Digit1'] },
  { id: 'emoteDance', label: 'Bailar', keys: ['Digit2'] },
  { id: 'emoteTalk', label: 'Hablar', keys: ['Digit3'] },
];

const DEFAULTS = {
  keys: Object.fromEntries(ACTIONS.map((a) => [a.id, a.keys])),
  zoom: 2,
  showFps: false,
  shadows: true,
  weatherFx: true,
  dayMinutes: 24,
  edgeScroll: false,
  uiScale: 1,
  musicVolume: 0.5,
  musicMuted: false,
};

const KEY = 've.settings.v1';

class SettingsStore {
  constructor() {
    const saved = load(KEY, {});
    this.data = { ...DEFAULTS, ...saved, keys: { ...DEFAULTS.keys, ...(saved.keys || {}) } };
    this.listeners = new Set();
  }
  get(k) {
    return this.data[k];
  }
  set(k, v) {
    this.data[k] = v;
    save(KEY, this.data);
    this.listeners.forEach((fn) => fn(k, v));
  }
  setKeys(action, codes) {
    this.data.keys = { ...this.data.keys, [action]: codes };
    save(KEY, this.data);
    this.listeners.forEach((fn) => fn('keys', this.data.keys));
  }
  resetKeys() {
    this.data.keys = { ...DEFAULTS.keys };
    save(KEY, this.data);
    this.listeners.forEach((fn) => fn('keys', this.data.keys));
  }
  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

export const settings = new SettingsStore();

/** Nombre legible de una tecla. */
export function keyLabel(code) {
  const map = {
    Space: 'Espacio',
    Enter: 'Enter',
    Escape: 'Esc',
    ShiftLeft: 'Shift',
    ShiftRight: 'Shift der.',
    ControlLeft: 'Ctrl',
    AltLeft: 'Alt',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Equal: '+',
    Minus: '−',
    NumpadAdd: 'Num +',
    NumpadSubtract: 'Num −',
    Tab: 'Tab',
    Backspace: 'Retroceso',
  };
  if (map[code]) return map[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}
