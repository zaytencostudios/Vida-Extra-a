import Phaser from 'phaser';
import { valueNoise } from '@vida/shared';
import { settings } from './Settings.js';

export const WEATHER = {
  despejado: { label: 'Despejado', rain: 0, clouds: 0.15, fog: 0, dark: 1, tint: [1, 1, 1], temp: [19, 29], weight: 5 },
  nublado: { label: 'Nublado', rain: 0, clouds: 0.85, fog: 0.05, dark: 0.86, tint: [0.92, 0.95, 1], temp: [15, 22], weight: 3 },
  lluvia: { label: 'Lluvia', rain: 0.55, clouds: 0.9, fog: 0.12, dark: 0.74, tint: [0.86, 0.9, 1.0], temp: [13, 19], weight: 2 },
  tormenta: { label: 'Tormenta', rain: 1, clouds: 1, fog: 0.18, dark: 0.58, tint: [0.8, 0.84, 1.0], temp: [12, 17], lightning: true, weight: 1 },
  niebla: { label: 'Niebla', rain: 0, clouds: 0.3, fog: 0.6, dark: 0.85, tint: [0.95, 0.96, 1], temp: [9, 15], weight: 1 },
};

const PARAMS = ['rain', 'clouds', 'fog', 'dark'];

/**
 * Sistema de clima: lluvia, tormentas con relámpagos, niebla y sombras de nubes.
 * Cambia de forma aleatoria cada pocas horas de juego con transiciones suaves.
 */
