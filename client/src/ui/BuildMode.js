import Phaser from 'phaser';
import {
  screenToGrid,
  gridToScreen,
  HALF_W,
  HALF_H,
  FURNITURE,
  FURNITURE_BY_ID,
  FLOOR_TYPES,
  WALL_COLORS,
  WALL_PRICE,
  FLOOR_PRICE,
  PAINT_PRICE,
  SELL_REFUND,
  PREFABS,
  edgeKey,
  edgeInLot,
  edgesAlongLine,
  tileInLot,
  footprint,
  occupies,
  checkFurniture,
  applyPrefab,
  emptyProperty,
  propertyValue,
} from '@vida/shared';
import { h, icon, uiRoot } from './dom.js';
import { toast } from './Toast.js';
import { input } from '../systems/Input.js';
import { renderEdge, renderFurniture, floorTile } from '../art/buildArt.js';
import { openShare } from './PropertiesPanel.js';

const CATS = [
  ['casas', 'Casas listas'],
  ['paredes', 'Paredes'],
  ['aberturas', 'Puertas y ventanas'],
  ['suelos', 'Suelos'],
  ['pintura', 'Pintura'],
  ['sala', 'Sala'],
  ['cocina', 'Cocina'],
  ['baño', 'Baño'],
  ['recámara', 'Recámara'],
  ['jardín', 'Jardín'],
  ['herramientas', 'Herramientas'],
];

const fmt = (n) => '§ ' + Math.round(n).toLocaleString('es');

/**
 * Modo construcción sobre un terreno propio: paredes, puertas, ventanas,
 * suelos, pintura, muebles, jardín y casas prefabricadas, con vista previa,
 * rotación, mover, eliminar (reembolso del 80 %) y deshacer.
 */
export class BuildMode {
  constructor(scene) {
    this.scene = scene;
    this.active = false;
    this.thumbs = new Map();
  }

  get props() {
    return this.scene.properties;
  }

  enter(lotId) {
    if (this.active) this.exit();
    const lot = this.props.lot(lotId);
    if (!lot || !this.props.owned(lotId)) return;
    this.active = true;
    this.lot = lot;
    this.lotId = lotId;
    this.prop = this.props.owned(lotId);
    this.undoStack = [];
    this.tool = { type: 'furniture', id: 'sofa', rot: 0, color: FURNITURE_BY_ID.sofa.colors[0] };
    this.cat = this.prop.objects.length || Object.keys(this.prop.walls).length ? 'sala' : 'casas';
    this.props.activeLot = lotId;
    this.props.setCutMode('cut');
    this.gfx = this.scene.add.graphics().setDepth(2e6 - 30);
    this.grid = this.scene.add.graphics().setDepth(DEPTH_GRID);
    this.ghosts = [];
    this.drawGrid();
    // cámara libre centrada en el terreno
    const cam = this.scene.camCtl;
    cam.follow = false;
    const c = gridToScreen(lot.x + lot.w / 2, lot.y + lot.d / 2);
    cam.cx = c.x;
    cam.cy = c.y;
    if (cam.zoomTarget < 2) cam.zoomTarget = 2;
    this.onDown = (p) => this.pointerDown(p);
    this.onMove = (p) => this.pointerMove(p);
    this.onUp = (p) => this.pointerUp(p);
    this.scene.input.on('pointerdown', this.onDown);
    this.scene.input.on('pointermove', this.onMove);
    this.scene.input.on('pointerup', this.onUp);
    this.onKey = (e) => this.key(e);
    window.addEventListener('keydown', this.onKey);
    this.buildUI();
    document.body.classList.add('building');
  }

  exit() {
    if (!this.active) return;
    if (this.held) this.cancelHeld();
    this.active = false;
    this.scene.input.off('pointerdown', this.onDown);
    this.scene.input.off('pointermove', this.onMove);
    this.scene.input.off('pointerup', this.onUp);
    window.removeEventListener('keydown', this.onKey);
    this.clearGhosts();
    this.gfx.destroy();
    this.grid.destroy();
    this.top?.remove();
    this.panel?.remove();
    document.body.classList.remove('building');
    this.props.setCutMode('auto');
    this.scene.camCtl.recenter();
    this.scene.saveGame();
  }

