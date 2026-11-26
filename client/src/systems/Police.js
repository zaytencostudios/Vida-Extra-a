import { PathFinder, smoothPath, lineFree, GROUND, Random, gridToScreen, chasersFor, MAX_WANTED } from '@vida/shared';
import { Character } from '../entities/Character.js';

const OFFICER_COUNT = 30;
const SURNAMES = ['López', 'Ruiz', 'Vega', 'Salas', 'Mora', 'Pineda', 'Cano', 'Soto', 'Lara', 'Ochoa', 'Rivas', 'Paredes', 'León', 'Bravo', 'Meza', 'Duarte', 'Acosta', 'Robles', 'Serrano', 'Cortés', 'Villa', 'Prieto', 'Rangel', 'Tapia', 'Nieto', 'Quiroga', 'Arce', 'Toledo', 'Peralta', 'Montes'];
const STOP_LINES = ['¡Alto, policía!', '¡Quieto ahí!', '¡Deténgase!'];
const ARREST_LINES = ['¡Queda detenido!', 'Se acabó la fiesta.', '¡Al calabozo!'];
const VICTIM_LINES = ['¡Al ladrón!', '¡Me robaron la cartera!', '¡Socorro, un ladrón!'];
const THIEF_LINES = ['¡Je, je!', '¡Pies, para qué os quiero!', '¡Nadie me atrapa!'];

/**
 * Policía y delincuencia en la calle:
 *  - Agentes que patrullan la ciudad.
 *  - Ladrones entre los vecinos: roban a otros vecinos y huyen corriendo.
 *  - Los agentes cercanos persiguen al ladrón y lo arrestan si lo alcanzan.
 *  - Nivel de búsqueda del jugador (estrellas): los agentes lo persiguen y,
 *    si lo atrapan, avisan a la escena para mandarlo a la cárcel.
 */
export class Police {
  constructor(scene, world, peds, { policeKeys, thiefKeys }) {
    this.scene = scene;
    this.world = world;
    this.map = world.map;
    this.peds = peds;
    this.rng = new Random(91);
    // Las persecuciones cruzan la calzada, como el jugador
    this.pf = new PathFinder(this.map.size, this.map.size, (x, y) => {
      if (this.map.isBlocked(x, y)) return Infinity;
      const g = this.map.getGround(x, y);
      return g === GROUND.ROAD ? 1.6 : g === GROUND.FLOWERBED ? 3 : 1;
    });
    this.isFree = (x, y) => !this.map.isBlocked(x, y);
    this.stations = this.map.objects.filter((o) => o.type === 'police' && o.door);

    this.officers = [];
    for (let i = 0; i < OFFICER_COUNT; i++) {
      const st = this.stations.length && i < 8 ? this.stations[i % this.stations.length].door : null;
      const g = st ? this.peds.randomGoalNear(st.x, st.y, 10) : this.rng.pick(this.peds.goals);
      const c = new Character(scene, world, policeKeys[i % policeKeys.length], g.x + 0.5, g.y + 0.5, this.rng.int(0, 7));
      c.speed = 1.7 + this.rng.float(0, 0.3);
      c.runSpeed = 4.2 + this.rng.float(0, 0.3);
      c.index = 10000 + i;
      c.cop = { state: 'patrol', timer: this.rng.float(0, 4), target: null, repath: 0, catchT: 0 };
      const sur = SURNAMES[i % SURNAMES.length];
      c.profile = { id: 'cop' + i, first: `Agente ${sur}`, name: `Agente ${sur}`, police: true };
      this.officers.push(c);
    }

    // Uno de cada 50 vecinos es ladrón
    this.thieves = peds.npcs.filter((n) => n.index % 50 === 7);
    this.thieves.forEach((n, k) => {
      n.sheetKey = thiefKeys[k % thiefKeys.length];
      n.play(n.anim, true);
      n.thief = { ready: this.rng.float(10, 40) };
      if (n.profile) n.profile.thief = true;
    });

    /** Robos de ladrones vecinos en curso. */
    this.events = [];
    this.crimeTimer = 8;
    this.wanted = 0;
    this.lostTimer = 0;
    this.assignTimer = 0;
    this.tick = 0;
    /** callbacks que pone la escena */
    this.onPlayerCaught = null;
    this.onWantedChange = null;
    this.onTheft = null;
    this.onThiefResolved = null;
  }

