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

let lowCached = null;
/**
 * Modo ligero (celulares, tabletas y equipos con poca memoria): menos aspectos
 * de vecinos y de coches, edificios lejanos liberados de la memoria y sombras
 * a media resolución. Evita que el navegador del teléfono cierre la pestaña.
 * Se puede forzar con ?ligero=1 o desactivar con ?ligero=0.
 */
export function lowMemory() {
  if (lowCached !== null) return lowCached;
  try {
    const q = new URLSearchParams(location.search).get('ligero');
    if (q === '1' || q === '0') return (lowCached = q === '1');
    lowCached = isTouch() || (navigator.deviceMemory ? navigator.deviceMemory <= 4 : false);
  } catch {
    lowCached = false;
  }
  return lowCached;
}

export const LOW_MEMORY_LIMITS = Object.freeze({ npcLooks: 28, trafficCars: 26, police: 4, thieves: 3, preloadRadius: 18 });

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
