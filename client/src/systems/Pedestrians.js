import { PathFinder, smoothPath, GROUND, dirFromVector, Random, gridToScreen } from '@vida/shared';
import { Character } from '../entities/Character.js';
import { makeProfile } from './NpcSocial.js';

const WALKABLE_GOALS = new Set([GROUND.SIDEWALK, GROUND.PLAZA, GROUND.GRAVEL, GROUND.DECK, GROUND.SAND, GROUND.DRIVEWAY]);

/**
 * Peatones con rutinas sencillas: pasear, sentarse en bancos, conversar entre sí
 * y entrar/salir de edificios. Sirve de base para la IA de la fase 5.
 */
export class Pedestrians {
  constructor(scene, world, sheetKeys, count = 28, seed = 5, appearances = []) {
    this.scene = scene;
    this.world = world;
    this.map = world.map;
    this.rng = new Random(seed);
    this.pf = new PathFinder(this.map.size, this.map.size, (x, y) => this.map.walkCost(x, y));
    this.isFree = (x, y) => !this.map.isBlocked(x, y);
    this.goals = [];
    for (let y = 0; y < this.map.size; y++)
      for (let x = 0; x < this.map.size; x++) {
        const g = this.map.getGround(x, y);
        if (WALKABLE_GOALS.has(g) && !this.map.isBlocked(x, y)) this.goals.push({ x, y });
      }
    this.doors = this.map.objects.filter((o) => o.cat === 'building' && o.door && !this.map.isBlocked(o.door.x, o.door.y)).map((o) => o.door);
    this.npcs = [];
    this.pathBudget = 0;
    // zonas concurridas: centro, comercios y plazas reciben más gente
    const busy = this.map.districts.filter((d) => ['centro', 'comercial', 'plaza'].includes(d.kind));
    const busyGoals = this.goals.filter((g) => busy.some((d) => g.x >= d.x - 3 && g.y >= d.y - 3 && g.x < d.x + d.w + 3 && g.y < d.y + d.h + 3));
    for (let i = 0; i < count; i++) {
      const g = busyGoals.length && this.rng.chance(0.7) ? this.rng.pick(busyGoals) : this.rng.pick(this.goals);
      const c = new Character(scene, world, sheetKeys[i % sheetKeys.length], g.x + 0.5, g.y + 0.5, this.rng.int(0, 7));
      c.speed = 1.6 + this.rng.float(0, 0.6);
      c.ai = { state: 'idle', timer: this.rng.float(0, 3), partner: null };
      c.index = i;
      const look = i % sheetKeys.length;
      // cada vecino tiene su propio perfil (nombre, oficio…) aunque comparta aspecto
      if (appearances[look]) c.profile = makeProfile(i, appearances[look], this.map.districts);
      c.sprite.setAlpha(1);
      this.npcs.push(c);
    }
  }

  /** Detiene a un vecino para que converse con el jugador. */
  engage(npc, player) {
    const ai = npc.ai;
    if (ai.state === 'talk' && ai.partner) {
      ai.partner.ai.state = 'idle';
      ai.partner.ai.timer = 1;
    }
    npc.stop();
    ai.state = 'player';
    ai.talking = true;
    npc.face(dirFromVector(player.x - npc.x, player.y - npc.y));
  }

  release(npc) {
    if (npc.ai.state !== 'player') return;
    npc.ai.state = npc.seated ? 'sit' : 'idle';
    npc.ai.timer = npc.seated ? 6 : 1.5;
  }

