/**
 * Servicio de arte: reparte la generación procedural entre varios Web Workers,
 * registra los resultados como texturas de Phaser y permite sustituir cualquier
 * sprite por un PNG propio mediante /assets/manifest.json (ver README).
 */
import { ANIMS } from './characterArt.js';
import { lowMemory } from '../systems/Touch.js';

export class ArtService {
  constructor() {
    // en celulares, menos generadores a la vez (cada uno ocupa memoria)
    const n = Math.max(1, Math.min(lowMemory() ? 2 : 4, (navigator.hardwareConcurrency || 4) - 1));
    this.workers = [];
    this.pending = new Map();
    this.nextId = 1;
    this.rr = 0;
    try {
      for (let i = 0; i < n; i++) {
        const w = new Worker(new URL('./art.worker.js', import.meta.url), { type: 'module' });
        w.onmessage = (ev) => this.onMessage(ev.data);
        w.onerror = (e) => {
          console.warn('[ArtService] worker no disponible, se usa el hilo principal', e.message);
          this.useFallback();
        };
        this.workers.push(w);
      }
    } catch (err) {
      console.warn('[ArtService] sin Web Workers, se usa el hilo principal', err);
      this.workers = [];
    }
    /** key → { meta, hasGlow } */
    this.registry = new Map();
    this.inflight = new Map();
    this.overrides = {};
    this.textures = null;
  }

  async loadOverrides() {
    try {
      const res = await fetch('assets/manifest.json', { cache: 'no-cache' });
      if (res.ok) {
        const json = await res.json();
        this.overrides = json.overrides || {};
      }
    } catch {
      this.overrides = {};
    }
  }

  attach(textureManager) {
    this.textures = textureManager;
  }

  onMessage(msg) {
    const p = this.pending.get(msg.id);
    if (!p) return;
    this.pending.delete(msg.id);
    if (msg.ok) p.resolve(msg);
    else p.reject(new Error(msg.error));
  }

  /** Si los workers fallan, reenvía las peticiones pendientes al hilo principal. */
  useFallback() {
    if (this.fallback) return;
    this.fallback = true;
    for (const w of this.workers) w.terminate();
    this.workers = [];
    const pending = [...this.pending.entries()];
    this.pending.clear();
    for (const [, p] of pending) this.runLocal(p.kind, p.args).then(p.resolve, p.reject);
  }

  async runLocal(kind, args) {
    const { produce } = await import('./produce.js');
    // ceder el hilo para que la barra de progreso se actualice
    await new Promise((r) => setTimeout(r, 0));
    const mk = (w, h) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    };
    const res = produce(kind, args, mk);
    const meta = { ...res };
    delete meta.canvas;
    delete meta.glow;
    return { ok: true, bitmap: res.canvas, glowBitmap: res.glow || null, meta };
  }

  request(kind, args) {
    if (!this.workers.length) return this.runLocal(kind, args);
    const id = this.nextId++;
    const w = this.workers[this.rr++ % this.workers.length];
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, kind, args });
      w.postMessage({ id, kind, args });
    });
  }

  has(key) {
    return this.registry.has(key);
  }

  get(key) {
    return this.registry.get(key);
  }

  /** Libera una textura generada (se volverá a generar si hace falta). */
  release(key) {
    if (!this.registry.has(key) || this.inflight.has(key)) return;
    this.registry.delete(key);
    for (const k of [key, key + '#glow']) if (this.textures.exists(k)) this.textures.remove(k);
  }

  /**
   * Garantiza que existe la textura `key`. Devuelve los metadatos.
   * @param {string} key clave única de textura
   * @param {string} kind building|tree|prop|vehicle|character
   * @param {object} args parámetros del generador
   */
  ensure(key, kind, args) {
    if (this.registry.has(key)) return Promise.resolve(this.registry.get(key));
    if (this.inflight.has(key)) return this.inflight.get(key);
    const ov = this.overrides[key] || this.overrides[args.overrideKey];
    const job = (ov ? this.loadOverride(key, ov) : this.request(kind, args).then((msg) => this.register(key, kind, msg)))
      .catch((err) => {
        console.error('[ArtService] fallo generando', key, err);
        return null;
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, job);
    return job;
  }

  async loadOverride(key, ov) {
    const img = new Image();
    img.src = 'assets/' + ov.file;
    await img.decode();
    this.textures.addImage(key, img);
    const meta = { originX: ov.originX ?? img.width / 2, originY: ov.originY ?? img.height, width: img.width, height: img.height, ...ov.meta };
    const entry = { key, meta, hasGlow: false };
    this.registry.set(key, entry);
    return entry;
  }

  register(key, kind, msg) {
    const tm = this.textures;
    const toCanvas = (bmp) => {
      const c = document.createElement('canvas');
      c.width = bmp.width;
      c.height = bmp.height;
      c.getContext('2d').drawImage(bmp, 0, 0);
      if (bmp.close) bmp.close();
      return c;
    };
    if (tm.exists(key)) tm.remove(key);
    const canvas = toCanvas(msg.bitmap);
    const tex = tm.addCanvas(key, canvas);
    let hasGlow = false;
    if (msg.glowBitmap) {
      if (tm.exists(key + '#glow')) tm.remove(key + '#glow');
      tm.addCanvas(key + '#glow', toCanvas(msg.glowBitmap));
      hasGlow = true;
    }
    const meta = msg.meta;
    if (kind === 'vehicle') {
      for (let d = 0; d < 8; d++) {
        tex.add(d, 0, d * meta.frameW, 0, meta.frameW, meta.frameH);
        if (hasGlow) tm.get(key + '#glow').add(d, 0, d * meta.frameW, 0, meta.frameW, meta.frameH);
      }
    } else if (kind === 'character') {
      for (const [name, info] of Object.entries(meta.layout)) {
        for (let f = 0; f < info.frames; f++) tex.add(`${name}_${f}`, 0, f * meta.frameW, info.row * meta.frameH, meta.frameW, meta.frameH);
      }
    }
    const entry = { key, meta, hasGlow };
    this.registry.set(key, entry);
    return entry;
  }

  /** Crea las animaciones de Phaser para una hoja de personaje registrada. */
  createCharacterAnims(animManager, key) {
    const entry = this.registry.get(key);
    if (!entry) return;
    for (const name of Object.keys(entry.meta.layout)) {
      const animKey = `${key}:${name}`;
      if (animManager.exists(animKey)) continue;
      const [anim] = name.split('_');
      const def = ANIMS[anim];
      animManager.create({
        key: animKey,
        frames: Array.from({ length: entry.meta.layout[name].frames }, (_, f) => ({ key, frame: `${name}_${f}` })),
        frameRate: def.fps,
        repeat: def.loop ? -1 : 0,
      });
    }
  }

  removeTexture(key) {
    if (this.textures?.exists(key)) this.textures.remove(key);
    if (this.textures?.exists(key + '#glow')) this.textures.remove(key + '#glow');
    this.registry.delete(key);
  }
}

export const artService = new ArtService();
