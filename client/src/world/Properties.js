import Phaser from 'phaser';
import {
  gridToScreen,
  HALF_H,
  FURNITURE_BY_ID,
  footprint,
  parseEdge,
  edgeKey,
  wallBlocksStep,
  circleHitsWalls,
  emptyProperty,
  tileInLot,
} from '@vida/shared';
import { renderEdge, renderFurniture, floorTile } from '../art/buildArt.js';
import { DEPTH } from './WorldRenderer.js';

const TEX_META = new Map();

/**
 * Propiedades de los jugadores (fase 4): terrenos comprados y todo lo
 * construido en ellos. Dibuja suelos, paredes y muebles; aplica colisiones;
 * recorta las paredes que tapan el interior.
 *
 * Estado serializable por terreno (se guarda en el mundo):
 *   { owner, sharedWith, walls: {"h:x,y": {k, c}}, floors: {"x,y": tipo},
 *     objects: [{id, t, x, y, r, c}], nextId, boughtAt }
 */
export class Properties {
  constructor(scene, world, map, state = {}) {
    this.scene = scene;
    this.world = world;
    this.map = map;
    this.props = {};
    for (const [id, p] of Object.entries(state || {})) if (this.lot(id)) this.props[id] = { ...emptyProperty(p.owner), ...p };
    this.sprites = {}; // lotId → [gameObjects]
    this.blockedTiles = {}; // lotId → [[x,y]]
    this.walls = {}; // índice combinado de todos los muros
    this.cutMode = 'auto'; // auto | up | cut | down
    this.activeLot = null; // terreno donde está el jugador o que se edita
    this.listeners = new Set();
    this.tilesChanged = null;
    /** En un mundo en línea: id (y nombre de usuario) del jugador local. null = todo es tuyo. */
    this.me = null;
    this.meUser = null;
    /** true mientras se aplica un cambio llegado de otro jugador (no se reenvía). */
    this.remote = false;
    for (const id of Object.keys(this.props)) {
      this.hideSign(id);
      this.rebuild(id);
    }
  }

  lot(id) {
    return this.map.lots.find((l) => l.id === id) || null;
  }

  lotAt(x, y) {
    return this.map.lotAt(Math.floor(x), Math.floor(y));
  }

  /** ¿La propiedad es del jugador local (o compartida con él)? */
  isMine(p) {
    if (!p) return false;
    if (!this.me) return true;
    return p.owner === this.me || (p.sharedWith || []).some((s) => s === this.me || (this.meUser && s === this.meUser));
  }

  /** Propiedad del jugador local (o null si no es suya o no está comprada). */
  owned(id) {
    const p = this.props[id];
    return this.isMine(p) ? p : null;
  }

  /** ¿Alguien compró ya este terreno? */
  taken(id) {
    return !!this.props[id];
  }

  ownedLots() {
    return Object.keys(this.props)
      .filter((id) => this.isMine(this.props[id]))
      .map((id) => this.lot(id));
  }

  /** Sólo las propiedades del jugador local (facturas). */
  serializeMine() {
    const out = {};
    for (const [id, p] of Object.entries(this.props)) if (this.isMine(p)) out[id] = JSON.parse(JSON.stringify(p));
    return out;
  }

  /** Aplica una propiedad recibida del servidor (otro jugador compró o construyó). */
  applyRemote(id, prop) {
    if (!this.lot(id)) return;
    this.remote = true;
    try {
      this.props[id] = { ...emptyProperty(prop.owner), ...prop };
      this.hideSign(id);
      this.changed(id);
    } finally {
      this.remote = false;
    }
  }

