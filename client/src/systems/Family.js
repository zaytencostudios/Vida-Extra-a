import { childStage, coupleOf, smoothPath, dirFromVector, applyEffects, makeChild, MAX_CHILDREN } from '@vida/shared';
import { Character } from '../entities/Character.js';
import { artService } from '../art/ArtService.js';
import { childAppearance, appearanceKey, NPC_ANIMS } from '../art/characterArt.js';
import { toast } from '../ui/Toast.js';

/**
 * Hijos del jugador: los de la pareja en línea (compartidos por el servidor)
 * y los de un vecino con quien estés casado (guardados en tus relaciones).
 * Cuando estás en tu casa aparecen allí, pasean y puedes jugar con ellos.
 */
export class Family {
  constructor(scene) {
    this.scene = scene;
    this.kids = new Map(); // id → Character
    this.lot = null;
  }

  /** Lista de hijos con la pareja que los tiene. */
  children() {
    const s = this.scene;
    const out = [];
    const c = s.mp ? coupleOf(s.mp.couples, s.mp.you) : null;
    if (c) {
      const other = c.a === s.mp.you ? c.b : c.a;
      const name = s.mp.nameOf(other);
      for (const ch of c.children || []) out.push({ ...ch, parent: name });
    }
    const pid = s.relations.partnerId();
    const r = pid && s.relations.rels[pid];
    if (r?.kids) for (const ch of r.kids) out.push({ ...ch, parent: s.relations.npc(pid)?.profile.name || '' });
    return out;
  }

  /** Bebé con tu pareja vecina (casados). */
  canHaveBabyWith(npc) {
    const r = this.scene.relations.rels[npc.profile.id];
    if (r?.s !== 'casados') return 'Primero tenéis que casaros.';
    if ((r.kids || []).length >= MAX_CHILDREN) return `Ya tenéis ${MAX_CHILDREN} hijos.`;
    const last = (r.kids || []).reduce((m, k) => Math.max(m, k.born || 0), -99);
    if (this.scene.clock.day - last < 2) return 'Esperad unos días para tener otro bebé.';
    return null;
  }

  babyWithNpc(npc) {
    const s = this.scene;
    const why = this.canHaveBabyWith(npc);
    if (why) return toast(why, 'info', 2600);
    const r = s.relations.rel(npc.profile.id);
    const kid = makeChild(Math.floor(Math.random() * 1e9), s.clock.day, s.player.appearance.lastName || '');
    r.kids = [...(r.kids || []), kid];
    toast(`¡Ha nacido ${kid.first}! ${kid.gender === 'mujer' ? 'Una niña' : 'Un niño'} precioso. Vive con vosotros en casa.`, 'ok', 5000);
    s.bubbles.say(npc, '👶 ❤', 2400);
    s.saveGame();
  }

  nearest(x, y, r = 1.4) {
    let best = null;
    for (const k of this.kids.values()) {
      const d = Math.hypot(k.x - x, k.y - y);
      if (d < r && (!best || d < best.d)) best = { k, d };
    }
    return best?.k || null;
  }

  play(k) {
    const s = this.scene;
    const p = s.player;
    k.face(dirFromVector(p.x - k.x, p.y - k.y));
    p.face(dirFromVector(k.x - p.x, k.y - p.y));
    const lines = { bebe: ['¡Agú!', '¡Ba-ba!', '😊'], nino: ['¡Juega conmigo!', '¡Mira lo que dibujé!', '¡Te quiero!'], joven: ['¿Me das para el cine?', 'Hoy saqué un 10.', 'Ya no soy un niño…'] }[k.stage.id];
    s.bubbles.say(k, lines[Math.floor(Math.random() * lines.length)], 2000);
    s.life.needs = applyEffects(s.life.needs, { fun: 10, social: 8 });
    toast(`Jugaste con ${k.child.first}`, 'ok', 1500);
  }

  clear() {
    for (const k of this.kids.values()) {
      this.scene.bubbles?.tag(k, '', false);
      k.destroy();
    }
    this.kids.clear();
    this.lot = null;
  }

  update(dt) {
    const s = this.scene;
    if (s.inside) return this.clear();
    const lot = s.properties.ownedLotAt(s.player.x, s.player.y);
    const list = lot ? this.children() : [];
    if (!lot || !list.length) return this.kids.size && this.clear();
    if (this.lot !== lot) this.clear();
    this.lot = lot;
    const free = (x, y) => x >= lot.x && y >= lot.y && x < lot.x + lot.w && y < lot.y + lot.d && !s.map.isBlocked(x, y);
    const randomTile = () => {
      for (let i = 0; i < 40; i++) {
        const x = lot.x + Math.floor(Math.random() * lot.w);
        const y = lot.y + Math.floor(Math.random() * lot.d);
        if (free(x, y)) return { x, y };
      }
      return null;
    };
    const ids = new Set(list.map((c) => c.id));
    for (const [id, k] of this.kids)
      if (!ids.has(id)) {
        s.bubbles.tag(k, '', false);
        k.destroy();
        this.kids.delete(id);
      }
    for (const child of list) {
      let k = this.kids.get(child.id);
      if (!k) {
        const t = randomTile();
        if (!t) continue;
        const ap = childAppearance(child);
        const key = `chr:kid:${appearanceKey(ap)}`;
        const keys = s.registry.get('npcKeys');
        k = new Character(s, s.world, keys[child.seed % keys.length], t.x + 0.5, t.y + 0.5, 2);
        k.child = child;
        k.speed = 1.8;
        k.timer = 1 + Math.random() * 3;
        k.sprite.setVisible(false);
        artService.ensure(key, 'character', { appearance: ap, anims: NPC_ANIMS }).then(() => {
          if (!k.sprite.scene) return;
          artService.createCharacterAnims(s.anims, key);
          k.sheetKey = key;
          k.ready = true;
          k.play('idle', true);
        });
        this.kids.set(child.id, k);
      }
      k.child = child;
      k.stage = childStage(child, s.clock.day);
      k.sprite.setScale(k.stage.scale);
      k.shadow.setScale(0.6 * k.stage.scale);
      if (!k.followPath(dt)) {
        k.play('idle');
        k.timer -= dt;
        if (k.timer <= 0 && k.stage.id !== 'bebe') {
          k.timer = 3 + Math.random() * 5;
          const t = randomTile();
          const path = t && s.peds.pf.find(Math.floor(k.x), Math.floor(k.y), t.x, t.y, 400, 1.5);
          if (path?.length) k.setPath(smoothPath(path, k.x, k.y, (x, y) => !s.map.isBlocked(x, y)));
        }
      } else k.play('walk');
      k.visible = !!k.ready;
      k.sync();
      s.bubbles.tag(k, `${k.child.first} · ${k.stage.label}`, k.visible && Math.hypot(k.x - s.player.x, k.y - s.player.y) < 4);
    }
  }

  destroy() {
    this.clear();
  }
}
