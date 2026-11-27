import Phaser from 'phaser';
import { lowMemory } from '../systems/Touch.js';
import { GROUND, CURB, SECTOR_SIZE, HALF_W, HALF_H, gridToScreen, hash2, valueNoise } from '@vida/shared';
import { groundTile, waterEdge } from '../art/groundArt.js';
import { buildingHeight } from '../art/buildingArt.js';
import { artService } from '../art/ArtService.js';
import { settings } from '../systems/Settings.js';

export const DEPTH = {
  GROUND: -1e6,
  SHADOW: -9e5,
  GROUND_FX: -8.5e5,
  CHAR_SHADOW: -8e5,
  MARKER: -7.9e5,
};

const PARKED_MODELS = ['sedan', 'hatch', 'suv', 'sedan', 'van'];
const TREE_HEIGHT = { oak: 66, round: 68, pine: 95, birch: 82, bush: 16 };
const TREE_RADIUS = { oak: 22, round: 20, pine: 17, birch: 13, bush: 13 };
const PROP_HEIGHT = { lamp: 86, traffic_light: 70, bench: 20, bin: 20, hydrant: 16, mailbox: 26, hedge: 22, fountain: 40, umbrella_table: 52, slide: 34, swings: 44, hoop: 80, goal: 30, picnic: 16, kiosk: 62, busstop: 60, vending: 46, bike_rack: 12, planter: 18, statue: 62, stall: 43, sale_sign: 40 };

/** Clave de textura para un objeto del mapa. */
export function artFor(obj) {
  if (obj.cat === 'building') return { key: `bld:${obj.id}`, kind: 'building', args: { obj, overrideKey: `building:${obj.type}` } };
  if (obj.cat === 'tree') {
    const q = Math.round((obj.scale || 1) * 10) / 10;
    const seed = (obj.x * 31 + obj.y) % 3;
    return { key: `tree:${obj.type}:${q}:${seed}`, kind: 'tree', args: { type: obj.type, scale: q, seed, overrideKey: `tree:${obj.type}` } };
  }
  if (obj.type === 'parked_car') {
    const model = PARKED_MODELS[obj.id % PARKED_MODELS.length];
    const color = lowMemory() ? (obj.color || 0) % 4 : obj.color || 0;
    return { key: `veh:${model}:${color}`, kind: 'vehicle', args: { model, color, overrideKey: `vehicle:${model}` }, frame: obj.rot === 3 ? 6 : obj.rot === 1 ? 2 : obj.rot === 2 ? 4 : 0 };
  }
  const key = `prop:${obj.type}:${obj.rot || 0}:${obj.w || 1}x${obj.d || 1}:${obj.color || 0}`;
  return { key, kind: 'prop', args: { obj: { type: obj.type, rot: obj.rot || 0, w: obj.w || 1, d: obj.d || 1, color: obj.color || 0, x: 0, y: 0 }, overrideKey: `prop:${obj.type}` } };
}

