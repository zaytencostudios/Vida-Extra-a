import { gridToScreen, MAP_SIZE, HALF_W, HALF_H } from '@vida/shared';
import { settings } from './Settings.js';

const ZOOM_STEPS = [1, 1.5, 2, 2.5, 3, 4];

/**
 * Cámara con seguimiento suave, zoom por pasos (rueda / teclado) hacia el cursor
 * y desplazamiento libre arrastrando con el botón derecho o central.
 */
export class CameraController {
  constructor(scene) {
    this.scene = scene;
    this.cam = scene.cameras.main;
    this.target = null;
    this.follow = true;
    this.zoomTarget = settings.get('zoom') || 2;
    this.cam.setZoom(this.zoomTarget);
    this.cx = this.cam.midPoint.x;
    this.cy = this.cam.midPoint.y;
    this.drag = null;
    this.zoomAnchor = null;
    const pad = 6;
    this.bounds = {
      minX: -(MAP_SIZE - pad) * HALF_W,
      maxX: (MAP_SIZE - pad) * HALF_W,
      minY: pad * HALF_H * 2,
      maxY: (MAP_SIZE * 2 - pad * 2) * HALF_H,
    };
    scene.input.on('wheel', (pointer, objs, dx, dy) => {
      if (this.locked) return;
      this.zoomBy(dy > 0 ? -1 : 1, pointer);
    });
    scene.input.on('pointerdown', (p) => {
      if (this.locked) return;
      if (p.wasTouch) return this.touchDown(p);
      if (p.rightButtonDown() || p.middleButtonDown()) {
        this.drag = { x: p.x, y: p.y, cx: this.cx, cy: this.cy };
        this.follow = false;
      }
    });
    scene.input.on('pointermove', (p) => {
      if (p.wasTouch) return this.touchMove(p);
      if (!this.drag) return;
      if (!p.rightButtonDown() && !p.middleButtonDown()) {
        this.drag = null;
        return;
      }
      const z = this.cam.zoom;
      this.cx = this.drag.cx - (p.x - this.drag.x) / z;
      this.cy = this.drag.cy - (p.y - this.drag.y) / z;
    });
    scene.input.on('pointerup', (p) => {
      if (p.wasTouch) return this.touchUp(p);
      this.drag = null;
    });
    /** Gestos táctiles: un dedo arrastra la vista, dos dedos hacen zoom (pellizcar) y la desplazan. */
    this.touches = new Map();
    this.gesture = null;
    scene.input.mouse?.disableContextMenu();
  }

  // ───────── táctil ─────────

  touchPoints() {
    return [...this.touches.values()];
  }

