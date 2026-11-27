/** Detección de pantallas táctiles (celulares y tabletas). */
let cached = null;

export function isTouch() {
  if (cached !== null) return cached;
  try {
    cached = !!(window.matchMedia?.('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && window.matchMedia?.('(hover: none)').matches));
  } catch {
    cached = false;
  }
  return cached;
}

/** Vecinos en dispositivos táctiles: menos para que los teléfonos vayan fluidos. */
export const TOUCH_NPC_COUNT = 320;

export function toggleFullscreen() {
  const d = document;
  const el = d.documentElement;
  try {
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    else (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el, { navigationUI: 'hide' })?.catch?.(() => {});
  } catch {
    /* algunos navegadores (iPhone) no permiten pantalla completa */
  }
}

export function fullscreenSupported() {
  const el = document.documentElement;
  return !!(el.requestFullscreen || el.webkitRequestFullscreen);
}