function convexHull(points) {
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

/** Desplazamiento en pantalla de la sombra por unidad de altura (luz solar fija). */
const SH_DX = 0.999;
const SH_DY = -0.1205;

export class WorldRenderer {
  constructor(scene, map) {
    this.scene = scene;
    this.map = map;
    this.sectorsX = Math.ceil(map.size / SECTOR_SIZE);
    this.sectors = new Map(); // key → {ground, shadow, objects:Set}
    this.objSprites = new Map(); // obj.id → {sprite, glow, lights, refs}
    this.objSectors = []; // obj.id → [sectorKeys]
    this.sectorObjs = new Map(); // sectorKey → [obj ids]
    this.tint = 0xffffff;
    this.glow = 0;
    this.shadowAlpha = 0.3;
    this.large = map.objects.filter((o) => o.cat === 'building' || (o.w || 1) * (o.d || 1) > 1);
    this.activeLarge = new Set();
    this.tintables = new Set();
    this.lastSectorCheck = 0;
    this.createFxTextures();
    this.indexObjects();
  }

  // ───────────── Preparación del arte ─────────────

  /** Lista de trabajos de arte necesarios (únicos). */
  artJobs() {
    const jobs = new Map();
    for (const obj of this.map.objects) {
      const a = artFor(obj);
      if (!jobs.has(a.key)) jobs.set(a.key, a);
    }
    return [...jobs.values()];
  }

  createFxTextures() {
    const tm = this.scene.textures;
    const radial = (key, w, h, stops) => {
      if (tm.exists(key)) return;
      const c = tm.createCanvas(key, w, h);
      const ctx = c.getContext();
      ctx.save();
      ctx.scale(1, h / w);
      const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      for (const [o, col] of stops) g.addColorStop(o, col);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, w);
      ctx.restore();
      c.refresh();
    };
    radial('fx:pool', 192, 96, [
      [0, 'rgba(255,214,150,0.55)'],
      [0.45, 'rgba(255,190,120,0.22)'],
      [1, 'rgba(255,170,100,0)'],
    ]);
    radial('fx:halo', 48, 48, [
      [0, 'rgba(255,240,200,0.9)'],
      [0.3, 'rgba(255,210,150,0.35)'],
      [1, 'rgba(255,190,120,0)'],
    ]);
    radial('fx:charshadow', 32, 16, [
      [0, 'rgba(20,18,40,0.55)'],
      [0.7, 'rgba(20,18,40,0.35)'],
      [1, 'rgba(20,18,40,0)'],
    ]);
    radial('fx:headlight', 96, 48, [
      [0, 'rgba(255,245,210,0.45)'],
      [1, 'rgba(255,240,200,0)'],
    ]);
  }

  indexObjects() {
    const n = this.sectorsX;
    for (const obj of this.map.objects) {
      const keys = new Set();
      // El sprite se extiende hacia arriba en pantalla: asociarlo a los sectores de su huella
      for (let j = obj.y; j < obj.y + obj.d; j += 1)
        for (let i = obj.x; i < obj.x + obj.w; i += 1) {
          const sx = Math.max(0, Math.min(n - 1, Math.floor(i / SECTOR_SIZE)));
          const sy = Math.max(0, Math.min(n - 1, Math.floor(j / SECTOR_SIZE)));
          keys.add(sx + ',' + sy);
        }
      this.objSectors[obj.id] = [...keys];
      for (const k of keys) {
        if (!this.sectorObjs.has(k)) this.sectorObjs.set(k, []);
        this.sectorObjs.get(k).push(obj.id);
      }
    }
  }

  // ───────────── Sectores ─────────────

  sectorScreenRect(sx, sy) {
    const x0 = sx * SECTOR_SIZE;
    const y0 = sy * SECTOR_SIZE;
    return { left: (x0 - y0 - SECTOR_SIZE) * HALF_W, top: (x0 + y0) * HALF_H, width: SECTOR_SIZE * 2 * HALF_W, height: SECTOR_SIZE * 2 * HALF_H };
  }

  update(time, force = false) {
    if (!force && time - this.lastSectorCheck < 200) return;
    this.lastSectorCheck = time;
    const cam = this.scene.cameras.main;
    const v = cam.worldView;
    // en modo ligero se cargan menos sectores alrededor de la cámara
    const light = lowMemory();
    const marginX = light ? 300 : 520;
    const marginTop = light ? 440 : 620; // edificios altos sobresalen hacia arriba
    const marginBottom = light ? 120 : 200;
    const want = new Set();
    for (let sy = -1; sy <= this.sectorsX; sy++)
      for (let sx = -1; sx <= this.sectorsX; sx++) {
        const r = this.sectorScreenRect(sx, sy);
        if (r.left + r.width < v.x - marginX || r.left > v.right + marginX) continue;
        if (r.top + r.height < v.y - marginBottom || r.top > v.bottom + marginTop) continue;
        want.add(sx + ',' + sy);
      }
    for (const k of want) if (!this.sectors.has(k)) this.loadSector(k);
    for (const k of [...this.sectors.keys()]) if (!want.has(k)) this.unloadSector(k);
    // modo ligero: cada 20 s, liberar edificios generados que no están en uso
    if (light && time - (this.lastSweep || 0) > 20000) {
      this.lastSweep = time;
      this.sweepBuildings();
    }
  }

  /** Libera las texturas de edificios que no tiene cargados este mapa (se regeneran al acercarse). */
  sweepBuildings() {
    const used = new Set();
    for (const e of this.objSprites.values()) if (e.obj?.cat === 'building') used.add(artFor(e.obj).key);
    for (const key of [...artService.registry.keys()]) if (key.startsWith('bld:') && !used.has(key)) artService.release(key);
  }

  loadSector(key) {
    const [sx, sy] = key.split(',').map(Number);
    const r = this.sectorScreenRect(sx, sy);
    const groundKey = 'ground:' + key;
    const shadowKey = 'shadow:' + key;
    const tm = this.scene.textures;
    if (!tm.exists(groundKey)) tm.addCanvas(groundKey, this.drawGroundChunk(sx, sy, r));
    if (!tm.exists(shadowKey)) tm.addCanvas(shadowKey, this.drawShadowChunk(sx, sy, r));
    const ground = this.scene.add.image(r.left, r.top, groundKey).setOrigin(0, 0).setDepth(DEPTH.GROUND).setTint(this.tint);
    const shadow = this.scene.add.image(r.left, r.top, shadowKey).setOrigin(0, 0).setDepth(DEPTH.SHADOW).setAlpha(settings.get('shadows') ? this.shadowAlpha : 0);
    if (lowMemory()) shadow.setScale(2); // sombras a media resolución (son difusas)
    const sector = { ground, shadow, groundKey, shadowKey, pools: [] };
    this.sectors.set(key, sector);
    this.tintables.add(ground);
    for (const id of this.sectorObjs.get(key) || []) this.retainObject(id);
  }

  unloadSector(key) {
    const s = this.sectors.get(key);
    if (!s) return;
    this.tintables.delete(s.ground);
    s.ground.destroy();
    s.shadow.destroy();
    // Liberar memoria de texturas de suelo lejanas
    this.scene.textures.remove(s.groundKey);
    this.scene.textures.remove(s.shadowKey);
    this.sectors.delete(key);
    for (const id of this.sectorObjs.get(key) || []) this.releaseObject(id);
  }

  drawGroundChunk(sx, sy, r) {
    const canvas = document.createElement('canvas');
    canvas.width = r.width;
    canvas.height = r.height;
    const ctx = canvas.getContext('2d');
    const m = this.map;
    const x0 = sx * SECTOR_SIZE;
    const y0 = sy * SECTOR_SIZE;
    // Orden de dibujo: de atrás hacia delante para solapamientos limpios
    for (let s = 0; s < SECTOR_SIZE * 2 - 1; s++) {
      for (let i = 0; i < SECTOR_SIZE; i++) {
        const j = s - i;
        if (j < 0 || j >= SECTOR_SIZE) continue;
        const tx = x0 + i;
        const ty = y0 + j;
        let type = GROUND.GRASS;
        let variant = Math.floor(hash2(tx, ty, 3) * 6);
        if (m.inBounds(tx, ty)) {
          type = m.ground[m.idx(tx, ty)];
          variant = m.variant[m.idx(tx, ty)];
        }
        const px = (tx - ty) * HALF_W - HALF_W - r.left;
        const py = (tx + ty) * HALF_H - r.top;
        ctx.drawImage(groundTile(type, variant), px, py);
        if (type === GROUND.WATER) {
          let mask = 0;
          if (m.getGround(tx - 1, ty) !== GROUND.WATER) mask |= CURB.NX;
          if (m.getGround(tx + 1, ty) !== GROUND.WATER) mask |= CURB.PX;
          if (m.getGround(tx, ty - 1) !== GROUND.WATER) mask |= CURB.NY;
          if (m.getGround(tx, ty + 1) !== GROUND.WATER) mask |= CURB.PY;
          if (mask) ctx.drawImage(waterEdge(mask), px, py);
        }
        if (type === GROUND.GRASS || type === GROUND.FIELD) {
          // variación de color a gran escala para romper la repetición
          const n = valueNoise(tx / 7, ty / 7, 17) - 0.5;
          ctx.fillStyle = n > 0 ? `rgba(255,240,170,${n * 0.18})` : `rgba(20,50,30,${-n * 0.22})`;
          ctx.beginPath();
          ctx.moveTo(px + 32, py);
          ctx.lineTo(px + 64, py + 16);
          ctx.lineTo(px + 32, py + 32);
          ctx.lineTo(px, py + 16);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    return canvas;
  }

  /** Dibuja las sombras proyectadas de todos los objetos cercanos sobre el sector. */
  drawShadowChunk(sx, sy, r) {
    const canvas = document.createElement('canvas');
    const k = lowMemory() ? 0.5 : 1;
    canvas.width = Math.ceil(r.width * k);
    canvas.height = Math.ceil(r.height * k);
    const ctx = canvas.getContext('2d');
    ctx.scale(k, k);
    ctx.fillStyle = 'rgb(24,26,58)';
    ctx.strokeStyle = 'rgb(24,26,58)';
    const x0 = sx * SECTOR_SIZE;
    const y0 = sy * SECTOR_SIZE;
    const S = (gx, gy) => [(gx - gy) * HALF_W - r.left, (gx + gy) * HALF_H - r.top];
    for (const obj of this.map.objects) {
      if (obj.removed || obj.type === 'sale_sign') continue;
      // Las sombras van hacia la derecha/arriba: incluir objetos con margen amplio
      if (obj.x + obj.w < x0 - 2 || obj.y > y0 + SECTOR_SIZE + 14 || obj.x > x0 + SECTOR_SIZE + 2 || obj.y + obj.d < y0 - 2) continue;
      const h = this.objectHeight(obj);
      if (obj.cat === 'tree') {
        const cx = obj.x + 0.5;
        const cy = obj.y + 0.5;
        const [px, py] = S(cx, cy);
        const s = obj.scale || 1;
        const rad = TREE_RADIUS[obj.type] * s * 1.25;
        const ch = h * 0.72;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + ch * 0.6 * SH_DX, py + ch * 0.6 * SH_DY);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(px + ch * SH_DX, py + ch * SH_DY, rad * 1.2, rad * 0.62, 0, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      const inset = obj.cat === 'building' ? 0 : obj.type === 'hedge' ? 0.06 : obj.type === 'parked_car' ? 0.12 : 0.3;
      if (obj.type === 'lamp' || obj.type === 'traffic_light' || obj.type === 'hoop') {
        const [px, py] = S(obj.x + 0.5, obj.y + 0.5);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + h * SH_DX, py + h * SH_DY);
        ctx.stroke();
        continue;
      }
      const a = obj.x + inset;
      const b = obj.y + inset;
      const c = obj.x + obj.w - inset;
      const d = obj.y + obj.d - inset;
      const base = [S(a, b), S(c, b), S(c, d), S(a, d)];
      const top = base.map(([x, y]) => [x + h * SH_DX, y + h * SH_DY]);
      const hull = convexHull(base.concat(top));
      ctx.beginPath();
      hull.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fill();
    }
    return canvas;
  }

  objectHeight(obj) {
    if (obj.cat === 'building') return buildingHeight(obj) * 0.92;
    if (obj.cat === 'tree') return TREE_HEIGHT[obj.type] * (obj.scale || 1);
    if (obj.type === 'parked_car') return 30;
    return PROP_HEIGHT[obj.type] ?? 20;
  }

  // ───────────── Objetos ─────────────

  /** Quita un objeto del mapa (p. ej. el cartel de «Se vende» al comprar el terreno). */
  removeObject(id) {
    const obj = this.map.objects[id];
    if (obj) obj.removed = true;
    const e = this.objSprites.get(id);
    if (e) {
      e.refs = 1;
      this.releaseObject(id);
    }
  }

  retainObject(id) {
    if (this.map.objects[id]?.removed) return;
    let e = this.objSprites.get(id);
    if (e) {
      e.refs++;
      return;
    }
    const obj = this.map.objects[id];
    const art = artFor(obj);
    const entry = artService.get(art.key);
    e = { refs: 1, sprite: null, glow: null, lights: [], obj };
    this.objSprites.set(id, e);
    if (!entry) {
      // Generar bajo demanda si aún no existe (p. ej. tras liberar memoria)
      artService.ensure(art.key, art.kind, art.args).then(() => {
        const cur = this.objSprites.get(id);
        if (cur === e && !e.sprite) this.createObjectSprites(e, obj, art);
      });
      return;
    }
    this.createObjectSprites(e, obj, art);
  }

  createObjectSprites(e, obj, art) {
    const entry = artService.get(art.key);
    if (!entry) return;
    const meta = entry.meta;
    const scene = this.scene;
    let pos;
    let sprite;
    if (art.kind === 'vehicle') {
      pos = gridToScreen(obj.x + obj.w / 2, obj.y + obj.d / 2);
      sprite = scene.add.image(pos.x, pos.y, art.key, art.frame).setOrigin(meta.originX / meta.frameW, meta.originY / meta.frameH);
    } else {
      pos = gridToScreen(obj.x, obj.y);
      sprite = scene.add.image(pos.x, pos.y, art.key).setOrigin(meta.originX / meta.width, meta.originY / meta.height);
    }
    const large = obj.cat === 'building' || obj.w * obj.d > 1;
    let depth = large ? (obj.x + obj.w + obj.y + obj.d) * HALF_H - 1 : (obj.x + obj.y + 1) * HALF_H;
    if (!large) depth = this.depthAgainstLarge(obj.x + 0.5, obj.y + 0.5, depth, sprite.getBounds(), this.large, true);
    sprite.setDepth(depth).setTint(this.tint);
    e.sprite = sprite;
    e.large = large;
    e.depth = depth;
    e.bounds = sprite.getBounds();
    this.tintables.add(sprite);
    if (entry.hasGlow) {
      const gk = art.key + '#glow';
      e.glow = (art.kind === 'vehicle' ? scene.add.image(pos.x, pos.y, gk, art.frame) : scene.add.image(pos.x, pos.y, gk))
        .setOrigin(sprite.originX, sprite.originY)
        .setDepth(depth + 0.002)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(this.glow);
      // las luces de los coches aparcados no deben encenderse
      if (obj.type === 'parked_car') {
        e.glow.destroy();
        e.glow = null;
      }
    }
    if (meta.light) {
      const [lx, ly, lz] = meta.light;
      const gx = pos.x + (lx - ly);
      const gy = pos.y + (lx + ly) / 2;
      const pool = scene.add.image(gx, gy, 'fx:pool').setDepth(DEPTH.GROUND_FX).setBlendMode(Phaser.BlendModes.ADD).setAlpha(this.glow).setScale(obj.type === 'lamp' ? 1.15 : 0.6);
      const halo = scene.add.image(gx, gy - lz, 'fx:halo').setDepth(depth + 0.003).setBlendMode(Phaser.BlendModes.ADD).setAlpha(this.glow);
      e.lights.push(pool, halo);
    }
    if (large) this.activeLarge.add(e);
  }

  releaseObject(id) {
    const e = this.objSprites.get(id);
    if (!e) return;
    e.refs--;
    if (e.refs > 0) return;
    if (e.sprite) {
      this.tintables.delete(e.sprite);
      e.sprite.destroy();
    }
    e.glow?.destroy();
    for (const l of e.lights) l.destroy();
    this.activeLarge.delete(e);
    this.objSprites.delete(id);
    // modo ligero: liberar la textura de un edificio que lleva un rato fuera de la vista
    if (lowMemory() && e.obj?.cat === 'building') {
      const key = artFor(e.obj).key;
      setTimeout(() => {
        if (this.destroyed) return;
        for (const other of this.objSprites.values()) if (other.obj?.cat === 'building' && artFor(other.obj).key === key) return;
        artService.release(key);
      }, 15000);
    }
  }

  /**
   * Ajusta la profundidad de un elemento en (gx,gy) respecto a objetos grandes
   * (edificios) con los que se solapa en pantalla: si está delante de su huella,
   * se dibuja por encima aunque su "y" de pantalla sea menor.
   */
  depthAgainstLarge(gx, gy, base, bounds, list, isStatic = false) {
    let depth = base;
    for (const item of list) {
      const o = isStatic ? item : item.obj;
      const b = isStatic ? null : item.bounds;
      if (b && bounds && (b.right < bounds.left || b.left > bounds.right || b.bottom < bounds.top || b.top > bounds.bottom)) continue;
      if (isStatic && (Math.abs(gx - (o.x + o.w / 2)) > o.w / 2 + 6 || Math.abs(gy - (o.y + o.d / 2)) > o.d / 2 + 6)) continue;
      const odepth = (o.x + o.w + o.y + o.d) * HALF_H - 1;
      const inFront = gx >= o.x + o.w || gy >= o.y + o.d;
      if (inFront && depth <= odepth) depth = odepth + 1 + base * 0.001;
    }
    return depth;
  }

  /** Profundidad dinámica para personajes y vehículos. */
  dynamicDepth(gx, gy, bounds) {
    const base = (gx + gy) * HALF_H;
    return this.depthAgainstLarge(gx, gy, base, bounds, this.activeLarge, false);
  }

  /** Transparenta edificios y árboles que tapan al jugador. */
  updateOcclusion(px, py, sx, sy, dt) {
    const k = Math.min(1, dt * 8);
    for (const e of this.objSprites.values()) {
      if (!e.sprite) continue;
      const o = e.obj;
      if (o.cat !== 'building' && o.cat !== 'tree' && o.type !== 'busstop' && o.type !== 'kiosk') {
        continue;
      }
      const b = e.bounds;
      let target = 1;
      const behind = !(px >= o.x + o.w || py >= o.y + o.d);
      const near = px > o.x - 6 && py > o.y - 6;
      if (behind && near && sx > b.left + 4 && sx < b.right - 4 && sy - 20 > b.top && sy - 30 < b.bottom) {
        // sólo si el jugador queda realmente detrás (su pie por encima del borde frontal)
        const frontY = (o.x + o.w + o.y + o.d) * HALF_H;
        if (sy < frontY) target = o.cat === 'tree' ? 0.45 : 0.32;
      }
      const a = e.sprite.alpha + (target - e.sprite.alpha) * k;
      e.sprite.setAlpha(a);
      if (e.glow) e.glow.setAlpha(this.glow * a);
    }
  }

  // ───────────── Iluminación ─────────────

  setLighting(tintInt, glow, shadowAlpha) {
    const changed = tintInt !== this.tint;
    this.tint = tintInt;
    this.glow = glow;
    this.shadowAlpha = shadowAlpha;
    if (changed) for (const s of this.tintables) s.setTint(tintInt);
    const shadowsOn = settings.get('shadows');
    for (const sec of this.sectors.values()) sec.shadow.setAlpha(shadowsOn ? shadowAlpha : 0);
    for (const e of this.objSprites.values()) {
      if (e.glow) e.glow.setAlpha(glow * (e.sprite?.alpha ?? 1));
      for (const l of e.lights) l.setAlpha(glow);
    }
  }

  registerTintable(obj) {
    this.tintables.add(obj);
    obj.setTint(this.tint);
  }

  unregisterTintable(obj) {
    this.tintables.delete(obj);
  }

  destroy() {
    this.destroyed = true;
    for (const k of [...this.sectors.keys()]) this.unloadSector(k);
  }
}