  // ───────────── utilidades ─────────────

  say(ch, text, ms = 2200) {
    if (!ch.lodHidden && ch.visible) this.scene.bubbles?.say(ch, text, ms);
  }

  inView(x, y, margin = 60) {
    const v = this.scene.cameras.main.worldView;
    const p = gridToScreen(x, y);
    return p.x > v.x - margin && p.x < v.right + margin && p.y > v.y - margin && p.y < v.bottom + margin;
  }

  /** Baldosa transitable entre rMin y rMax de (x,y) y fuera de cámara (para que aparezcan refuerzos). */
  spawnPointNear(x, y, rMin = 13, rMax = 22) {
    for (let i = 0; i < 60; i++) {
      const g = this.peds.randomGoalNear(x, y, rMax);
      const d = Math.hypot(g.x - x, g.y - y);
      if (d >= rMin && d <= rMax && !this.inView(g.x + 0.5, g.y + 0.5)) return g;
    }
    return null;
  }

  /** ¿Hay algún agente (no ocupado) a menos de r baldosas? */
  witness(x, y, r = 7) {
    return this.officers.some((o) => o.visible && Math.hypot(o.x - x, o.y - y) < r);
  }

  positions() {
    return this.officers.filter((o) => o.visible).map((o) => ({ x: o.x, y: o.y }));
  }

  /** Puntos para el minimapa: ladrones en huida (rojo) y agentes que te persiguen (azul). */
  markers() {
    const out = [];
    for (const e of this.events) if (e.phase === 'flee') out.push({ x: e.thief.x, y: e.thief.y, color: '#ff4d4d' });
    for (const o of this.officers) if (o.cop.state === 'chase') out.push({ x: o.x, y: o.y, color: o.cop.target?.isPlayer ? '#5aa9ff' : '#9cc8ff' });
    return out;
  }

  /** Ladrón en huida al alcance del jugador (para el botón «Detener»). */
  fleeingNear(x, y, r = 1.6) {
    return this.events.find((e) => e.phase === 'flee' && Math.hypot(e.thief.x - x, e.thief.y - y) < r) || null;
  }

  // ───────────── agentes ─────────────

  freeOfficers() {
    return this.officers.filter((o) => o.cop.state === 'patrol');
  }

  /** Pone a `n` agentes libres a perseguir a `target`; trae refuerzos si están muy lejos. */
  dispatch(target, n) {
    const free = this.freeOfficers().sort((a, b) => Math.hypot(a.x - target.x, a.y - target.y) - Math.hypot(b.x - target.x, b.y - target.y));
    const out = [];
    for (const o of free.slice(0, n)) {
      if (Math.hypot(o.x - target.x, o.y - target.y) > 26 && !this.inView(o.x, o.y)) {
        const g = this.spawnPointNear(target.x, target.y);
        if (g) {
          o.x = g.x + 0.5;
          o.y = g.y + 0.5;
        }
      }
      o.stop();
      o.standUp();
      o.cop.state = 'chase';
      o.cop.target = target;
      o.cop.repath = 0;
      o.cop.catchT = 0;
      o.running = true;
      if (Math.hypot(o.x - target.x, o.y - target.y) < 14) this.say(o, STOP_LINES[this.rng.int(0, STOP_LINES.length - 1)]);
      out.push(o);
    }
    return out;
  }

  release(o) {
    o.cop.state = 'patrol';
    o.cop.target = null;
    o.cop.timer = this.rng.float(1, 3);
    o.running = false;
    o.stop();
  }

  chasersOf(target) {
    return this.officers.filter((o) => o.cop.state === 'chase' && o.cop.target === target);
  }

