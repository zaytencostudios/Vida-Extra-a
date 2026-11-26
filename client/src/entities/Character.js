import { gridToScreen, dirFromVector, HALF_H } from '@vida/shared';
import { FRAME_W, FRAME_H, ORIGIN_X, ORIGIN_Y } from '../art/characterArt.js';
import { DEPTH } from '../world/WorldRenderer.js';

/** Dirección hacia la que mira un banco según su rotación. */
export const BENCH_FACING = [2, 0, 6, 4];

/**
 * Personaje genérico (jugador o PNJ): sprite animado en 8 direcciones,
 * sombra, seguimiento de rutas y ordenación de profundidad isométrica.
 */
export class Character {
  constructor(scene, world, sheetKey, x, y, dir = 2) {
    this.scene = scene;
    this.world = world;
    this.sheetKey = sheetKey;
    this.x = x;
    this.y = y;
    this.dir = dir;
    this.anim = 'idle';
    this.path = [];
    this.speed = 2.6;
    this.running = false;
    this.seated = null;
    this.emote = null;
    this.visible = true;
    const p = gridToScreen(x, y);
    this.shadow = scene.add.image(p.x, p.y, 'fx:charshadow').setDepth(DEPTH.CHAR_SHADOW).setAlpha(0.9).setScale(0.6);
    this.sprite = scene.add.sprite(p.x, p.y, sheetKey, 'idle_2_0').setOrigin(ORIGIN_X / FRAME_W, ORIGIN_Y / FRAME_H);
    world.registerTintable(this.sprite);
    this.play('idle');
  }

  play(anim, force = false) {
    if (this.lodHidden) {
      // fuera de cámara: sólo recordar la animación (se aplica al volver a verse)
      this.anim = anim;
      return;
    }
    const key = `${this.sheetKey}:${anim}_${this.dir}`;
    if (!force && this.anim === anim && this.sprite.anims.currentAnim?.key === key) return;
    this.anim = anim;
    if (this.scene.anims.exists(key)) {
      const progress = this.sprite.anims.isPlaying && this.sprite.anims.currentAnim?.key.split(':')[1]?.startsWith(anim + '_') ? this.sprite.anims.getProgress() : 0;
      this.sprite.play(key, true);
      if (progress > 0) this.sprite.anims.setProgress(progress);
    }
  }

  face(dir) {
    if (dir === this.dir) return;
    this.dir = dir;
    this.play(this.anim, true);
  }

  setPath(points, onArrive) {
    this.standUp();
    this.path = points.slice();
    this.onArrive = onArrive || null;
  }

  stop() {
    this.path = [];
    this.onArrive = null;
  }

  sitOn(bench) {
    this.stop();
    this.x = bench.x + 0.5;
    this.y = bench.y + 0.5;
    this.seated = bench;
    this.emote = null;
    this.dir = BENCH_FACING[bench.rot || 0];
    this.play('sit', true);
  }

  standUp() {
    if (!this.seated) return;
    const b = this.seated;
    this.seated = null;
    const f = [
      [0, 1],
      [1, 0],
      [0, -1],
      [-1, 0],
    ][b.rot || 0];
    this.x = b.x + 0.5 + f[0] * 0.75;
    this.y = b.y + 0.5 + f[1] * 0.75;
    this.play('idle', true);
  }

  setEmote(name) {
    this.standUp();
    this.emote = this.emote === name ? null : name;
    this.play(this.emote || 'idle', true);
  }

  followPath(dt) {
    if (!this.path.length) return false;
    let move = (this.running ? this.runSpeed || 4.9 : this.speed) * dt;
    let moved = false;
    while (move > 0 && this.path.length) {
      const t = this.path[0];
      const dx = t.x - this.x;
      const dy = t.y - this.y;
      const d = Math.hypot(dx, dy);
      if (d < 1e-4) {
        this.path.shift();
        continue;
      }
      this.face(dirFromVector(dx, dy));
      if (d <= move) {
        this.x = t.x;
        this.y = t.y;
        move -= d;
        this.path.shift();
      } else {
        this.x += (dx / d) * move;
        this.y += (dy / d) * move;
        move = 0;
      }
      moved = true;
    }
    if (!this.path.length && this.onArrive) {
      const cb = this.onArrive;
      this.onArrive = null;
      cb();
    }
    return moved;
  }

  /** Sincroniza sprite, sombra y profundidad con la posición lógica. */
  sync() {
    const p = gridToScreen(this.x, this.y);
    // sentado: el sprite sube hasta la altura del asiento del banco y las piernas cuelgan
    this.sprite.setPosition(Math.round(p.x), Math.round(p.y) - (this.seated ? this.seated.sitOffset ?? 9 : 0));
    this.shadow.setPosition(Math.round(p.x + 1), Math.round(p.y));
    this.shadow.setVisible(this.visible && !this.seated);
    this.sprite.setVisible(this.visible);
    let depth;
    if (this.seated) {
      const f = BENCH_FACING[this.seated.rot || 0];
      depth = (this.seated.x + this.seated.y + 1) * HALF_H + (f === 0 || f === 2 ? 0.5 : -0.5);
    } else {
      const b = this.sprite.getBounds();
      depth = this.world.dynamicDepth(this.x, this.y, b);
    }
    this.sprite.setDepth(depth);
  }

  destroy() {
    this.world.unregisterTintable(this.sprite);
    this.sprite.destroy();
    this.shadow.destroy();
  }
}
