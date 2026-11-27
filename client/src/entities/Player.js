import { moveWithCollision, circleHits, dirFromVector, PLAYER_RADIUS, WALK_SPEED, RUN_SPEED, PathFinder, smoothPath, GROUND } from '@vida/shared';
import { Character } from './Character.js';
import { input } from '../systems/Input.js';

/** Jugador local: movimiento WASD con colisiones, clic para ir con búsqueda de rutas e interacciones. */
export class Player extends Character {
  constructor(scene, world, sheetKey, x, y, appearance, traffic) {
    super(scene, world, sheetKey, x, y, 2);
    this.isPlayer = true;
    this.appearance = appearance;
    this.traffic = traffic;
    this.map = world.map;
    this.speed = WALK_SPEED;
    this.runSpeed = RUN_SPEED;
    this.pathfinder = new PathFinder(this.map.size, this.map.size, (tx, ty) => {
      if (this.map.isBlocked(tx, ty)) return Infinity;
      const g = this.map.getGround(tx, ty);
      return g === GROUND.ROAD ? 1.6 : g === GROUND.FLOWERBED ? 3 : 1;
    });
    this.isFree = (tx, ty) => !this.map.isBlocked(tx, ty);
  }

  blockedAt = (tx, ty) => this.map.isBlocked(tx, ty);

  hitsVehicle(x, y) {
    if (!this.traffic) return false;
    for (const car of this.traffic.sim.cars) {
      const ox = x - car.x;
      const oy = y - car.y;
      const fwd = ox * car.hx + oy * car.hy;
      const lat = -ox * car.hy + oy * car.hx;
      if (Math.abs(fwd) < car.length / 2 + PLAYER_RADIUS && Math.abs(lat) < 0.55 + PLAYER_RADIUS) return true;
    }
    return false;
  }

  /** Ir a una baldosa con búsqueda de rutas. Devuelve el destino o null. */
  goTo(tx, ty, onArrive) {
    const target = this.pathfinder.nearestPassable(Math.floor(tx), Math.floor(ty), 4);
    if (!target) return null;
    const path = this.pathfinder.find(Math.floor(this.x), Math.floor(this.y), target.x, target.y, 40000);
    if (!path) return null;
    this.setEmoteOff();
    this.setPath(smoothPath(path, this.x, this.y, this.isFree), onArrive);
    return target;
  }

  setEmoteOff() {
    if (this.emote) {
      this.emote = null;
      this.play('idle', true);
    }
  }

  nearestBench() {
    let best = null;
    let bd = 1.7;
    for (const o of this.world.benches) {
      const d = Math.hypot(o.x + 0.5 - this.x, o.y + 0.5 - this.y);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    return best;
  }

  interact() {
    if (this.seated) {
      this.standUp();
      return 'stand';
    }
    const bench = this.nearestBench();
    if (bench && !this.world.benchOccupied(bench, this)) {
      this.sitOn(bench);
      return 'sit';
    }
    return null;
  }

  update(dt) {
    let vx = 0;
    let vy = 0;
    if (input.isDown('up')) {
      vx -= 1;
      vy -= 1;
    }
    if (input.isDown('down')) {
      vx += 1;
      vy += 1;
    }
    if (input.isDown('left')) {
      vx -= 1;
      vy += 1;
    }
    if (input.isDown('right')) {
      vx += 1;
      vy -= 1;
    }
    this.running = input.isDown('run');
    // joystick táctil (pantalla → rejilla isométrica)
    if (vx === 0 && vy === 0 && input.stick && input.enabled) {
      const s = input.stick;
      vx = s.x + s.y;
      vy = s.y - s.x;
      this.running = s.run;
    }
    let moving = false;
    if (vx !== 0 || vy !== 0) {
      this.stop();
      this.standUp();
      this.setEmoteOff();
      const len = Math.hypot(vx, vy);
      vx /= len;
      vy /= len;
      const sp = (this.running ? this.runSpeed : this.speed) * dt;
      const before = { x: this.x, y: this.y };
      const pos = { x: this.x, y: this.y };
      moveWithCollision(pos, vx * sp, vy * sp, PLAYER_RADIUS, this.blockedAt, this.wallHit || null);
      if (this.hitsVehicle(pos.x, pos.y) && !this.hitsVehicle(before.x, before.y)) {
        pos.x = before.x;
        pos.y = before.y;
      }
      this.x = pos.x;
      this.y = pos.y;
      this.face(dirFromVector(vx, vy));
      moving = Math.hypot(this.x - before.x, this.y - before.y) > 1e-5;
      this.movedRecently = moving;
    } else {
      this.movedRecently = false;
    }
    if (vx === 0 && vy === 0 && this.path.length) {
      const nx = this.path[0];
      // si un vehículo bloquea el paso, esperar
      const dx = nx.x - this.x;
      const dy = nx.y - this.y;
      const d = Math.hypot(dx, dy) || 1;
      if (!this.hitsVehicle(this.x + (dx / d) * 0.35, this.y + (dy / d) * 0.35)) moving = this.followPath(dt);
      if (circleHits(this.x, this.y, PLAYER_RADIUS * 0.5, this.blockedAt)) this.stop();
    }
    if (this.seated) this.play('sit');
    else if (moving) this.play(this.running ? 'run' : 'walk');
    else if (this.emote) this.play(this.emote);
    else this.play('idle');
    this.sync();
  }
}
