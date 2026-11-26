/** Utilidades de color para generación de pixel art. */

export function hex(h) {
  const v = parseInt(h.replace('#', ''), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export function toHex([r, g, b]) {
  return '#' + [r, g, b].map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('');
}

export function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function scale(c, k) {
  return [c[0] * k, c[1] * k, c[2] * k];
}

export function clamp255(c) {
  return [Math.max(0, Math.min(255, c[0])), Math.max(0, Math.min(255, c[1])), Math.max(0, Math.min(255, c[2]))];
}

const SHADOW_TINT = [52, 44, 92];
const LIGHT_TINT = [255, 236, 190];

/**
 * Aplica iluminación en bandas al estilo pixel art: las sombras se desplazan
 * hacia tonos fríos y las luces hacia tonos cálidos.
 */
export function shade(c, s) {
  if (s < 1) {
    const k = 1 - s;
    const base = scale(c, 0.35 + 0.65 * s);
    return clamp255(mix(base, mix(base, SHADOW_TINT, 0.5), Math.min(1, k * 0.9)));
  }
  const k = Math.min(1, (s - 1) * 1.6);
  return clamp255(mix(c, mix(c, LIGHT_TINT, 0.55), k * 0.6).map((v) => v * (1 + (s - 1) * 0.25)));
}

export function jitter(c, amount, r) {
  const d = (r - 0.5) * 2 * amount;
  return [c[0] + d, c[1] + d, c[2] + d];
}

/** Paleta de vehículos/ropa base reutilizable. */
export const CAR_COLORS = ['#c0392b', '#2e86c1', '#f4f1ea', '#2c3e50', '#7f8c8d', '#e1b12c', '#27ae60', '#8e44ad'].map(hex);