  /** Vecino visible más cercano a (x,y) dentro de un radio. */
  nearest(x, y, radius = 1.6) {
    let best = null;
    let bd = radius;
    for (const n of this.npcs) {
      if (!n.visible || !n.profile || n.ai.state === 'inside' || n.ai.state === 'ext') continue;
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  }

  positions() {
    return this.npcs.filter((n) => n.visible).map((n) => ({ x: n.x, y: n.y }));
  }

  randomGoalNear(x, y, radius = 24) {
    for (let i = 0; i < 20; i++) {
      const g = this.rng.pick(this.goals);
      if (Math.abs(g.x - x) < radius && Math.abs(g.y - y) < radius) return g;
    }
    return this.rng.pick(this.goals);
  }

  walkTo(npc, tx, ty, onArrive) {
    const path = this.pf.find(Math.floor(npc.x), Math.floor(npc.y), tx, ty, 2500, 2.5);
    this.pathBudget--;
    if (!path || !path.length) return false;
    npc.setPath(smoothPath(path, npc.x, npc.y, this.isFree), onArrive);
    npc.ai.state = 'walk';
    return true;
  }

  decide(npc) {
    const r = this.rng.next();
    const ai = npc.ai;
    if (r < 0.18) {
      // buscar un banco libre cercano
      const benches = this.world.benches.filter((b) => Math.abs(b.x - npc.x) < 25 && Math.abs(b.y - npc.y) < 25 && !this.world.benchOccupied(b, npc));
      if (benches.length) {
        const b = this.rng.pick(benches);
        const f = [
          [0, 1],
          [1, 0],
          [0, -1],
          [-1, 0],
        ][b.rot || 0];
        const ok = this.walkTo(npc, b.x + f[0], b.y + f[1], () => {
          if (this.world.benchOccupied(b, npc)) {
            ai.state = 'idle';
            ai.timer = 1;
            return;
          }
          npc.sitOn(b);
          ai.state = 'sit';
          ai.timer = this.rng.float(12, 35);
        });
        if (ok) return;
      }
    }
    if (ai.state === 'player') return;
    if (r < 0.32 && this.doors.length) {
      const near = this.doors.filter((d) => Math.abs(d.x - npc.x) < 30 && Math.abs(d.y - npc.y) < 30);
      if (near.length) {
        const d = this.rng.pick(near);
        if (
          this.walkTo(npc, d.x, d.y, () => {
            ai.state = 'inside';
            ai.timer = this.rng.float(15, 45);
            ai.fade = 1;
          })
        )
          return;
      }
    }
    if (r < 0.42) {
      ai.state = 'idle';
      ai.timer = this.rng.float(2, 5);
      npc.play('idle');
      return;
    }
    const g = this.randomGoalNear(npc.x, npc.y, 16);
    if (!this.walkTo(npc, g.x, g.y, () => {
      ai.state = 'idle';
      ai.timer = this.rng.float(0.5, 3);
    })) {
      ai.state = 'idle';
      ai.timer = 1;
    }
  }

  tryConversation(npc) {
    for (const other of this.npcs) {
      if (other === npc || !other.visible) continue;
      if (other.ai.state !== 'idle' && other.ai.state !== 'walk') continue;
      if (Math.hypot(other.x - npc.x, other.y - npc.y) < 1.6) {
        const t = this.rng.float(5, 10);
        for (const [a, b] of [
          [npc, other],
          [other, npc],
        ]) {
          a.stop();
          a.ai.partner = b;
          a.ai.state = 'talk';
          a.ai.timer = t;
          a.face(dirFromVector(b.x - a.x, b.y - a.y));
          a.play('talk', true);
        }
        return true;
      }
    }
    return false;
  }

  /**
   * Nivel de detalle: los vecinos lejos de la cámara siguen su rutina pero no
   * se dibujan ni se animan, para que cientos de ellos no afecten al rendimiento.
   */
  updateLod(npc, view) {
    const p = gridToScreen(npc.x, npc.y);
    const near = p.x > view.x - 160 && p.x < view.right + 160 && p.y > view.y - 120 && p.y < view.bottom + 160;
    if (near === !npc.lodHidden) return near;
    npc.lodHidden = !near;
    if (near) {
      npc.sprite.anims.resume();
      npc.play(npc.anim, true);
    } else {
      npc.sprite.anims.pause();
      npc.sprite.setVisible(false);
      npc.shadow.setVisible(false);
    }
    return near;
  }

  update(dt) {
    this.pathBudget = 2;
    const view = this.scene.cameras.main.worldView;
    // los vecinos fuera de cámara se actualizan por turnos (1 de cada 4 fotogramas)
    this.tick = ((this.tick || 0) + 1) % 4;
    const fullDt = dt;
    for (const npc of this.npcs) {
      const ai = npc.ai;
      const near = this.updateLod(npc, view);
      // controlado por otro sistema (p. ej. un ladrón en plena huida, ver Police.js)
      if (ai.state === 'ext') continue;
      dt = fullDt;
      if (!near && ai.state !== 'player') {
        if (npc.index % 4 !== this.tick) continue;
        dt = fullDt * 4;
      }
      if (ai.state === 'player') {
        npc.play(npc.seated ? 'sit' : ai.talking ? 'talk' : 'idle');
        npc.sync();
        continue;
      }
      if (ai.state === 'talk' && this.onAmbient && this.rng.next() < dt * 0.3) this.onAmbient(npc);
      switch (ai.state) {
        case 'walk': {
          const moved = npc.followPath(dt);
          if (moved) npc.play('walk');
          if (ai.state === 'walk' && !npc.path.length) {
            ai.state = 'idle';
            ai.timer = 1;
          }
          if (ai.state === 'walk' && this.rng.next() < dt * 0.04) this.tryConversation(npc);
          break;
        }
        case 'inside': {
          if (ai.fade > 0) {
            ai.fade = Math.max(0, ai.fade - dt * 2.5);
            npc.sprite.setAlpha(ai.fade);
            npc.shadow.setAlpha(ai.fade * 0.9);
            if (ai.fade === 0) npc.visible = false;
          }
          ai.timer -= dt;
          if (ai.timer <= 0 && this.pathBudget > 0) {
            const d = this.rng.pick(this.doors);
            npc.x = d.x + 0.5;
            npc.y = d.y + 0.5;
            npc.visible = true;
            ai.fadeIn = 0;
            ai.state = 'idle';
            ai.timer = 0;
            npc.sprite.setAlpha(0);
          }
          break;
        }
        default: {
          if (ai.fadeIn !== undefined) {
            ai.fadeIn = Math.min(1, ai.fadeIn + dt * 2.5);
            npc.sprite.setAlpha(ai.fadeIn);
            npc.shadow.setAlpha(ai.fadeIn * 0.9);
            if (ai.fadeIn >= 1) ai.fadeIn = undefined;
          }
          ai.timer -= dt;
          if (ai.state === 'sit') npc.play('sit');
          else if (ai.state === 'talk') npc.play('talk');
          else npc.play('idle');
          if (ai.timer <= 0 && this.pathBudget > 0) {
            if (ai.state === 'sit') npc.standUp();
            this.decide(npc);
          }
        }
      }
      if (!npc.lodHidden) npc.sync();
    }
  }

  destroy() {
    for (const n of this.npcs) n.destroy();
    this.npcs = [];
  }
}