  updateChase(o, dt) {
    const t = o.cop.target;
    const d = Math.hypot(t.x - o.x, t.y - o.y);
    o.cop.repath -= dt;
    if (d < 5 && lineFree(o.x, o.y, t.x, t.y, this.isFree, 0.25)) {
      // a la vista: correr directo
      o.path = [{ x: t.x, y: t.y }];
    } else if (o.cop.repath <= 0 && this.chaseBudget > 0) {
      this.chaseBudget--;
      o.cop.repath = d > 25 ? 1.4 : 0.45 + this.rng.float(0, 0.25);
      const tx = Math.floor(t.x);
      const ty = Math.floor(t.y);
      const path = this.pf.find(Math.floor(o.x), Math.floor(o.y), tx, ty, 3000, 1.6);
      if (path && path.length) o.path = smoothPath(path, o.x, o.y, this.isFree);
    }
    const moved = o.followPath(dt);
    o.play(moved ? 'run' : 'idle');
    return d;
  }

  updatePatrol(o, dt) {
    const moved = o.followPath(dt);
    if (moved) {
      o.play('walk');
      return;
    }
    o.play('idle');
    o.cop.timer -= dt;
    if (o.cop.timer > 0 || this.peds.pathBudget <= 0) return;
    const g = this.peds.randomGoalNear(o.x, o.y, 14);
    const path = this.peds.pf.find(Math.floor(o.x), Math.floor(o.y), g.x, g.y, 2500, 2.5);
    this.peds.pathBudget--;
    if (path && path.length) o.setPath(smoothPath(path, o.x, o.y, this.isFree));
    o.cop.timer = this.rng.float(1, 6);
  }

  // ───────────── jugador buscado ─────────────

  setWanted(stars, player) {
    stars = Math.max(0, Math.min(MAX_WANTED, stars));
    if (stars === this.wanted) {
      if (stars > 0) this.lostTimer = 0;
      return;
    }
    const prev = this.wanted;
    this.wanted = stars;
    this.lostTimer = 0;
    if (stars === 0) {
      for (const o of this.chasersOf(player)) this.release(o);
    } else if (stars > prev) {
      const need = chasersFor(stars) - this.chasersOf(player).length;
      if (need > 0) this.dispatch(player, need);
    } else {
      const extra = this.chasersOf(player).slice(chasersFor(stars));
      for (const o of extra) this.release(o);
    }
    this.onWantedChange?.(stars, prev);
  }

  /** El jugador deja de estar en la calle (cárcel, turno de trabajo…): fin de la persecución. */
  clearWanted(player) {
    if (this.wanted > 0) this.setWanted(0, player);
  }

  updateWanted(dt, player) {
    if (this.wanted <= 0) return;
    const chasers = this.chasersOf(player);
    let nearest = Infinity;
    for (const o of chasers) {
      const d = this.updateChase(o, dt);
      nearest = Math.min(nearest, d);
      if (d < 0.75 && !player.hidden) {
        o.cop.catchT += dt;
        if (o.cop.catchT > 0.45) {
          const stars = this.wanted;
          this.say(o, ARREST_LINES[this.rng.int(0, ARREST_LINES.length - 1)], 2600);
          this.setWanted(0, player);
          this.onPlayerCaught?.(stars, o);
          return;
        }
      } else o.cop.catchT = Math.max(0, o.cop.catchT - dt);
    }
    // ¿te siguen viendo?
    if (nearest < 11) this.lostTimer = 0;
    else this.lostTimer += dt;
    if (this.lostTimer > 9 + this.wanted * 1.5) {
      this.setWanted(this.wanted - 1, player);
      return;
    }
    // refuerzos si faltan agentes
    this.assignTimer -= dt;
    if (this.assignTimer <= 0) {
      this.assignTimer = 3;
      const need = chasersFor(this.wanted) - chasers.length;
      if (need > 0) this.dispatch(player, need);
    }
  }

  // ───────────── ladrones vecinos ─────────────

