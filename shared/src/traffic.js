import { ROAD_STARTS, ROAD_WIDTH } from './constants.js';
import { Random } from './rng.js';

/**
 * Simulación de tráfico basada en carriles. Circulación por la derecha.
 * Determinista dado un seed, sin dependencias gráficas: el servidor podrá
 * ejecutarla para que todos los clientes vean los mismos vehículos.
 */

export const CAR_MODELS = ['sedan', 'hatch', 'suv', 'taxi', 'van', 'bus'];

function laneCenter(axis, p, dir) {
  if (axis === 'x') return dir > 0 ? p + 3 : p + 1;
  return dir > 0 ? p + 1 : p + 3;
}

function nextIntersection(pos, dir) {
  if (dir > 0) {
    for (const q of ROAD_STARTS) if (q >= pos - 0.001) return q;
  } else {
    for (let i = ROAD_STARTS.length - 1; i >= 0; i--) {
      const q = ROAD_STARTS[i];
      if (q + ROAD_WIDTH <= pos + 0.001) return q;
    }
  }
  return null;
}

function hasIntersectionBeyond(q, dir) {
  const i = ROAD_STARTS.indexOf(q);
  return dir > 0 ? i < ROAD_STARTS.length - 1 : i > 0;
}

function bezier(a, c, b, n) {
  const pts = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    pts.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y });
  }
  return pts;
}

export class Car {
  constructor(id, lane, along, model, color) {
    this.id = id;
    this.lane = lane; // { axis, p, dir }
    this.model = model;
    this.color = color;
    this.speed = 0;
    this.maxSpeed = model === 'bus' ? 3.2 : 4.2 + (id % 5) * 0.25;
    const c = laneCenter(lane.axis, lane.p, lane.dir);
    this.x = lane.axis === 'x' ? along : c;
    this.y = lane.axis === 'x' ? c : along;
    this.hx = lane.axis === 'x' ? lane.dir : 0;
    this.hy = lane.axis === 'y' ? lane.dir : 0;
    this.waypoints = [];
    this.inIntersection = false;
    this.length = model === 'bus' ? 4.2 : model === 'van' ? 3.0 : 2.6;
    this.braking = false;
  }
}

export class TrafficSim {
  constructor(seed = 77, count = 22) {
    this.rng = new Random(seed);
    this.cars = [];
    const used = [];
    for (let i = 0; i < count; i++) {
      for (let tries = 0; tries < 30; tries++) {
        const axis = this.rng.chance(0.5) ? 'x' : 'y';
        const p = this.rng.pick(ROAD_STARTS);
        const dir = this.rng.chance(0.5) ? 1 : -1;
        // Posición a lo largo, fuera de las intersecciones y lejos de los bordes
        const seg = this.rng.int(0, ROAD_STARTS.length - 2);
        const along = ROAD_STARTS[seg] + ROAD_WIDTH + 2 + this.rng.float(0, 20);
        if (used.some((u) => u.axis === axis && u.p === p && u.dir === dir && Math.abs(u.along - along) < 7)) continue;
        used.push({ axis, p, dir, along });
        const model = i % 9 === 0 ? 'bus' : this.rng.pick(['sedan', 'sedan', 'hatch', 'suv', 'taxi', 'van']);
        const car = new Car(i, { axis, p, dir }, along, model, this.rng.int(0, 7));
        this.planNext(car);
        this.cars.push(car);
        break;
      }
    }
  }

  /** Añade waypoints hasta la siguiente intersección y a través de ella. */
  planNext(car) {
    const { axis, p, dir } = car.lane;
    const along = axis === 'x' ? car.x : car.y;
    const q = nextIntersection(along, dir);
    if (q === null) return;
    const c = laneCenter(axis, p, dir);
    const entryAlong = dir > 0 ? q : q + ROAD_WIDTH;
    const entry = axis === 'x' ? { x: entryAlong, y: c } : { x: c, y: entryAlong };
    car.waypoints.push({ ...entry, enter: true });

    const options = [];
    if (hasIntersectionBeyond(q, dir)) options.push('straight', 'straight');
    // Giro: nuevo carril en la banda q del eje opuesto
    const hx = axis === 'x' ? dir : 0;
    const hy = axis === 'y' ? dir : 0;
    const rx = -hy;
    const ry = hx; // vector a la derecha
    for (const turn of ['right', 'left']) {
      const nhx = turn === 'right' ? rx : -rx;
      const nhy = turn === 'right' ? ry : -ry;
      const naxis = nhx !== 0 ? 'x' : 'y';
      const ndir = nhx !== 0 ? nhx : nhy;
      if (hasIntersectionBeyond(p, ndir)) options.push(turn);
    }
    const choice = this.rng.pick(options);
    if (choice === 'straight') {
      const exitAlong = dir > 0 ? q + ROAD_WIDTH : q;
      const exit = axis === 'x' ? { x: exitAlong, y: c } : { x: c, y: exitAlong };
      car.waypoints.push({ ...exit, exit: true, lane: { axis, p, dir } });
    } else {
      const nhx = choice === 'right' ? rx : -rx;
      const nhy = choice === 'right' ? ry : -ry;
      const naxis = nhx !== 0 ? 'x' : 'y';
      const ndir = nhx !== 0 ? nhx : nhy;
      const nc = laneCenter(naxis, q, ndir);
      const exitAlong = ndir > 0 ? p + ROAD_WIDTH : p;
      const exit = naxis === 'x' ? { x: exitAlong, y: nc } : { x: nc, y: exitAlong };
      const corner = axis === 'x' ? { x: nc, y: c } : { x: c, y: nc };
      const pts = bezier(entry, corner, exit, 7);
      pts[pts.length - 1].exit = true;
      pts[pts.length - 1].lane = { axis: naxis, p: q, dir: ndir };
      car.waypoints.push(...pts);
    }
  }

