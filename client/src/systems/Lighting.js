/**
 * Curvas de iluminación ambiental del ciclo día/noche.
 * ambient: color multiplicativo; glow: intensidad de luces artificiales; shadow: opacidad de sombras.
 */
const KEYS = [
  { h: 0, ambient: [0.27, 0.31, 0.55], glow: 1, shadow: 0, sky: '#0d1430' },
  { h: 4.5, ambient: [0.3, 0.33, 0.58], glow: 1, shadow: 0, sky: '#141b3d' },
  { h: 6, ambient: [0.72, 0.6, 0.68], glow: 0.6, shadow: 0.08, sky: '#e39a7a' },
  { h: 7.2, ambient: [0.98, 0.86, 0.78], glow: 0.05, shadow: 0.22, sky: '#f6c99a' },
  { h: 9, ambient: [1, 0.98, 0.94], glow: 0, shadow: 0.3, sky: '#9fcbe8' },
  { h: 13, ambient: [1, 1, 1], glow: 0, shadow: 0.32, sky: '#8fc3ea' },
  { h: 17, ambient: [1, 0.95, 0.86], glow: 0, shadow: 0.3, sky: '#a9c7e0' },
  { h: 18.6, ambient: [0.98, 0.74, 0.58], glow: 0.25, shadow: 0.2, sky: '#f19a6b' },
  { h: 19.6, ambient: [0.62, 0.5, 0.68], glow: 0.75, shadow: 0.06, sky: '#5b3f6e' },
  { h: 21, ambient: [0.34, 0.36, 0.6], glow: 1, shadow: 0, sky: '#1a1f45' },
  { h: 24, ambient: [0.27, 0.31, 0.55], glow: 1, shadow: 0, sky: '#0d1430' },
];

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const r = Math.round(lerp((pa >> 16) & 255, (pb >> 16) & 255, t));
  const g = Math.round(lerp((pa >> 8) & 255, (pb >> 8) & 255, t));
  const bl = Math.round(lerp(pa & 255, pb & 255, t));
  return (r << 16) | (g << 8) | bl;
}

export function lightingAt(hour) {
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].h <= hour) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const t = Math.max(0, Math.min(1, (hour - a.h) / (b.h - a.h)));
  const s = t * t * (3 - 2 * t);
  return {
    ambient: a.ambient.map((v, k) => lerp(v, b.ambient[k], s)),
    glow: lerp(a.glow, b.glow, s),
    shadow: lerp(a.shadow, b.shadow, s),
    sky: lerpHex(a.sky, b.sky, s),
  };
}

export function rgbToInt([r, g, b]) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  return (c(r) << 16) | (c(g) << 8) | c(b);
}
