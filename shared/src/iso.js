import { HALF_W, HALF_H } from './constants.js';

/** Convierte coordenadas de cuadrícula (pueden ser decimales) a píxeles de pantalla del mundo. */
export function gridToScreen(gx, gy, out = { x: 0, y: 0 }) {
  out.x = (gx - gy) * HALF_W;
  out.y = (gx + gy) * HALF_H;
  return out;
}

/** Convierte píxeles de mundo a coordenadas de cuadrícula decimales. */
export function screenToGrid(sx, sy, out = { x: 0, y: 0 }) {
  out.x = (sy / HALF_H + sx / HALF_W) / 2;
  out.y = (sy / HALF_H - sx / HALF_W) / 2;
  return out;
}

/**
 * Índice de dirección 0..7 a partir de un vector en el plano de cuadrícula.
 * 0 = +X (pantalla abajo-derecha), 2 = +Y·+X = sur de pantalla, etc. Cada paso = 45°.
 */
export function dirFromVector(vx, vy) {
  const a = Math.atan2(vy, vx);
  return ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
}

export const DIR_VECTORS = Array.from({ length: 8 }, (_, i) => {
  const a = (i * Math.PI) / 4;
  return { x: Math.cos(a), y: Math.sin(a) };
});

/** Profundidad base para ordenar objetos isométricos (pantalla Y del pie). */
export function depthOf(gx, gy) {
  return (gx + gy) * HALF_H;
}