  /**
   * @param {number} dt segundos
   * @param {Array<{x:number,y:number}>} pedestrians posiciones de personas para ceder el paso
   */
  update(dt, pedestrians = []) {
    for (const car of this.cars) {
      if (car.waypoints.length === 0) this.planNext(car);
      const wp = car.waypoints[0];
      if (!wp) continue;
      const dx = wp.x - car.x;
      const dy = wp.y - car.y;
      const dist = Math.hypot(dx, dy);

      // ¿Hay algo delante?
      let blocked = false;
      const lookAhead = car.length * 0.5 + 1.2 + car.speed * 0.45;
      for (const other of this.cars) {
        if (other === car) continue;
        const ox = other.x - car.x;
        const oy = other.y - car.y;
        const fwd = ox * car.hx + oy * car.hy;
        if (fwd <= 0) continue;
        const align = other.hx * car.hx + other.hy * car.hy;
        // Dentro del cruce sólo se respeta al vehículo que va en el mismo sentido;
        // fuera, se ignora el tráfico en sentido contrario.
        if (car.inIntersection ? align < 0.5 : align < -0.2) continue;
        if (other.inIntersection && !car.inIntersection && align < 0.5) continue;
        const lat = Math.abs(-ox * car.hy + oy * car.hx);
        if (fwd < lookAhead + other.length * 0.5 && lat < 1.1) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        for (const ped of pedestrians) {
          const ox = ped.x - car.x;
          const oy = ped.y - car.y;
          const fwd = ox * car.hx + oy * car.hy;
          if (fwd <= 0) continue;
          const lat = Math.abs(-ox * car.hy + oy * car.hx);
          if (fwd < lookAhead + 0.6 && lat < 1.25) {
            blocked = true;
            break;
          }
        }
      }
      // Ceder en intersecciones ocupadas por tráfico cruzado
      if (!blocked && wp.enter && dist < 1.6) {
        for (const other of this.cars) {
          if (other === car || !other.inIntersection) continue;
          const dot = other.hx * car.hx + other.hy * car.hy;
          if (Math.abs(dot) < 0.5 && Math.hypot(other.x - wp.x, other.y - wp.y) < 5) {
            blocked = true;
            break;
          }
        }
      }
      car.braking = blocked;
      const target = blocked ? 0 : car.maxSpeed;
      const accel = blocked ? 12 : 3.2;
      if (car.speed < target) car.speed = Math.min(target, car.speed + accel * dt);
      else car.speed = Math.max(target, car.speed - accel * dt);

      let move = car.speed * dt;
      while (move > 0 && car.waypoints.length) {
        const w = car.waypoints[0];
        const ddx = w.x - car.x;
        const ddy = w.y - car.y;
        const d = Math.hypot(ddx, ddy);
        if (d <= move) {
          car.x = w.x;
          car.y = w.y;
          move -= d;
          if (d > 0.0001) {
            car.hx = ddx / d;
            car.hy = ddy / d;
          }
          if (w.enter) car.inIntersection = true;
          if (w.exit) {
            car.inIntersection = false;
            car.lane = w.lane;
            car.hx = w.lane.axis === 'x' ? w.lane.dir : 0;
            car.hy = w.lane.axis === 'y' ? w.lane.dir : 0;
          }
          car.waypoints.shift();
          if (car.waypoints.length === 0) this.planNext(car);
        } else {
          car.x += (ddx / d) * move;
          car.y += (ddy / d) * move;
          car.hx = ddx / d;
          car.hy = ddy / d;
          move = 0;
        }
      }
    }
  }
}
