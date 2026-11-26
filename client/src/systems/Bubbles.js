import { gridToScreen } from '@vida/shared';

/**
 * Bocadillos de texto y etiquetas de nombre sobre los personajes (en el mundo).
 */
export class Bubbles {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.tags = new Map();
  }

  make(text, kind) {
    const s = this.scene;
    const t = s.add.text(0, 0, text, {
      fontFamily: 'Inter, sans-serif',
      fontSize: kind === 'bubble' ? '22px' : '20px',
      fontStyle: kind === 'bubble' ? '500' : '700',
      color: kind === 'bubble' ? '#2a1f2e' : '#fff3dc',
      align: 'center',
      wordWrap: { width: 320 },
    });
    t.setResolution(2).setScale(0.25).setOrigin(0.5, 1);
    const g = s.add.graphics();
    const w = t.width * 0.25 + 6;
    const hgt = t.height * 0.25 + 3;
    if (kind === 'tag' || kind === 'alert') {
      g.fillStyle(kind === 'alert' ? 0xc0303a : 0x10152a, kind === 'alert' ? 0.9 : 0.72);
      g.fillRoundedRect(-w / 2, -hgt, w, hgt, 2.5);
    } else {
      g.fillStyle(0xfffaf0, 0.96);
      g.lineStyle(1, 0x6b4a5e, 0.9);
      g.fillRoundedRect(-w / 2, -hgt - 1, w, hgt, 3);
      g.strokeRoundedRect(-w / 2, -hgt - 1, w, hgt, 3);
      g.fillTriangle(-2, -1.5, 2, -1.5, 0, 2);
    }
    t.setY(kind === 'bubble' ? -2.5 : -1.5);
    const c = s.add.container(0, 0, [g, t]).setDepth(3e6);
    return c;
  }

  say(ch, text, ms = 2600) {
    this.items = this.items.filter((b) => {
      if (b.ch === ch) {
        b.c.destroy();
        return false;
      }
      return true;
    });
    const c = this.make(text, 'bubble');
    this.items.push({ ch, c, until: this.scene.time.now + ms });
  }

  /** Muestra u oculta la etiqueta de nombre de un personaje. */
  tag(ch, text, visible) {
    let e = this.tags.get(ch);
    if (!visible) {
      if (e) {
        e.destroy();
        this.tags.delete(ch);
      }
      return;
    }
    if (e && e.text !== text) {
      e.destroy();
      e = null;
    }
    if (!e) {
      e = this.make(text, text.startsWith('¡') ? 'alert' : 'tag');
      e.text = text;
      this.tags.set(ch, e);
    }
  }

  update() {
    const now = this.scene.time.now;
    this.items = this.items.filter((b) => {
      if (now > b.until || !b.ch.visible) {
        b.c.destroy();
        return false;
      }
      const p = gridToScreen(b.ch.x, b.ch.y);
      b.c.setPosition(Math.round(p.x), Math.round(p.y) - (b.ch.seated ? 33 : 25));
      return true;
    });
    for (const [ch, c] of this.tags) {
      const p = gridToScreen(ch.x, ch.y);
      const hasBubble = this.items.some((b) => b.ch === ch);
      c.setVisible(ch.visible && !hasBubble);
      c.setPosition(Math.round(p.x), Math.round(p.y) - (ch.seated ? 33 : 25));
    }
  }

  destroy() {
    for (const b of this.items) b.c.destroy();
    for (const c of this.tags.values()) c.destroy();
    this.items = [];
    this.tags.clear();
  }
}
