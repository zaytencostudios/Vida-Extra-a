import Phaser from 'phaser';
import { CityMap, buildInterior, reachableTiles, FURNITURE_BY_ID, footprint, gridToScreen, screenToGrid, HALF_H, dirFromVector, Random, PathFinder, smoothPath, JOBS, ACTIVITIES, jobTitle, hasExam } from '@vida/shared';
import { Properties } from '../world/Properties.js';
import { Player } from '../entities/Player.js';
import { Character } from '../entities/Character.js';
import { CameraController } from '../systems/CameraController.js';
import { openPhone } from '../ui/PhoneUI.js';
import { openExam } from '../ui/CareerUI.js';
import { toast } from '../ui/Toast.js';
import { lowMemory } from '../systems/Touch.js';

const OFFSET = 4; // margen alrededor de la sala dentro del mini-mapa
const FOOD = new Set(['cafe', 'restaurant', 'bakery', 'market', 'mall']);
const SEATS = new Set(['chair', 'sofa', 'armchair', 'cinema_seat', 'garden_bench']);

/** «Mundo» mínimo para que funcionen Properties, Player y Character dentro de un edificio. */
class InteriorWorld {
  constructor(map) {
    this.map = map;
    this.tint = 0xffffff;
    this.glow = 0.55;
    this.tintables = new Set();
    this.benches = [];
    this.occupiedBy = new Map();
  }

  registerTintable(o) {
    this.tintables.add(o);
    o.setTint(this.tint);
  }

  unregisterTintable(o) {
    this.tintables.delete(o);
  }

  dynamicDepth(gx, gy) {
    return (gx + gy) * HALF_H;
  }

  benchOccupied = (b, who) => {
    const c = this.occupiedBy.get(b);
    return !!c && c !== who && c.seated === b;
  };

  removeObject() {}
}

/**
 * Interior de un edificio de la ciudad (se abre encima de WorldScene, que
 * sigue llevando el reloj, las necesidades, la economía y el multijugador).
 */
export class InteriorScene extends Phaser.Scene {
  constructor() {
    super('interior');
  }

  init(data) {
    this.building = data.building;
    this.ws = data.world;
    /** true si el jugador está preso (cárcel): la salida está cerrada */
    this.jailed = !!data.jailed;
  }

  create() {
    const b = this.building;
    const ws = this.ws;
    const info = (this.info = buildInterior(b.type, OFFSET, OFFSET));
    const size = Math.max(info.w, info.d) + OFFSET * 2 + 2;
    const map = (this.map = new CityMap(size, 1));
    const inRoom = (x, y) => x >= info.ox && y >= info.oy && x < info.ox + info.w && y < info.oy + info.d;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) map.blocked[map.idx(x, y)] = inRoom(x, y) || (x === info.doorX && y === info.exitY && !this.jailed) ? 0 : 1;
    map.lots = [{ id: 'in', x: info.ox, y: info.oy, w: info.w, d: info.d, district: b.name, price: 0 }];
    for (let y = info.oy; y < info.oy + info.d; y++) for (let x = info.ox; x < info.ox + info.w; x++) map.lotIndex[map.idx(x, y)] = 1;
    this.world = new InteriorWorld(map);
    this.cameras.main.setBackgroundColor('#0b0e1a');

    this.props = new Properties(this, this.world, map, { in: info.prop });
    this.props.setActiveLot('in'); // paredes delanteras recortadas para ver dentro
    this.world.benches = this.props.seats();

    // jugador (copia del de la calle)
    const p = ws.player;
    const start = this.jailed && info.cell ? info.cell : info.spawn;
    this.player = new Player(this, this.world, p.sheetKey, start.x + 0.5, start.y + 0.5, p.appearance, null);
    this.player.wallHit = this.props.hitsWalls;
    this.player.pathfinder.edgeFn = this.props.edgeBlocked;
    this.player.pathfinder.refreshCosts();
    this.player.face(dirFromVector(-1, -1));
    this.player.speed = p.speed;
    this.player.runSpeed = p.runSpeed;