  serialize() {
    return JSON.parse(JSON.stringify(this.props));
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  changed(id) {
    this.rebuild(id);
    for (const fn of this.listeners) fn(id);
  }

  // ───────── Compra ─────────

  buy(id, owner) {
    if (this.props[id]) return false;
    this.props[id] = emptyProperty(owner);
    this.hideSign(id);
    this.changed(id);
    return true;
  }

  hideSign(id) {
    const sign = this.map.objects.find((o) => o.type === 'sale_sign' && o.lot === id);
    if (sign && !sign.removed) {
      sign.removed = true;
      this.world.removeObject?.(sign.id);
    }
  }

  // ───────── Índices de colisión ─────────

  reindexWalls() {
    this.walls = {};
    for (const p of Object.values(this.props)) Object.assign(this.walls, p.walls);
  }

  /** Para la búsqueda de rutas: ¿un muro bloquea el paso de a a b? */
  edgeBlocked = (ax, ay, bx, by) => wallBlocksStep(this.walls, ax, ay, bx, by);

  /** Para el movimiento con teclado: ¿el círculo choca con un muro? */
  hitsWalls = (cx, cy, r) => circleHitsWalls(this.walls, cx, cy, r);

  applyBlocking(id) {
    const m = this.map;
    const changed = [];
    for (const [x, y] of this.blockedTiles[id] || []) {
      m.blocked[m.idx(x, y)] = 0;
      changed.push([x, y]);
    }
    const now = [];
    const p = this.props[id];
    if (p) {
      for (const o of p.objects) {
        const item = FURNITURE_BY_ID[o.t];
        if (!item || item.flat) continue;
        const { w, d } = footprint(item, o.r || 0);
        for (let j = o.y; j < o.y + d; j++) for (let i = o.x; i < o.x + w; i++) now.push([i, j]);
      }
      for (const [k, type] of Object.entries(p.floors)) if (type === 'pool') now.push(k.split(',').map(Number));
    }
    for (const [x, y] of now) {
      m.blocked[m.idx(x, y)] = 1;
      changed.push([x, y]);
    }
    this.blockedTiles[id] = now;
    this.tilesChanged?.(changed);
  }

  /** Asientos (sofás, sillas, camastros…) que los personajes pueden usar como bancos. */
  seats() {
    const out = [];
    for (const p of Object.values(this.props))
      for (const o of p.objects) {
        const item = FURNITURE_BY_ID[o.t];
        if (!item?.seat) continue;
        const { w, d } = footprint(item, o.r || 0);
        // en piezas largas (camastro) sólo el primer tramo sirve de asiento
        const tiles = w * d > 1 && item.id === 'lounger' ? [[o.x, o.y]] : [];
        if (!tiles.length) for (let j = o.y; j < o.y + d; j++) for (let i = o.x; i < o.x + w; i++) tiles.push([i, j]);
        for (const [x, y] of tiles) out.push({ x, y, rot: o.r || 0, type: 'bench', furniture: o.id, sitOffset: o.t === 'chair' || o.t === 'toilet' ? 7 : 8 });
      }
    return out;
  }

  // ───────── Dibujo ─────────

  texture(key, make) {
    const tm = this.scene.textures;
    // las texturas sobreviven al reinicio de la escena: su información también
    if (!tm.exists(key) || !TEX_META.has(key)) {
      const res = make();
      if (tm.exists(key)) tm.remove(key);
      if (tm.exists(key + '#glow')) tm.remove(key + '#glow');
      tm.addCanvas(key, res.canvas);
      if (res.glow) tm.addCanvas(key + '#glow', res.glow);
      TEX_META.set(key, { ox: res.originX, oy: res.originY, w: res.width, h: res.height, glow: !!res.glow, light: res.light });
    }
    return TEX_META.get(key);
  }

  floorKey(type) {
    const key = 'floor:' + type;
    const tm = this.scene.textures;
    if (!tm.exists(key)) tm.addCanvas(key, floorTile(type));
    return key;
  }

  edgeTexture(e, o, cut) {
    const key = `edge:${e.k}:${o}:${e.c || ''}:${cut ? 1 : 0}`;
    return { key, meta: this.texture(key, () => renderEdge(e.k, o, e.c, cut)) };
  }

  furnitureTexture(o) {
    const key = `fur:${o.t}:${o.r || 0}:${o.c || ''}`;
    return { key, meta: this.texture(key, () => renderFurniture(o.t, o.r || 0, o.c)) };
  }

  clearSprites(id) {
    for (const s of this.sprites[id] || []) {
      this.world.unregisterTintable(s);
      s.destroy();
    }
    this.sprites[id] = [];
  }

  /** Vuelve a dibujar un terreno completo (suelos, muros, muebles). */
  rebuild(id) {
    this.clearSprites(id);
    this.reindexWalls();
    this.applyBlocking(id);
    const p = this.props[id];
    if (!p) return;
    const scene = this.scene;
    const list = this.sprites[id];
    const tint = (s) => {
      this.world.registerTintable(s);
      list.push(s);
      return s;
    };
    // suelos
    for (const [k, type] of Object.entries(p.floors)) {
      const [x, y] = k.split(',').map(Number);
      const s = gridToScreen(x, y);
      tint(scene.add.image(s.x - 32, s.y, this.floorKey(type)).setOrigin(0, 0).setDepth(DEPTH.SHADOW + 20));
    }
    // muros
    for (const [k, e] of Object.entries(p.walls)) {
      const { o, x, y } = parseEdge(k);
      const cut = this.isCut(id, o, x, y, e);
      const { key, meta } = this.edgeTexture(e, o, cut);
      const s = gridToScreen(x, y);
      const img = tint(scene.add.image(s.x, s.y, key).setOrigin(meta.ox / meta.w, meta.oy / meta.h));
      img.setDepth((o === 'h' ? x + 0.5 + y : x + y + 0.5) * HALF_H - 0.2);
      img.edge = { o, x, y, k, cut };
      if (meta.glow) {
        const g = scene.add.image(s.x, s.y, key + '#glow').setOrigin(img.originX, img.originY).setDepth(img.depth + 0.01).setBlendMode(Phaser.BlendModes.ADD).setAlpha(this.world.glow * 0.7);
        g.isGlow = 0.7;
        list.push(g);
      }
    }
    // muebles
    for (const o of p.objects) {
      const item = FURNITURE_BY_ID[o.t];
      if (!item) continue;
      const { key, meta } = this.furnitureTexture(o);
      const s = gridToScreen(o.x, o.y);
      const { w, d } = footprint(item, o.r || 0);
      const img = tint(scene.add.image(s.x, s.y, key).setOrigin(meta.ox / meta.w, meta.oy / meta.h));
      img.setDepth(item.flat ? DEPTH.SHADOW + 25 : (o.x + w / 2 + o.y + d / 2) * HALF_H);
      img.furniture = o;
      if (meta.glow) {
        const g = scene.add.image(s.x, s.y, key + '#glow').setOrigin(img.originX, img.originY).setDepth(img.depth + 0.01).setBlendMode(Phaser.BlendModes.ADD).setAlpha(this.world.glow);
        g.isGlow = 1;
        list.push(g);
      }
      if (meta.light) {
        const [lx, ly] = meta.light;
        const pool = scene.add.image(s.x + (lx - ly), s.y + (lx + ly) / 2, 'fx:pool').setDepth(DEPTH.SHADOW + 30).setBlendMode(Phaser.BlendModes.ADD).setScale(0.7).setAlpha(this.world.glow);
        pool.isGlow = 1;
        list.push(pool);
      }
    }
  }

  /** ¿Este muro se dibuja recortado? */
  isCut(id, o, x, y, e) {
    if (e.k === 'fence') return false;
    const mode = this.cutMode === 'auto' ? (this.activeLot === id ? 'cut' : 'up') : this.cutMode;
    if (mode === 'up') return false;
    if (mode === 'down') return true;
    // recortado: se bajan los muros que tienen interior detrás (hacia la cámara tapan la casa)
    const p = this.props[id];
    const behind = o === 'h' ? `${x},${y - 1}` : `${x - 1},${y}`;
    return !!p.floors[behind];
  }

  /** Actualiza qué terreno está "activo" (para recortar sus muros). */
  setActiveLot(id) {
    if (this.activeLot === id) return;
    const prev = this.activeLot;
    this.activeLot = id;
    if (prev && this.props[prev]) this.refreshCut(prev);
    if (id && this.props[id]) this.refreshCut(id);
  }

  setCutMode(mode) {
    this.cutMode = mode;
    for (const id of Object.keys(this.props)) this.refreshCut(id);
  }

  refreshCut(id) {
    for (const s of this.sprites[id] || []) {
      if (!s.edge) continue;
      const e = this.props[id].walls[edgeKey(s.edge.o, s.edge.x, s.edge.y)];
      if (!e) continue;
      const cut = this.isCut(id, s.edge.o, s.edge.x, s.edge.y, e);
      if (cut === s.edge.cut) continue;
      const { key, meta } = this.edgeTexture(e, s.edge.o, cut);
      s.setTexture(key).setOrigin(meta.ox / meta.w, meta.oy / meta.h);
      s.edge.cut = cut;
    }
  }

  /** Luces nocturnas de ventanas, pantallas y lámparas. */
  updateGlow(glow) {
    for (const list of Object.values(this.sprites)) for (const s of list) if (s.isGlow) s.setAlpha(glow * s.isGlow);
  }

  /** Terreno propio que contiene la posición, o null. */
  ownedLotAt(x, y) {
    const lot = this.lotAt(x, y);
    return lot && this.owned(lot.id) ? lot : null;
  }

  /** Terreno comprado por cualquiera (para recortar sus paredes al entrar). */
  takenLotAt(x, y) {
    const lot = this.lotAt(x, y);
    return lot && this.props[lot.id] ? lot : null;
  }

  insideLot(id, x, y) {
    const lot = this.lot(id);
    return lot && tileInLot(lot, Math.floor(x), Math.floor(y));
  }
}