  /** Elige un ladrón cerca de `focus` y una víctima a su alrededor. */
  startTheft(focus) {
    const busy = new Set(this.events.map((e) => e.thief));
    const cands = this.thieves.filter(
      (t) => !busy.has(t) && t.thief.ready <= 0 && t.visible && (t.ai.state === 'idle' || t.ai.state === 'walk') && Math.hypot(t.x - focus.x, t.y - focus.y) < 24
    );
    if (!cands.length) return false;
    const thief = this.rng.pick(cands);
    let victim = null;
    let bd = 10;
    for (const n of this.peds.npcs) {
      if (n === thief || n.thief || !n.visible || !n.profile) continue;
      if (!['idle', 'walk', 'sit', 'talk'].includes(n.ai.state)) continue;
      const d = Math.hypot(n.x - thief.x, n.y - thief.y);
      if (d < bd) {
        bd = d;
        victim = n;
      }
    }
    if (!victim) return false;
    thief.stop();
    thief.standUp();
    thief.ai.state = 'ext';
    const ev = { thief, victim, phase: 'approach', t: 0, repath: 0, cops: [] };
    this.events.push(ev);
    return ev;
  }

  /** Hace huir a un ladrón (al robar o al ser descubierto). */
  flee(ev) {
    const { thief } = ev;
    ev.phase = 'flee';
    ev.t = 0;
    thief.running = true;
    thief.runSpeed = 3.4 + this.rng.float(0, 0.3);
    let path = null;
    for (let i = 0; i < 8 && !path; i++) {
      const g = this.peds.randomGoalNear(thief.x, thief.y, 40);
      if (Math.hypot(g.x - thief.x, g.y - thief.y) < 24) continue;
      path = this.pf.find(Math.floor(thief.x), Math.floor(thief.y), g.x, g.y, 8000, 1.8);
    }
    if (path && path.length) thief.setPath(smoothPath(path, thief.x, thief.y, this.isFree));
    ev.cops = this.dispatch(thief, 2);
    // un agente más le corta el paso a mitad de su ruta de huida
    if (path && path.length > 12) {
      const mid = path[Math.floor(path.length * 0.55)];
      const o = this.freeOfficers().filter((c) => !this.inView(c.x, c.y)).sort((a, b) => Math.hypot(a.x - mid.x, a.y - mid.y) - Math.hypot(b.x - mid.x, b.y - mid.y))[0];
      if (o) {
        if (Math.hypot(o.x - mid.x, o.y - mid.y) > 10 && !this.inView(mid.x + 0.5, mid.y + 0.5, 0)) {
          o.x = mid.x + 0.5;
          o.y = mid.y + 0.5;
        }
        ev.cops.push(o);
        o.stop();
        o.cop.state = 'chase';
        o.cop.target = thief;
        o.cop.repath = 0;
        o.running = true;
      }
    }
    this.say(thief, THIEF_LINES[this.rng.int(0, THIEF_LINES.length - 1)]);
    this.onTheft?.(ev);
  }

  /** Un ladrón vecino descubierto (p. ej. por el jugador policía) sale corriendo. */
  exposeThief(npc) {
    if (this.events.some((e) => e.thief === npc)) return null;
    npc.stop();
    npc.standUp();
    npc.ai.state = 'ext';
    const ev = { thief: npc, victim: null, phase: 'approach', t: 0, repath: 0, cops: [] };
    this.events.push(ev);
    this.flee(ev);
    return ev;
  }

  /** Arresto de un ladrón vecino (por un agente o por el jugador). */
  arrestThief(ev, by) {
    ev.phase = 'caught';
    ev.t = 0;
    ev.by = by;
    const { thief } = ev;
    thief.stop();
    thief.running = false;
    thief.play('idle');
    if (by && !by.isPlayer) {
      by.stop();
      this.say(by, ARREST_LINES[this.rng.int(0, ARREST_LINES.length - 1)], 2600);
    }
    this.say(thief, '¡Está bien, me rindo!', 2400);
    for (const o of ev.cops) if (o !== by && o.cop.target === thief) this.release(o);
    this.onThiefResolved?.(ev, 'caught');
  }

  endEvent(ev) {
    const { thief } = ev;
    thief.running = false;
    for (const o of this.officers) if (o.cop.target === thief) this.release(o);
    this.events = this.events.filter((e) => e !== ev);
  }