    // personal y clientes
    const keys = ws.registry.get('npcKeys');
    const rng = new Random((b.id || 1) * 97 + (ws.clock?.day || 1));
    // en la cárcel y la comisaría, el personal lleva uniforme de policía
    const staffKeys = b.type === 'jail' || b.type === 'police' ? ws.registry.get('policeKeys') : keys;
    this.staff = info.staff.map((st, i) => {
      const c = new Character(this, this.world, staffKeys[(b.id * 7 + i * 13) % staffKeys.length], st.x + 0.5, st.y + 0.5, 2);
      const svc = info.service;
      c.face(st.main && svc ? dirFromVector(svc.x - st.x, svc.y - st.y) : dirFromVector(1, 1));
      c.play('idle', true);
      c.sync();
      return c;
    });
    this.pf = new PathFinder(size, size, (x, y) => (map.isBlocked(x, y) ? Infinity : 1), this.props.edgeBlocked);
    const free = [...reachableTiles(info)].map((k) => k.split(',').map(Number)).filter(([x, y]) => !(x === info.spawn.x && y >= info.spawn.y - 1));
    this.freeTiles = free;
    const n = info.inmates.length ? info.inmates.length : Math.min(free.length >> 2, lowMemory() ? 3 : 5, rng.int(2, 5));
    const prisonerKeys = ws.registry.get('prisonerKeys') || keys;
    this.customers = [];
    for (let i = 0; i < n; i++) {
      // presos con uniforme naranja en la cárcel; clientes en los demás edificios
      const [x, y] = info.inmates[i] ? [info.inmates[i].x, info.inmates[i].y] : rng.pick(free);
      const key = info.inmates.length ? prisonerKeys[i % prisonerKeys.length] : keys[(b.id * 3 + i * 29 + 5) % keys.length];
      const c = new Character(this, this.world, key, x + 0.5, y + 0.5, rng.int(0, 7));
      c.inmate = info.inmates.length > 0;
      c.speed = 1.2 + rng.float(0, 0.4);
      c.ai = { timer: rng.float(0, 4) };
      // en restaurantes y cafeterías algunos clientes están sentados
      if (FOOD.has(b.type) || b.type === 'cinema') {
        const seat = this.world.benches.find((s) => !this.world.occupiedBy.has(s));
        if (seat && rng.chance(0.7)) {
          c.sitOn(seat);
          this.world.occupiedBy.set(seat, c);
          c.ai.timer = rng.float(20, 60);
        }
      }
      c.sync();
      this.customers.push(c);
    }

    // cámara limitada a la sala
    this.camCtl = new CameraController(this);
    const corners = [
      [info.ox, info.oy],
      [info.ox + info.w, info.oy],
      [info.ox, info.oy + info.d],
      [info.ox + info.w, info.oy + info.d],
    ].map(([x, y]) => gridToScreen(x, y));
    this.camCtl.bounds = { minX: Math.min(...corners.map((c) => c.x)) + 40, maxX: Math.max(...corners.map((c) => c.x)) - 40, minY: Math.min(...corners.map((c) => c.y)) + 20, maxY: Math.max(...corners.map((c) => c.y)) };
    this.camCtl.setTarget(this.player);

    // tocar o hacer clic para caminar
    const tap = (ptr) => {
      if ((ws.isBusy() && !ws.careers.jailed) || ws.choices?.isOpen || ws.dialog?.isOpen || ws.paused) return;
      const g = screenToGrid(ptr.worldX, ptr.worldY);
      this.player.goTo(g.x, g.y);
    };
    this.input.on('pointerdown', (ptr) => !ptr.wasTouch && ptr.leftButtonDown() && tap(ptr));
    this.input.on('pointerup', (ptr) => ptr.wasTouch && !this.camCtl.wasGesture() && tap(ptr));