export class Weather {
  constructor(scene, initial = 'despejado', seed = 1) {
    this.scene = scene;
    this.type = WEATHER[initial] ? initial : 'despejado';
    this.cur = Object.fromEntries(PARAMS.map((p) => [p, WEATHER[this.type][p]]));
    this.cur.tint = [...WEATHER[this.type].tint];
    this.nextChangeMin = 0;
    this.locked = false;
    this.flash = 0;
    this.flashTimer = 4;
    this.seed = seed;
    this.time = 0;
    this.createTextures();
    this.rainGfx = scene.add.graphics().setDepth(2e6 + 2);
    this.drops = Array.from({ length: 700 }, () => ({ x: Math.random(), y: Math.random(), l: 0.6 + Math.random() * 0.6, s: 0.8 + Math.random() * 0.4 }));
    this.splashes = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), t: Math.random() }));
    this.clouds = [];
    for (let i = 0; i < 7; i++) {
      const img = scene.add.image(0, 0, 'fx:cloud').setDepth(2e6 - 10).setAlpha(0).setScale(2 + Math.random() * 1.5);
      img.setBlendMode(Phaser.BlendModes.MULTIPLY);
      this.clouds.push({ img, ox: Math.random() * 3000, oy: Math.random() * 2000, sp: 14 + Math.random() * 10 });
    }
    this.fog = scene.add.tileSprite(0, 0, 64, 64, 'fx:fog').setDepth(2e6 + 1).setAlpha(0).setOrigin(0.5);
    this.flashRect = scene.add.rectangle(0, 0, 10, 10, 0xdfe8ff).setDepth(2e6 + 3).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
  }

  createTextures() {
    const tm = this.scene.textures;
    if (!tm.exists('fx:cloud')) {
      const c = tm.createCanvas('fx:cloud', 256, 128);
      const ctx = c.getContext();
      const img = ctx.createImageData(256, 128);
      for (let y = 0; y < 128; y++)
        for (let x = 0; x < 256; x++) {
          const dx = (x - 128) / 128;
          const dy = (y - 64) / 64;
          const r = Math.sqrt(dx * dx + dy * dy);
          const n = valueNoise(x / 22, y / 22, 5) * 0.6 + valueNoise(x / 9, y / 9, 6) * 0.4;
          const a = Math.max(0, 1 - r) * n;
          const v = 255 - Math.min(1, a * 1.6) * 90;
          const i = (y * 256 + x) * 4;
          img.data[i] = v;
          img.data[i + 1] = v;
          img.data[i + 2] = Math.min(255, v + 12);
          img.data[i + 3] = 255;
        }
      ctx.putImageData(img, 0, 0);
      c.refresh();
    }
    if (!tm.exists('fx:fog')) {
      const c = tm.createCanvas('fx:fog', 256, 256);
      const ctx = c.getContext();
      const img = ctx.createImageData(256, 256);
      for (let y = 0; y < 256; y++)
        for (let x = 0; x < 256; x++) {
          // ruido periódico para que el patrón se repita sin costuras
          const fx = (x / 256) * Math.PI * 2;
          const fy = (y / 256) * Math.PI * 2;
          const n = valueNoise(Math.cos(fx) * 3 + 10, Math.sin(fx) * 3 + Math.cos(fy) * 3, 9) * 0.6 + valueNoise(Math.sin(fy) * 6 + 20, Math.cos(fx) * 6, 12) * 0.4;
          const i = (y * 256 + x) * 4;
          img.data[i] = 220;
          img.data[i + 1] = 226;
          img.data[i + 2] = 235;
          img.data[i + 3] = Math.floor(80 + n * 175);
        }
      ctx.putImageData(img, 0, 0);
      c.refresh();
    }
  }

  setType(type, instant = false) {
    if (!WEATHER[type]) return;
    this.type = type;
    if (instant) {
      for (const p of PARAMS) this.cur[p] = WEATHER[type][p];
      this.cur.tint = [...WEATHER[type].tint];
    }
  }

  get def() {
    return WEATHER[this.type];
  }

  /** Temperatura aproximada según el clima y la hora. */
  temperature(hour) {
    const [lo, hi] = this.def.temp;
    const k = 0.5 - 0.5 * Math.cos(((hour - 4) / 24) * Math.PI * 2);
    return Math.round(lo + (hi - lo) * k);
  }

  pickRandom() {
    const entries = Object.entries(WEATHER);
    const total = entries.reduce((s, [, w]) => s + w.weight, 0);
    let r = Math.random() * total;
    for (const [k, w] of entries) {
      r -= w.weight;
      if (r <= 0) return k;
    }
    return 'despejado';
  }

  update(dt, clock, cam) {
    this.time += dt;
    const absMin = clock.day * 1440 + clock.minutes;
    if (!this.locked) {
      if (this.nextChangeMin === 0) this.nextChangeMin = absMin + 180 + Math.random() * 300;
      if (absMin > this.nextChangeMin) {
        this.setType(this.pickRandom());
        this.nextChangeMin = absMin + 180 + Math.random() * 360;
      }
    }
    const target = this.def;
    const k = Math.min(1, dt * 0.12);
    for (const p of PARAMS) this.cur[p] += (target[p] - this.cur[p]) * k;
    for (let i = 0; i < 3; i++) this.cur.tint[i] += (target.tint[i] - this.cur.tint[i]) * k;

    const fx = settings.get('weatherFx');
    const view = cam.worldView;
    this.drawRain(dt, view, fx ? this.cur.rain : 0);

    // Nubes (sombras que recorren el suelo)
    const ca = (fx ? this.cur.clouds : 0) * 0.85;
    for (const c of this.clouds) {
      c.ox += c.sp * dt;
      const W = view.width + 900;
      const H = view.height + 600;
      const x = view.x - 450 + (((c.ox % W) + W) % W);
      const y = view.y - 300 + (((c.oy % H) + H) % H);
      c.img.setPosition(x, y).setAlpha(ca);
    }

    // Niebla
    const fogA = fx ? this.cur.fog : 0;
    this.fog.setVisible(fogA > 0.01);
    if (fogA > 0.01) {
      this.fog.setPosition(view.centerX, view.centerY);
      this.fog.setSize(view.width + 64, view.height + 64);
      this.fog.tilePositionX = view.x * 0.6 + this.time * 12;
      this.fog.tilePositionY = view.y * 0.6;
      this.fog.setAlpha(fogA);
    }

    // Relámpagos
    if (target.lightning && fx) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.flash = 1;
        this.flashTimer = 5 + Math.random() * 12;
        this.scene.events.emit('thunder');
      }
    }
    this.flash = Math.max(0, this.flash - dt * 2.8);
    const f = this.flash > 0.6 ? 0.55 : this.flash > 0.4 ? 0.1 : this.flash > 0.2 ? 0.35 : this.flash * 0.6;
    this.flashRect.setPosition(view.centerX, view.centerY).setSize(view.width + 20, view.height + 20).setAlpha(f);
    this.flashRect.setVisible(f > 0.01);
  }

  drawRain(dt, view, intensity) {
    const g = this.rainGfx;
    g.clear();
    if (intensity < 0.02) return;
    const n = Math.floor(this.drops.length * intensity);
    const zoom = this.scene.cameras.main.zoom;
    const len = 16 / Math.max(0.6, zoom);
    g.lineStyle(1 / zoom, 0xc8d8f0, 0.55);
    for (let i = 0; i < n; i++) {
      const d = this.drops[i];
      d.y += dt * 1.4 * d.s;
      d.x -= dt * 0.18 * d.s;
      if (d.y > 1) {
        d.y -= 1;
        d.x = Math.random();
      }
      if (d.x < 0) d.x += 1;
      const x = view.x + d.x * view.width;
      const y = view.y + d.y * view.height;
      g.lineBetween(x, y, x - len * 0.25 * d.l, y - len * d.l);
    }
    g.fillStyle(0xdbe6f5, 0.5);
    const ns = Math.floor(this.splashes.length * intensity);
    for (let i = 0; i < ns; i++) {
      const s = this.splashes[i];
      s.t += dt * 3;
      if (s.t > 1) {
        s.t = 0;
        s.x = Math.random();
        s.y = Math.random();
      }
      const r = (1 + s.t * 3) / zoom;
      g.fillEllipse(view.x + s.x * view.width, view.y + s.y * view.height, r * 2, r);
    }
  }
}
