/**
 * A* en 8 direcciones sobre la cuadrícula del mapa, con montículo binario y
 * prohibición de "cortar esquinas" en diagonales.
 */

const SQRT2 = Math.SQRT2;
const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DY = [0, 0, 1, -1, 1, -1, 1, -1];

class MinHeap {
  constructor(capacity) {
    this.ids = new Int32Array(capacity);
    this.keys = new Float64Array(capacity);
    this.size = 0;
  }
  push(id, key) {
    let i = this.size++;
    if (i >= this.ids.length) {
      const ni = new Int32Array(this.ids.length * 2);
      ni.set(this.ids);
      const nk = new Float64Array(this.keys.length * 2);
      nk.set(this.keys);
      this.ids = ni;
      this.keys = nk;
    }
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= key) break;
      this.ids[i] = this.ids[p];
      this.keys[i] = this.keys[p];
      i = p;
    }
    this.ids[i] = id;
    this.keys[i] = key;
  }
  pop() {
    const top = this.ids[0];
    const lastId = this.ids[--this.size];
    const lastKey = this.keys[this.size];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= this.size) break;
      if (c + 1 < this.size && this.keys[c + 1] < this.keys[c]) c++;
      if (this.keys[c] >= lastKey) break;
      this.ids[i] = this.ids[c];
      this.keys[i] = this.keys[c];
      i = c;
    }
    this.ids[i] = lastId;
    this.keys[i] = lastKey;
    return top;
  }
}

export class PathFinder {
  /**
   * @param {number} width
   * @param {number} height
   * @param {(x:number,y:number)=>number} costFn coste de entrar en la baldosa (Infinity = bloqueada)
   */
  constructor(width, height, costFn, edgeFn = null) {
    /** edgeFn(ax, ay, bx, by) → true si un muro impide el paso entre dos baldosas vecinas */
    this.edgeFn = edgeFn;
    this.w = width;
    this.h = height;
    this.costFn = costFn;
    const n = width * height;
    this.g = new Float64Array(n);
    this.parent = new Int32Array(n);
    this.stamp = new Uint32Array(n);
    this.closed = new Uint32Array(n);
    this.cost = new Float32Array(n);
    this.run = 0;
    this.heap = new MinHeap(1024);
    this.refreshCosts();
  }

  refreshCosts() {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) this.cost[y * this.w + x] = this.costFn(x, y);
  }

  setCost(x, y, c) {
    this.cost[y * this.w + x] = c;
  }

  passable(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h && this.cost[y * this.w + x] !== Infinity;
  }

  /** Busca la baldosa transitable más cercana a (x,y) en un radio dado. */
  nearestPassable(x, y, radius = 6) {
    if (this.passable(x, y)) return { x, y };
    for (let r = 1; r <= radius; r++) {
      let best = null;
      let bd = Infinity;
      for (let j = -r; j <= r; j++)
        for (let i = -r; i <= r; i++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          if (!this.passable(x + i, y + j)) continue;
          const d = i * i + j * j;
          if (d < bd) {
            bd = d;
            best = { x: x + i, y: y + j };
          }
        }
      if (best) return best;
    }
    return null;
  }

  /**
   * @returns {Array<{x:number,y:number}>|null} lista de baldosas desde el origen (excluido) al destino.
   */
  find(sx, sy, tx, ty, maxNodes = 60000, weight = 1) {
    // weight > 1: A* ponderado (rutas casi óptimas, mucho más rápido)
    if (!this.passable(tx, ty)) return null;
    if (sx === tx && sy === ty) return [];
    const w = this.w;
    const run = ++this.run;
    const heap = this.heap;
    heap.size = 0;
    const start = sy * w + sx;
    const goal = ty * w + tx;
    this.g[start] = 0;
    this.stamp[start] = run;
    this.parent[start] = -1;
    heap.push(start, this.heuristic(sx, sy, tx, ty) * weight);
    let expanded = 0;
    while (heap.size > 0) {
      const cur = heap.pop();
      if (cur === goal) return this.reconstruct(goal);
      if (this.closed[cur] === run) continue;
      this.closed[cur] = run;
      if (++expanded > maxNodes) return null;
      const cx = cur % w;
      const cy = (cur - cx) / w;
      const gc = this.g[cur];
      for (let k = 0; k < 8; k++) {
        const nx = cx + DX[k];
        const ny = cy + DY[k];
        if (nx < 0 || ny < 0 || nx >= w || ny >= this.h) continue;
        const ni = ny * w + nx;
        const c = this.cost[ni];
        if (c === Infinity) continue;
        if (this.edgeFn && this.edgeFn(cx, cy, nx, ny)) continue;
        let step = c;
        if (k >= 4) {
          // diagonal: ambas ortogonales deben estar libres
          if (this.cost[cy * w + nx] === Infinity || this.cost[ny * w + cx] === Infinity) continue;
          step = c * SQRT2;
        }
        const ng = gc + step;
        if (this.stamp[ni] !== run || ng < this.g[ni]) {
          this.stamp[ni] = run;
          this.g[ni] = ng;
          this.parent[ni] = cur;
          heap.push(ni, ng + this.heuristic(nx, ny, tx, ty) * weight);
        }
      }
    }
    return null;
  }

  heuristic(x, y, tx, ty) {
    const dx = Math.abs(x - tx);
    const dy = Math.abs(y - ty);
    return dx + dy + (SQRT2 - 2) * Math.min(dx, dy);
  }

  reconstruct(goal) {
    const out = [];
    let cur = goal;
    while (this.parent[cur] !== -1) {
      const x = cur % this.w;
      out.push({ x, y: (cur - x) / this.w });
      cur = this.parent[cur];
    }
    out.reverse();
    return out;
  }
}

/**
 * Simplifica una ruta eliminando puntos intermedios cuando hay línea de visión
 * libre (para que el movimiento no parezca robótico).
 */
export function smoothPath(path, startX, startY, isFree) {
  if (path.length < 3) return path.map((p) => ({ x: p.x + 0.5, y: p.y + 0.5 }));
  const pts = path.map((p) => ({ x: p.x + 0.5, y: p.y + 0.5 }));
  const out = [];
  let ax = startX;
  let ay = startY;
  let i = 0;
  while (i < pts.length) {
    let j = pts.length - 1;
    for (; j > i; j--) if (lineFree(ax, ay, pts[j].x, pts[j].y, isFree)) break;
    out.push(pts[j]);
    ax = pts[j].x;
    ay = pts[j].y;
    i = j + 1;
  }
  return out;
}

/** Comprueba línea de visión con muestreo y margen lateral (radio del personaje). */
export function lineFree(x0, y0, x1, y1, isFree, radius = 0.3) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  const steps = Math.ceil(len / 0.2);
  const nx = len > 0 ? -dy / len : 0;
  const ny = len > 0 ? dx / len : 0;
  for (let s = 0; s <= steps; s++) {
    const t = steps === 0 ? 0 : s / steps;
    const px = x0 + dx * t;
    const py = y0 + dy * t;
    if (!isFree(Math.floor(px + nx * radius), Math.floor(py + ny * radius))) return false;
    if (!isFree(Math.floor(px - nx * radius), Math.floor(py - ny * radius))) return false;
  }
  return true;
}