  touchDown(p) {
    this.touches.set(p.id, { x: p.x, y: p.y, sx: p.x, sy: p.y });
    const pts = this.touchPoints();
    if (pts.length === 2) {
      const [a, b] = pts;
      this.gesture = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: this.cam.zoom, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, cx: this.cx, cy: this.cy };
      this.follow = false;
      this.usedGesture = true;
    } else if (pts.length === 1) {
      this.gesture = { kind: 'maybe', x: p.x, y: p.y, cx: this.cx, cy: this.cy };
      this.usedGesture = false;
    }
  }

  touchMove(p) {
    const t = this.touches.get(p.id);
    if (!t || !p.isDown) return;
    t.x = p.x;
    t.y = p.y;
    const g = this.gesture;
    if (!g) return;
    if (g.kind === 'pinch') {
      const [a, b] = this.touchPoints();
      if (!b) return;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const z = Math.max(ZOOM_STEPS[0], Math.min(ZOOM_STEPS[ZOOM_STEPS.length - 1], g.z0 * (d / g.d0)));
      this.zoomTarget = z;
      this.cam.setZoom(z);
      this.zoomAnchor = null;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      this.cx = g.cx - (mx - g.mx) / z;
      this.cy = g.cy - (my - g.my) / z;
      return;
    }
    // un dedo: arrastrar la vista (no en el modo construcción, donde un dedo construye)
    if (this.scene.build?.active) return;
    const moved = Math.hypot(p.x - g.x, p.y - g.y);
    if (g.kind === 'maybe' && moved > 12) {
      g.kind = 'pan';
      this.follow = false;
      this.usedGesture = true;
    }
    if (g.kind === 'pan') {
      const z = this.cam.zoom;
      this.cx = g.cx - (p.x - g.x) / z;
      this.cy = g.cy - (p.y - g.y) / z;
      this.drag = g;
    }
  }

  touchUp(p) {
    this.touches.delete(p.id);
    const pts = this.touchPoints();
    if (!pts.length) {
      this.gesture = null;
      this.drag = null;
    } else if (pts.length === 1 && this.gesture?.kind === 'pinch') {
      // queda un dedo tras pellizcar: sigue desplazando desde ahí
      const [a] = pts;
      this.gesture = { kind: 'pan', x: a.x, y: a.y, cx: this.cx, cy: this.cy };
    }
  }

  /** ¿El último toque fue un gesto de cámara (y no un toque para caminar)? */
  wasGesture() {
    return !!this.usedGesture;
  }

  setTarget(t) {
    this.target = t;
    this.follow = true;
    if (t) {
      const p = gridToScreen(t.x, t.y);
      this.cx = p.x;
      this.cy = p.y - 20;
      this.cam.centerOn(this.cx, this.cy);
    }
  }

  recenter() {
    this.follow = true;
  }

  zoomBy(step, pointer) {
    let i = ZOOM_STEPS.findIndex((z) => z >= this.zoomTarget - 0.01);
    if (i < 0) i = ZOOM_STEPS.length - 1;
    i = Math.max(0, Math.min(ZOOM_STEPS.length - 1, i + step));
    this.zoomTarget = ZOOM_STEPS[i];
    if (pointer && !this.follow) this.zoomAnchor = { sx: pointer.x, sy: pointer.y, wx: pointer.worldX, wy: pointer.worldY };
    else this.zoomAnchor = null;
  }

  update(dt) {
    const cam = this.cam;
    // En cuanto el personaje se mueve (teclado, clic o ruta), la cámara vuelve
    // a seguirlo aunque antes se haya movido a mano. Mientras se arrastra, no.
    if (this.target) {
      const moved = this.lastTarget && (Math.abs(this.target.x - this.lastTarget.x) > 1e-4 || Math.abs(this.target.y - this.lastTarget.y) > 1e-4);
      if (moved && !this.drag) this.follow = true;
      this.lastTarget = { x: this.target.x, y: this.target.y };
    }
    if (this.follow && this.target) {
      const p = gridToScreen(this.target.x, this.target.y);
      const k = 1 - Math.exp(-dt * 9);
      this.cx += (p.x - this.cx) * k;
      this.cy += (p.y - 20 - this.cy) * k;
    }
    if (Math.abs(cam.zoom - this.zoomTarget) > 0.001) {
      const z = cam.zoom + (this.zoomTarget - cam.zoom) * Math.min(1, dt * 12);
      cam.setZoom(Math.abs(z - this.zoomTarget) < 0.002 ? this.zoomTarget : z);
      if (this.zoomAnchor) {
        // mantener el punto bajo el cursor fijo
        const a = this.zoomAnchor;
        this.cx = a.wx - (a.sx - cam.width / 2) / cam.zoom;
        this.cy = a.wy - (a.sy - cam.height / 2) / cam.zoom;
      }
    } else this.zoomAnchor = null;
    const b = this.bounds;
    this.cx = Math.max(b.minX, Math.min(b.maxX, this.cx));
    this.cy = Math.max(b.minY, Math.min(b.maxY, this.cy));
    // Redondeo a píxel físico para evitar temblores en el pixel art
    const z = cam.zoom;
    cam.centerOn(Math.round(this.cx * z) / z, Math.round(this.cy * z) / z);
  }
}