  updateEvent(ev, dt) {
    const { thief } = ev;
    ev.t += dt;
    if (ev.phase === 'approach') {
      const v = ev.victim;
      const d = Math.hypot(v.x - thief.x, v.y - thief.y);
      if (d < 1.1) {
        if (v.ai.state !== 'player') {
          v.stop();
          v.standUp();
          v.ai.state = 'idle';
          v.ai.timer = 4;
          v.play('talk', true);
        }
        this.say(v, VICTIM_LINES[this.rng.int(0, VICTIM_LINES.length - 1)], 2800);
        this.flee(ev);
        return;
      }
      if (ev.t > 20 || v.ai.state === 'inside') {
        // no llegó: se olvida del robo
        thief.ai.state = 'idle';
        thief.ai.timer = 2;
        this.endEvent(ev);
        return;
      }
      ev.repath -= dt;
      if (ev.repath <= 0 && this.peds.pathBudget > 0) {
        ev.repath = 1.2;
        this.peds.pathBudget--;
        const path = this.pf.find(Math.floor(thief.x), Math.floor(thief.y), Math.floor(v.x), Math.floor(v.y), 2000, 1.8);
        if (path) thief.path = smoothPath(path, thief.x, thief.y, this.isFree);
      }
      thief.play(thief.followPath(dt) ? 'walk' : 'idle');
    } else if (ev.phase === 'flee') {
      const moved = thief.followPath(dt);
      thief.play(moved ? 'run' : 'idle');
      for (const o of this.chasersOf(thief)) {
        const d = this.updateChase(o, dt);
        if (d < 0.8) {
          this.arrestThief(ev, o);
          return;
        }
      }
      if (!thief.path.length || ev.t > 60) {
        // escapó
        this.onThiefResolved?.(ev, 'escaped');
        thief.ai.state = 'idle';
        thief.ai.timer = 3;
        this.endEvent(ev);
      }
    } else if (ev.phase === 'caught') {
      const by = ev.by;
      if (by && !by.isPlayer) by.play('talk');
      if (ev.t > 2.8) {
        // se lo llevan: desaparece un buen rato (calabozo) y vuelve a la calle más tarde
        thief.ai.state = 'inside';
        thief.ai.timer = this.rng.float(150, 260);
        thief.ai.fade = 1;
        thief.thief.ready = this.rng.float(60, 120);
        if (by && !by.isPlayer) this.release(by);
        this.endEvent(ev);
      }
    }
    if (!thief.lodHidden) thief.sync();
  }

  // ───────────── bucle ─────────────

  /**
   * @param {number} dt
   * @param {{player?: Character, focus: {x:number,y:number}}} ctx
   */
  update(dt, { player, focus }) {
    this.chaseBudget = 3;
    this.tick = (this.tick + 1) % 4;
    const view = this.scene.cameras.main.worldView;

    // nuevos robos cerca de donde mira el jugador
    this.crimeTimer -= dt;
    for (const t of this.thieves) if (t.thief.ready > 0) t.thief.ready -= dt;
    if (this.crimeTimer <= 0) {
      this.crimeTimer = this.rng.float(30, 55);
      if (this.events.length < 2) this.startTheft(focus);
    }
    for (const ev of [...this.events]) this.updateEvent(ev, dt);
    if (player) this.updateWanted(dt, player);

    for (const o of this.officers) {
      const near = this.peds.updateLod(o, view);
      if (o.cop.state === 'chase') {
        // persecuciones de ladrones vecinos se actualizan en updateEvent; las del jugador en updateWanted
        if (!this.events.some((e) => e.thief === o.cop.target) && o.cop.target !== player) this.release(o);
      } else if (near) this.updatePatrol(o, dt);
      else if (o.index % 4 === this.tick) this.updatePatrol(o, dt * 4);
      if (!o.lodHidden) o.sync();
    }
  }

  destroy() {
    for (const o of this.officers) o.destroy();
    this.officers = [];
    this.events = [];
  }
}

export { OFFICER_COUNT };
