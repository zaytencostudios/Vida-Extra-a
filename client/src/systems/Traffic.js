import Phaser from 'phaser';
import { lowMemory } from './Touch.js';
import { TrafficSim, gridToScreen, dirFromVector, TRAFFIC_CARS } from '@vida/shared';
import { artService } from '../art/ArtService.js';
import { DEPTH } from '../world/WorldRenderer.js';

/** Color de carrocería usado (en modo ligero, 4 colores en vez de 8: menos texturas). */
export function vehicleColor(c) {
  return lowMemory() ? (c || 0) % 4 : c || 0;
}

export function vehicleKey(car) {
  return `veh:${car.model}:${vehicleColor(car.color)}`;
}

/** Representación gráfica de la simulación de tráfico compartida. */
export class Traffic {
  constructor(scene, world, seed = 77, count = TRAFFIC_CARS) {
    this.scene = scene;
    this.world = world;
    this.sim = new TrafficSim(seed, count);
    this.items = this.sim.cars.map((car) => {
      const key = vehicleKey(car);
      const entry = artService.get(key);
      const meta = entry.meta;
      const sprite = scene.add.image(0, 0, key, 0).setOrigin(meta.originX / meta.frameW, meta.originY / meta.frameH);
      world.registerTintable(sprite);
      const glow = entry.hasGlow ? scene.add.image(0, 0, key + '#glow', 0).setOrigin(sprite.originX, sprite.originY).setBlendMode(Phaser.BlendModes.ADD) : null;
      const shadow = scene.add.image(0, 0, 'fx:charshadow').setDepth(DEPTH.CHAR_SHADOW).setScale(car.model === 'bus' ? 5.5 : 3.4, 3).setAlpha(0.8);
      const beam = scene.add.image(0, 0, 'fx:headlight').setDepth(DEPTH.GROUND_FX).setBlendMode(Phaser.BlendModes.ADD).setScale(1.2);
      return { car, sprite, glow, shadow, beam };
    });
  }

  update(dt, pedestrians, glowLevel) {
    this.sim.update(dt, pedestrians);
    for (const it of this.items) {
      const { car, sprite, glow, shadow, beam } = it;
      const p = gridToScreen(car.x, car.y);
      const dir = dirFromVector(car.hx, car.hy);
      sprite.setPosition(Math.round(p.x), Math.round(p.y)).setFrame(dir);
      const depth = this.world.dynamicDepth(car.x, car.y, sprite.getBounds());
      sprite.setDepth(depth);
      shadow.setPosition(p.x + 6, p.y + 2);
      if (glow) {
        glow.setPosition(sprite.x, sprite.y).setFrame(dir).setDepth(depth + 0.002).setAlpha(Math.max(glowLevel, car.braking ? 0.6 : 0));
      }
      const ahead = gridToScreen(car.x + car.hx * 2.6, car.y + car.hy * 2.6);
      beam.setPosition(ahead.x, ahead.y).setAlpha(glowLevel * 0.9);
    }
  }

  destroy() {
    for (const it of this.items) {
      this.world.unregisterTintable(it.sprite);
      it.sprite.destroy();
      it.glow?.destroy();
      it.shadow.destroy();
      it.beam.destroy();
    }
  }
}