    this.title = this.add.text(0, 0, this.jailed ? `${b.name} · preso` : b.name, { fontFamily: 'Pixelify Sans, sans-serif', fontSize: '28px', color: '#fff3dc' }).setResolution(2).setScale(0.5).setOrigin(0.5, 1);
    const top = gridToScreen(info.ox + info.w / 2, info.oy);
    this.title.setPosition(top.x, top.y - 70).setDepth(5e6).setAlpha(0.9);
    this.cameras.main.fadeIn(350, 10, 14, 30);
  }

  // ───────────── acciones (tecla E / botón de acción) ─────────────

  /** Opciones en el mostrador: compras y servicios, trabajo, examen, asalto… */
  serviceOptions() {
    const ws = this.ws;
    const b = this.building;
    if (b.type === 'jail') return this.jailDeskOptions();
    const opts = ws.doorOptions(b).map((o) => (o.label.startsWith('Asaltar ') ? { ...o, label: 'Asaltar la caja' } : o));
    if (b.type === 'police') opts.unshift({ label: 'Visitar la cárcel', run: () => ws.switchInterior(ws.jailBuilding(b)) });
    for (const [id, J] of Object.entries(JOBS)) {
      if (J.criminal || J.place !== b.type || ws.careers.career.job === id || !hasExam(id)) continue;
      opts.push({ label: `Pedir trabajo: ${jobTitle(id, ws.player.appearance.gender).toLowerCase()} (examen)`, run: () => openExam(ws, id) });
    }
    return opts;
  }

  /** Mostrador del guardia de la cárcel. */
  jailDeskOptions() {
    const ws = this.ws;
    const opts = [];
    if (this.jailed) {
      const c = ws.careers;
      opts.push({ label: 'Pagar mi fianza', right: `§ ${c.bailAmount().toLocaleString('es')}`, run: () => c.payBail() });
      opts.push({ label: 'Pedir que alguien pague mi fianza', run: () => c.askForBail() });
      return opts;
    }
    // visitas: pagar la fianza de otros jugadores presos
    for (const pl of ws.mp?.roster || []) {
      if (!pl.jail || pl.id === ws.mp.you) continue;
      opts.push({ label: `Pagar la fianza de ${pl.name}`, right: `§ ${pl.jail.bail.toLocaleString('es')}`, run: () => ws.mp.payBail(pl.id, pl.name, pl.jail.bail) });
    }
    opts.push({ label: 'Hablar con el guardia', run: () => toast('Guardia: «Las visitas son hasta las 20:00. Nada de pasar cosas a los presos.»', 'info', 3500) });
    opts.push({ label: 'Volver a la comisaría', run: () => ws.exitInterior() });
    return opts;
  }

  furnitureOptions(o) {
    const ws = this.ws;
    const life = ws.life;
    const t = this.building.type;
    const item = FURNITURE_BY_ID[o.t];
    const start = (id, extra = {}) => () => life.start(id, { sub: this.building.name, ...extra });
    const opts = [];
    if (SEATS.has(o.t)) {
      const seat = this.world.benches.find((s) => s.furniture === o.id && !this.world.benchOccupied(s, this.player));
      if (seat)
        opts.push({
          label: 'Sentarse',
          run: () => {
            this.player.sitOn(seat);
            this.world.occupiedBy.set(seat, this.player);
          },
        });
      if (FOOD.has(t)) opts.push({ label: 'Pedir algo para comer o beber aquí', run: () => ws.openShopFor(t, this.building.name) });
      if (o.t === 'cinema_seat') opts.push({ label: ACTIVITIES.cinema.label, right: `§ ${ACTIVITIES.cinema.cost}`, run: start('cinema') });
    }
    if (o.t === 'treadmill') opts.push({ label: ACTIVITIES.exercise.label, right: `§ ${ACTIVITIES.exercise.cost}`, run: start('exercise') });
    if (o.t === 'hospital_bed') opts.push({ label: ACTIVITIES.doctor.label, right: `§ ${ACTIVITIES.doctor.cost}`, run: start('doctor') });
    if (o.t === 'bookshelf' && (t === 'library' || t === 'school')) opts.push({ label: 'Leer un rato', run: start('library') });
    if (o.t === 'school_desk') opts.push({ label: 'Tomar una clase', run: start('library', { title: 'En clase…', effects: { fun: 18, social: 12 } }) });
    if (o.t === 'toilet') opts.push({ label: ACTIVITIES.restroom.label, run: start('restroom') });
    if (o.t === 'washbasin') opts.push({ label: ACTIVITIES.wash.label, run: start('wash') });
    if (o.t === 'shower') opts.push({ label: ACTIVITIES.shower.label, run: start('shower') });
    if (o.t === 'atm') opts.push({ label: 'Cajero automático', run: () => openPhone(ws, 'banco') });
    if (['shelf', 'rack', 'register'].includes(o.t)) opts.push(...this.serviceOptions().filter((x) => /Comprar|ropa/.test(x.label)));
    if (o.t === 'desk') {
      const job = ws.careers.doorOption(this.building);
      if (job && !job.label.startsWith('Asaltar')) opts.push(job);
    }
    return { title: item?.name || 'Mueble', opts };
  }

  /** Mueble útil más cercano (sin paredes de por medio). */
  furnitureNear(x, y) {
    let best = null;
    let bd = 1.5;
    for (const o of this.info.prop.objects) {
      if (o.service) continue;
      const item = FURNITURE_BY_ID[o.t];
      const { w, d } = footprint(item, o.r || 0);
      const dist = Math.hypot(Math.max(o.x - x, 0, x - (o.x + w)), Math.max(o.y - y, 0, y - (o.y + d)));
      if (dist < bd) {
        const f = this.furnitureOptions(o);
        if (!f.opts.length) continue;
        bd = dist;
        best = f;
      }
    }
    return best;
  }

  contextAction() {
    const ws = this.ws;
    const p = this.player;
    if (!p || !this.info) return null; // aún se está creando
    if (p.seated) {
      // sentado en una butaca, silla o inodoro: sus acciones y levantarse
      const o = this.info.prop.objects.find((x) => x.id === p.seated.furniture);
      const f = o ? this.furnitureOptions(o) : null;
      const opts = (f?.opts || []).filter((x) => x.label !== 'Sentarse');
      if (opts.length) return ws.asAction(f.title, [...opts, { label: 'Levantarse', run: () => this.standUp() }]);
      return { text: 'Levantarse', run: () => this.standUp() };
    }
    const svc = this.info.service;
    if (svc && Math.hypot(svc.x + 0.5 - p.x, svc.y + 0.5 - p.y) < 1.3) return ws.asAction(this.building.name, this.serviceOptions());
    const f = this.furnitureNear(p.x, p.y);
    if (f) return ws.asAction(f.title, f.opts);
    if (Math.hypot(this.info.spawn.x + 0.5 - p.x, this.info.spawn.y + 0.5 - p.y) < 1.2) {
      if (this.jailed) return { text: 'La puerta está cerrada', run: () => toast('No puedes salir hasta cumplir la condena o pagar la fianza', 'info', 2600) };
      return { text: 'Salir a la calle', run: () => ws.exitInterior() };
    }
    // charlar con presos
    const inmate = this.customers.find((c) => c.inmate && Math.hypot(c.x - p.x, c.y - p.y) < 1.4);
    if (inmate) return { text: 'Hablar con el preso', run: () => this.inmateTalk(inmate) };
    return null;
  }

  inmateTalk(c) {
    const lines = ['Yo soy inocente, te lo juro.', 'Aquí la comida es horrible.', '¿Tú por qué estás aquí?', 'Dicen que el banco del centro tiene alarma nueva…', 'Cuando salga, me porto bien. Más o menos.', 'Echo de menos el parque.'];
    const line = lines[Math.floor(Math.random() * lines.length)];
    c.face(dirFromVector(this.player.x - c.x, this.player.y - c.y));
    this.say(c, line);
    this.ws.life.needs.social = Math.min(100, this.ws.life.needs.social + 6);
  }

  /** Bocadillo de texto sobre un personaje del interior. */
  say(ch, text) {
    this.bubble?.destroy();
    const t = this.add.text(0, 0, text, { fontFamily: 'Inter, sans-serif', fontSize: '22px', color: '#2a1f2e', backgroundColor: '#fffaf0', padding: { x: 8, y: 4 } }).setResolution(2).setScale(0.25).setOrigin(0.5, 1).setDepth(5e6);
    const pos = gridToScreen(ch.x, ch.y);
    t.setPosition(pos.x, pos.y - 26);
    this.bubble = t;
    this.time.delayedCall(2600, () => t.destroy());
  }

  standUp() {
    const s = this.player.seated;
    this.player.standUp();
    if (s) this.world.occupiedBy.delete(s);
  }

  // ───────────── bucle ─────────────

  update(_t, deltaMs) {
    const dt = Math.min(0.05, deltaMs / 1000);
    const ws = this.ws;
    if (!ws || !ws.scene.isActive() || !this.player) return;
    const p = this.player;
    // escondido mientras duerme, trabaja o está en la cárcel
    const hidden = !!(ws.life?.activity?.hide || ws.careers?.shift);
    p.visible = !hidden;
    if (!ws.paused) {
      if (!ws.build?.active) p.update(dt);
      // salir por la puerta
      if (p.y > this.info.exitY + 0.05) {
        ws.exitInterior();
        return;
      }
      for (const c of this.customers) this.updateCustomer(c, dt);
    }
    for (const s of this.staff) {
      s.play('idle');
      s.sync();
    }
    this.camCtl.update(dt);
  }

  updateCustomer(c, dt) {
    c.ai.timer -= dt;
    if (c.seated) {
      c.play('sit');
      if (c.ai.timer <= 0) {
        this.world.occupiedBy.delete(c.seated);
        c.standUp();
        c.ai.timer = 1;
      }
      c.sync();
      return;
    }
    const moved = c.followPath(dt);
    c.play(moved ? 'walk' : 'idle');
    if (!moved && c.ai.timer <= 0) {
      c.ai.timer = 3 + Math.random() * 6;
      const [tx, ty] = this.freeTiles[Math.floor(Math.random() * this.freeTiles.length)];
      const path = this.pf.find(Math.floor(c.x), Math.floor(c.y), tx, ty, 800);
      if (path?.length) c.setPath(smoothPath(path, c.x, c.y, (x, y) => !this.map.isBlocked(x, y)));
    }
    c.sync();
  }
}