  // ───────── Dinero y deshacer ─────────

  pay(amount) {
    if (amount > this.scene.money) {
      toast(`No tienes suficiente dinero (${fmt(amount)}).`, 'warn', 2200);
      return false;
    }
    this.scene.setMoney(this.scene.money - amount);
    return true;
  }

  snapshot() {
    this.undoStack.push({ prop: JSON.stringify(this.prop), money: this.scene.money });
    if (this.undoStack.length > 60) this.undoStack.shift();
  }

  undo() {
    const s = this.undoStack.pop();
    if (!s) return toast('No hay nada que deshacer', 'info', 1200);
    const data = JSON.parse(s.prop);
    for (const k of Object.keys(this.prop)) delete this.prop[k];
    Object.assign(this.prop, data);
    this.scene.setMoney(s.money);
    this.commit();
  }

  commit() {
    this.props.changed(this.lotId);
    this.refreshMoney();
  }

  // ───────── Entrada ─────────

  gridAt(p) {
    return screenToGrid(p.worldX, p.worldY);
  }

  pickEdge(g) {
    const fx = g.x - Math.floor(g.x);
    const fy = g.y - Math.floor(g.y);
    const dh = Math.min(fy, 1 - fy);
    const dv = Math.min(fx, 1 - fx);
    if (dh < dv) return { o: 'h', x: Math.floor(g.x), y: Math.round(g.y), dist: dh };
    return { o: 'v', x: Math.round(g.x), y: Math.floor(g.y), dist: dv };
  }

  objectAt(tx, ty) {
    return this.prop.objects.find((o) => occupies(o, tx, ty)) || null;
  }

  pointerDown(p) {
    if (!p.leftButtonDown() || this.overUI(p)) return;
    const g = this.gridAt(p);
    const t = this.tool;
    if (['wall', 'fence'].includes(t.type)) this.drag = { kind: t.type, start: { x: Math.round(g.x), y: Math.round(g.y) }, end: { x: Math.round(g.x), y: Math.round(g.y) } };
    else if (t.type === 'floor') this.drag = { kind: 'floor', start: { x: Math.floor(g.x), y: Math.floor(g.y) }, end: { x: Math.floor(g.x), y: Math.floor(g.y) } };
    else this.click(g);
    this.preview(g);
  }

  pointerMove(p) {
    if (!this.active) return;
    const g = this.gridAt(p);
    if (this.drag) {
      if (this.drag.kind === 'floor') this.drag.end = { x: Math.floor(g.x), y: Math.floor(g.y) };
      else this.drag.end = { x: Math.round(g.x), y: Math.round(g.y) };
    }
    this.lastG = g;
    this.preview(g);
  }

  pointerUp() {
    if (!this.drag) return;
    const d = this.drag;
    this.drag = null;
    if (d.kind === 'floor') this.placeFloors(d.start, d.end);
    else this.placeWalls(d.kind, d.start, d.end);
    if (this.lastG) this.preview(this.lastG);
  }

  overUI(p) {
    const el = document.elementFromPoint(p.event?.clientX ?? 0, p.event?.clientY ?? 0);
    return el && el.closest && el.closest('.build-panel, .build-top, .modal-backdrop');
  }

  key(e) {
    if (input.isTyping()) return;
    if (e.code === 'KeyR') {
      this.rotate(e.shiftKey ? -1 : 1);
      e.preventDefault();
    } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
      this.undo();
      e.preventDefault();
    } else if (e.code === 'Delete' || e.code === 'Backspace') {
      if (this.lastG) this.deleteAt(this.lastG);
    }
  }

  /** Esc: suelta lo que tienes en la mano o sale del modo construcción. */
  escape() {
    if (this.held) {
      this.cancelHeld();
      return;
    }
    if (this.drag) {
      this.drag = null;
      this.clearGhosts();
      return;
    }
    this.exit();
  }

  rotate(dir) {
    if (this.tool.type === 'furniture' || this.tool.type === 'held') {
      this.tool.rot = (this.tool.rot + dir + 4) % 4;
      if (this.lastG) this.preview(this.lastG);
    }
  }

  // ───────── Acciones ─────────

  click(g) {
    const t = this.tool;
    const tx = Math.floor(g.x);
    const ty = Math.floor(g.y);
    switch (t.type) {
      case 'door':
      case 'window': {
        const e = this.pickEdge(g);
        if (!edgeInLot(this.lot, e.o, e.x, e.y)) return toast('Sólo puedes construir dentro de tu terreno', 'warn', 1500);
        const key = edgeKey(e.o, e.x, e.y);
        const cur = this.prop.walls[key];
        if (cur?.k === t.type) return;
        this.snapshot();
        if (!this.pay(WALL_PRICE[t.type])) return this.undoStack.pop();
        this.prop.walls[key] = { k: t.type, c: cur?.c || '#f3eee4' };
        this.commit();
        break;
      }
      case 'paint': {
        const e = this.pickEdge(g);
        const key = edgeKey(e.o, e.x, e.y);
        const cur = this.prop.walls[key];
        if (!cur || cur.k === 'fence') return toast('Haz clic sobre una pared para pintarla', 'info', 1400);
        if (cur.c === t.color) return;
        this.snapshot();
        if (!this.pay(PAINT_PRICE)) return this.undoStack.pop();
        cur.c = t.color;
        this.commit();
        break;
      }
      case 'furniture':
      case 'held': {
        const item = FURNITURE_BY_ID[t.id];
        const why = checkFurniture(this.lot, this.prop, item, tx, ty, t.rot, (x, y) => this.scene.map.isBlocked(x, y) && !this.ownBlocked(x, y));
        if (why) return toast(why, 'warn', 1300);
        if (t.type === 'held') {
          this.prop.objects.push({ ...this.held, x: tx, y: ty, r: t.rot });
          this.held = null;
          this.tool = { type: 'move' };
          this.commit();
          this.renderPanel();
          return;
        }
        this.snapshot();
        if (!this.pay(item.price)) return this.undoStack.pop();
        this.prop.objects.push({ id: this.prop.nextId++, t: item.id, x: tx, y: ty, r: t.rot, c: t.color || item.colors?.[0] || null });
        this.commit();
        break;
      }
      case 'prefab': {
        const pf = PREFABS.find((x) => x.id === t.id);
        const test = emptyProperty('x');
        const r = applyPrefab(pf, this.lot, test);
        if (r.error) return toast(r.error, 'warn', 2400);
        if (Object.keys(this.prop.walls).length || this.prop.objects.length) return toast('Vacía el terreno antes de poner una casa prefabricada', 'warn', 2400);
        this.snapshot();
        if (!this.pay(r.cost)) return this.undoStack.pop();
        Object.assign(this.prop.walls, test.walls);
        Object.assign(this.prop.floors, test.floors);
        for (const o of test.objects) this.prop.objects.push({ ...o, id: this.prop.nextId++ });
        this.commit();
        toast(`«${pf.name}» construida por ${fmt(r.cost)}`, 'ok');
        this.cat = 'sala';
        this.tool = { type: 'move' };
        this.renderPanel();
        break;
      }
      case 'move': {
        const o = this.objectAt(tx, ty);
        if (!o) return;
        this.held = o;
        this.heldFrom = { ...o };
        this.prop.objects = this.prop.objects.filter((x) => x !== o);
        this.tool = { type: 'held', id: o.t, rot: o.r || 0, color: o.c };
        this.commit();
        break;
      }
      case 'delete':
        this.deleteAt(g);
        break;
      default:
        break;
    }
    this.preview(g);
  }

  /** Baldosas bloqueadas por muebles de este mismo terreno (se gestionan aparte). */
  ownBlocked(x, y) {
    return this.prop.objects.some((o) => occupies(o, x, y)) || this.prop.floors[`${x},${y}`] === 'pool';
  }

  cancelHeld() {
    if (!this.held) return;
    this.prop.objects.push(this.heldFrom);
    this.held = null;
    this.tool = { type: 'move' };
    this.commit();
    this.renderPanel();
  }

  deleteAt(g) {
    const tx = Math.floor(g.x);
    const ty = Math.floor(g.y);
    const o = this.objectAt(tx, ty);
    this.snapshot();
    if (o) {
      this.prop.objects = this.prop.objects.filter((x) => x !== o);
      this.scene.setMoney(this.scene.money + Math.round(FURNITURE_BY_ID[o.t].price * SELL_REFUND));
      return this.commit();
    }
    const e = this.pickEdge(g);
    const key = edgeKey(e.o, e.x, e.y);
    if (e.dist < 0.22 && this.prop.walls[key]) {
      const k = this.prop.walls[key].k;
      delete this.prop.walls[key];
      this.scene.setMoney(this.scene.money + Math.round(WALL_PRICE[k] * SELL_REFUND));
      return this.commit();
    }
    if (this.prop.floors[`${tx},${ty}`]) {
      delete this.prop.floors[`${tx},${ty}`];
      this.scene.setMoney(this.scene.money + Math.round(FLOOR_PRICE * SELL_REFUND));
      return this.commit();
    }
    this.undoStack.pop();
  }

  placeWalls(kind, a, b) {
    const keys = edgesAlongLine(a.x, a.y, b.x, b.y).filter((k) => {
      const [o, rest] = k.split(':');
      const [x, y] = rest.split(',').map(Number);
      return edgeInLot(this.lot, o, x, y) && !this.prop.walls[k];
    });
    if (!keys.length) return;
    const cost = keys.length * WALL_PRICE[kind];
    this.snapshot();
    if (!this.pay(cost)) return this.undoStack.pop();
    for (const k of keys) this.prop.walls[k] = { k: kind, c: kind === 'fence' ? null : this.tool.color || '#f3eee4' };
    this.commit();
  }

  placeFloors(a, b) {
    const tiles = [];
    for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++)
      for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) {
        if (!tileInLot(this.lot, x, y)) continue;
        if (this.prop.floors[`${x},${y}`] === this.tool.floor) continue;
        if (this.tool.floor === 'pool' && this.objectAt(x, y)) continue;
        tiles.push(`${x},${y}`);
      }
    if (!tiles.length) return;
    this.snapshot();
    if (!this.pay(tiles.length * FLOOR_PRICE)) return this.undoStack.pop();
    for (const k of tiles) this.prop.floors[k] = this.tool.floor;
    this.commit();
  }

  // ───────── Vista previa ─────────

  clearGhosts() {
    for (const g of this.ghosts) g.destroy();
    this.ghosts = [];
    this.gfx?.clear();
  }

  diamond(x, y, color, alpha) {
    const s = gridToScreen(x, y);
    this.gfx.fillStyle(color, alpha);
    this.gfx.lineStyle(1, color, 0.9);
    const pts = [s.x, s.y, s.x + HALF_W, s.y + HALF_H, s.x, s.y + 2 * HALF_H, s.x - HALF_W, s.y + HALF_H];
    this.gfx.fillPoints(
      [0, 2, 4, 6].map((i) => ({ x: pts[i], y: pts[i + 1] })),
      true
    );
    this.gfx.strokePoints(
      [0, 2, 4, 6].map((i) => ({ x: pts[i], y: pts[i + 1] })),
      true
    );
  }

  edgeGhost(o, x, y, color, height = 40) {
    const a = gridToScreen(x, y);
    const b = o === 'h' ? gridToScreen(x + 1, y) : gridToScreen(x, y + 1);
    this.gfx.fillStyle(color, 0.35);
    this.gfx.lineStyle(2, color, 0.95);
    const pts = [
      { x: a.x, y: a.y },
      { x: b.x, y: b.y },
      { x: b.x, y: b.y - height },
      { x: a.x, y: a.y - height },
    ];
    this.gfx.fillPoints(pts, true);
    this.gfx.strokePoints(pts, true);
  }

  preview(g) {
    this.clearGhosts();
    const t = this.tool;
    const OK = 0x7dff9a;
    const BAD = 0xff6b6b;
    const tx = Math.floor(g.x);
    const ty = Math.floor(g.y);
    if (this.drag) {
      if (this.drag.kind === 'floor') {
        const { start: a, end: b } = this.drag;
        let n = 0;
        for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++)
          for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++)
            if (tileInLot(this.lot, x, y)) {
              this.diamond(x, y, OK, 0.35);
              n++;
            }
        this.hint(`${n} baldosa(s) · ${fmt(n * FLOOR_PRICE)}`);
      } else {
        const keys = edgesAlongLine(this.drag.start.x, this.drag.start.y, this.drag.end.x, this.drag.end.y);
        let n = 0;
        for (const k of keys) {
          const [o, rest] = k.split(':');
          const [x, y] = rest.split(',').map(Number);
          const ok = edgeInLot(this.lot, o, x, y);
          if (ok && !this.prop.walls[k]) n++;
          this.edgeGhost(o, x, y, ok ? OK : BAD, this.drag.kind === 'fence' ? 13 : 40);
        }
        this.hint(`${n} tramo(s) · ${fmt(n * WALL_PRICE[this.drag.kind])}`);
      }
      return;
    }
    switch (t.type) {
      case 'wall':
      case 'fence': {
        const s = gridToScreen(Math.round(g.x), Math.round(g.y));
        this.gfx.fillStyle(OK, 0.9).fillCircle(s.x, s.y, 3);
        break;
      }
      case 'door':
      case 'window':
      case 'paint': {
        const e = this.pickEdge(g);
        const ok = edgeInLot(this.lot, e.o, e.x, e.y) && (t.type !== 'paint' || !!this.prop.walls[edgeKey(e.o, e.x, e.y)]);
        this.edgeGhost(e.o, e.x, e.y, ok ? (t.type === 'paint' ? Phaser.Display.Color.HexStringToColor(t.color).color : OK) : BAD);
        break;
      }
      case 'floor':
        if (tileInLot(this.lot, tx, ty)) this.diamond(tx, ty, OK, 0.35);
        break;
      case 'furniture':
      case 'held': {
        const item = FURNITURE_BY_ID[t.id];
        const why = checkFurniture(this.lot, this.prop, item, tx, ty, t.rot, (x, y) => this.scene.map.isBlocked(x, y) && !this.ownBlocked(x, y));
        const { key, meta } = this.props.furnitureTexture({ t: t.id, r: t.rot, c: t.color || item.colors?.[0] });
        const s = gridToScreen(tx, ty);
        const img = this.scene.add.image(s.x, s.y, key).setOrigin(meta.ox / meta.w, meta.oy / meta.h).setDepth(2e6 - 20).setAlpha(0.75).setTint(why ? BAD : 0xd8ffd8);
        this.ghosts.push(img);
        const { w, d } = footprint(item, t.rot);
        for (let j = ty; j < ty + d; j++) for (let i = tx; i < tx + w; i++) this.diamond(i, j, why ? BAD : OK, 0.25);
        this.hint(why ? why : `${item.name} · ${t.type === 'held' ? 'mover gratis' : fmt(item.price)} · R para girar`);
        break;
      }
      case 'prefab': {
        const pf = PREFABS.find((x) => x.id === t.id);
        const ok = this.lot.w >= pf.minW && this.lot.d >= pf.minD;
        for (let j = this.lot.y; j < this.lot.y + this.lot.d; j++) for (let i = this.lot.x; i < this.lot.x + this.lot.w; i++) this.diamond(i, j, ok ? OK : BAD, 0.12);
        break;
      }
      case 'move':
      case 'delete': {
        const o = this.objectAt(tx, ty);
        if (o) {
          const { w, d } = footprint(FURNITURE_BY_ID[o.t], o.r || 0);
          for (let j = o.y; j < o.y + d; j++) for (let i = o.x; i < o.x + w; i++) this.diamond(i, j, t.type === 'delete' ? BAD : 0xffd27a, 0.35);
          this.hint(`${FURNITURE_BY_ID[o.t].name}${t.type === 'delete' ? ` · recuperas ${fmt(FURNITURE_BY_ID[o.t].price * SELL_REFUND)}` : ' · clic para levantarlo'}`);
        } else if (t.type === 'delete') {
          const e = this.pickEdge(g);
          if (e.dist < 0.22 && this.prop.walls[edgeKey(e.o, e.x, e.y)]) this.edgeGhost(e.o, e.x, e.y, BAD);
          else if (this.prop.floors[`${tx},${ty}`]) this.diamond(tx, ty, BAD, 0.35);
        }
        break;
      }
      default:
        break;
    }
  }

  drawGrid() {
    const g = this.grid;
    const L = this.lot;
    g.clear();
    g.lineStyle(1, 0xffffff, 0.16);
    for (let x = L.x; x <= L.x + L.w; x++) {
      const a = gridToScreen(x, L.y);
      const b = gridToScreen(x, L.y + L.d);
      g.lineBetween(a.x, a.y, b.x, b.y);
    }
    for (let y = L.y; y <= L.y + L.d; y++) {
      const a = gridToScreen(L.x, y);
      const b = gridToScreen(L.x + L.w, y);
      g.lineBetween(a.x, a.y, b.x, b.y);
    }
    g.lineStyle(2, 0xffd27a, 0.8);
    const c = [gridToScreen(L.x, L.y), gridToScreen(L.x + L.w, L.y), gridToScreen(L.x + L.w, L.y + L.d), gridToScreen(L.x, L.y + L.d)];
    g.strokePoints(c, true);
  }

  update(dt) {
    if (!this.active) return;
    // desplazar la cámara con WASD/flechas
    const cam = this.scene.camCtl;
    let vx = 0;
    let vy = 0;
    if (input.isDown('up')) vy -= 1;
    if (input.isDown('down')) vy += 1;
    if (input.isDown('left')) vx -= 1;
    if (input.isDown('right')) vx += 1;
    if (vx || vy) {
      const sp = (input.isDown('run') ? 900 : 480) / this.scene.cameras.main.zoom;
      cam.follow = false;
      cam.cx += vx * sp * dt;
      cam.cy += vy * sp * dt;
    }
  }

  // ───────── Interfaz ─────────

  thumb(key, make, size = 52) {
    let src = this.thumbs.get(key);
    if (!src) {
      src = make();
      this.thumbs.set(key, src);
    }
    const c = h('canvas', { width: size, height: size });
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const k = Math.min(size / src.width, size / src.height, 2);
    const w = src.width * k;
    const hh = src.height * k;
    ctx.drawImage(src, (size - w) / 2, (size - hh) / 2, w, hh);
    return c;
  }

  refreshMoney() {
    if (this.moneyEl) this.moneyEl.textContent = fmt(this.scene.money);
    if (this.valueEl) this.valueEl.textContent = `Valor construido: ${fmt(propertyValue(this.prop))}`;
  }

  hint(text) {
    if (this.hintEl) this.hintEl.textContent = text;
  }

  buildUI() {
    const lot = this.lot;
    this.moneyEl = h('span', { class: 'bt-money' });
    this.valueEl = h('span', { class: 'muted small' });
    const cutBtns = h('div', { class: 'seg' });
    for (const [mode, label] of [
      ['up', 'Altas'],
      ['cut', 'Recortadas'],
      ['down', 'Bajas'],
    ]) {
      const b = h('button', { class: 'seg-btn' + (mode === 'cut' ? ' active' : '') }, label);
      b.addEventListener('click', () => {
        this.props.setCutMode(mode);
        cutBtns.querySelectorAll('.seg-btn').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
      });
      cutBtns.append(b);
    }
    this.top = h(
      'div',
      { class: 'build-top panel compact' },
      h('div', { class: 'bt-title' }, icon('hammer', 18), h('div', {}, h('div', { class: 'p-name' }, `Terreno en ${lot.district}`), h('div', { class: 'muted small' }, `${lot.w}×${lot.d} baldosas · `, this.valueEl))),
      this.moneyEl,
      h('div', { class: 'bt-group' }, h('span', { class: 'muted small' }, 'Paredes'), cutBtns),
      h('button', { class: 'btn ghost', title: 'Girar mueble (R)', onclick: () => this.rotate(1) }, icon('rotate', 16), 'Girar'),
      h('button', { class: 'btn ghost', title: 'Deshacer (Ctrl+Z)', onclick: () => this.undo() }, icon('back', 16), 'Deshacer'),
      h('button', { class: 'btn ghost', title: 'Compartir la propiedad', onclick: () => openShare(this.scene, this.lotId) }, icon('user', 16), 'Compartir'),
      h('button', { class: 'btn primary', title: 'Salir (B o Esc)', onclick: () => this.exit() }, 'Listo')
    );
    this.tabs = h('div', { class: 'build-tabs' });
    for (const [id, label] of CATS) {
      const b = h('button', { class: 'tab' + (id === this.cat ? ' active' : '') }, label);
      b.addEventListener('click', () => {
        this.cat = id;
        this.tabs.querySelectorAll('.tab').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
        this.renderPanel();
      });
      this.tabs.append(b);
    }
    this.items = h('div', { class: 'build-items' });
    this.hintEl = h('div', { class: 'build-hint' }, '');
    this.panel = h('div', { class: 'build-panel panel' }, this.tabs, this.items, this.hintEl);
    uiRoot().append(this.top, this.panel);
    this.refreshMoney();
    this.renderPanel();
  }

  card(label, sub, thumb, active, onClick, extra) {
    const b = h('button', { class: 'build-item' + (active ? ' active' : '') }, thumb, h('span', { class: 'bi-name' }, label), sub ? h('span', { class: 'bi-price' }, sub) : null);
    b.addEventListener('click', onClick);
    return extra ? h('div', { class: 'bi-wrap' }, b, extra) : b;
  }

  swatches(colors, get, set) {
    const row = h('div', { class: 'swatches small' });
    for (const c of colors) {
      const s = h('button', { class: 'swatch' + (get() === c ? ' active' : ''), style: { background: c }, title: c });
      s.addEventListener('click', (e) => {
        e.stopPropagation();
        set(c);
        this.renderPanel();
      });
      row.append(s);
    }
    return row;
  }

  selectTool(tool, hint) {
    if (this.held) this.cancelHeld();
    this.tool = tool;
    this.renderPanel();
    this.hint(hint || '');
  }

  renderPanel() {
    const items = this.items;
    items.innerHTML = '';
    const t = this.tool;
    const add = (el) => items.append(el);
    switch (this.cat) {
      case 'casas':
        for (const pf of PREFABS) {
          const test = emptyProperty('x');
          const r = applyPrefab(pf, this.lot, test);
          add(
            this.card(pf.name, r.error ? `Necesita ${pf.minW}×${pf.minD}` : fmt(r.cost), h('div', { class: 'bi-icon' }, icon('door', 26)), t.type === 'prefab' && t.id === pf.id, () =>
              this.selectTool({ type: 'prefab', id: pf.id }, `${pf.desc} Haz clic en el terreno para construirla.`)
            )
          );
        }
        break;
      case 'paredes':
        add(
          this.card('Pared', `${fmt(WALL_PRICE.wall)} por tramo`, this.thumb('wall', () => renderEdge('wall', 'h', t.color || '#f3eee4', false).canvas), t.type === 'wall', () => this.selectTool({ type: 'wall', color: t.color || '#f3eee4' }, 'Arrastra entre dos puntos de la cuadrícula para levantar una pared.'), this.swatches(WALL_COLORS, () => (t.type === 'wall' ? t.color : null), (c) => (this.tool = { type: 'wall', color: c })))
        );
        add(this.card('Valla de jardín', `${fmt(WALL_PRICE.fence)} por tramo`, this.thumb('fence', () => renderEdge('fence', 'h', null, false).canvas), t.type === 'fence', () => this.selectTool({ type: 'fence' }, 'Arrastra para colocar una valla.')));
        break;
      case 'aberturas':
        add(this.card('Puerta', fmt(WALL_PRICE.door), this.thumb('door', () => renderEdge('door', 'h', '#f3eee4', false).canvas), t.type === 'door', () => this.selectTool({ type: 'door' }, 'Haz clic sobre un borde para poner una puerta (se puede atravesar).')));
        add(this.card('Ventana', fmt(WALL_PRICE.window), this.thumb('window', () => renderEdge('window', 'h', '#f3eee4', false).canvas), t.type === 'window', () => this.selectTool({ type: 'window' }, 'Haz clic sobre un borde para poner una ventana.')));
        break;
      case 'suelos':
        for (const f of FLOOR_TYPES) add(this.card(f.name, `${fmt(FLOOR_PRICE)}/baldosa`, this.thumb('floor:' + f.id, () => floorTile(f.id)), t.type === 'floor' && t.floor === f.id, () => this.selectTool({ type: 'floor', floor: f.id }, 'Arrastra para cubrir un rectángulo de baldosas.')));
        break;
      case 'pintura':
        for (const c of WALL_COLORS) add(this.card('Pintura', fmt(PAINT_PRICE), h('div', { class: 'bi-paint', style: { background: c } }), t.type === 'paint' && t.color === c, () => this.selectTool({ type: 'paint', color: c }, 'Haz clic sobre una pared para pintarla.')));
        break;
      case 'herramientas':
        add(this.card('Mover', 'Gratis', h('div', { class: 'bi-icon' }, icon('rotate', 26)), t.type === 'move' || t.type === 'held', () => this.selectTool({ type: 'move' }, 'Haz clic en un mueble para levantarlo; R lo gira; clic para soltarlo.')));
        add(this.card('Eliminar', `Recuperas el ${Math.round(SELL_REFUND * 100)} %`, h('div', { class: 'bi-icon danger' }, icon('trash', 26)), t.type === 'delete', () => this.selectTool({ type: 'delete' }, 'Haz clic en un mueble, pared o suelo para quitarlo (también con Supr).')));
        break;
      default:
        for (const f of FURNITURE.filter((x) => x.cat === this.cat)) {
          const color = t.type === 'furniture' && t.id === f.id ? t.color : f.colors?.[0];
          add(
            this.card(
              f.name,
              fmt(f.price),
              this.thumb(`fur:${f.id}:${color || ''}`, () => renderFurniture(f.id, 0, color).canvas),
              t.type === 'furniture' && t.id === f.id,
              () => this.selectTool({ type: 'furniture', id: f.id, rot: t.rot || 0, color: f.colors?.[0] || null }, `${f.name}: clic para colocar · R para girar.`),
              f.colors && t.type === 'furniture' && t.id === f.id ? this.swatches(f.colors, () => this.tool.color, (c) => (this.tool = { ...this.tool, color: c })) : null
            )
          );
        }
    }
    if (!this.hintEl.textContent) this.hint('Arrastra con el botón derecho para mover la cámara · WASD desplaza · rueda para zoom');
  }
}

const DEPTH_GRID = -8.8e5;
