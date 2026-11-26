import {
  INTERACTIONS,
  MILESTONES,
  INVITES,
  STATUSES,
  ITEMS,
  normalizeRels,
  emptyRel,
  partnerOf,
  resolveInteraction,
  milestoneBlocked,
  milestoneChance,
  acceptChance,
  inviteVenues,
  giftPoints,
  relationTitle,
  smoothPath,
  lineFree,
  applyEffects,
} from '@vida/shared';
import { toast } from '../ui/Toast.js';

const MAX_F = 60;
const COMPANION_MINUTES = 180;

/**
 * Relaciones del jugador con los vecinos (Fase 7): amistad (npcRel de la
 * escena), romance y estado de pareja, interacciones con aceptación mutua,
 * invitaciones (el vecino te acompaña), regalos, llamadas y vida en pareja.
 */
export class Relations {
  constructor(scene, save) {
    this.scene = scene;
    this.rels = normalizeRels(save.rels);
    this.companion = null;
    this.byId = new Map(scene.peds.npcs.filter((n) => n.profile).map((n) => [n.profile.id, n]));
    this.socialBoost = 0;
    this.spouseHome = false;
  }

  rel(id) {
    if (!this.rels[id]) this.rels[id] = emptyRel();
    return this.rels[id];
  }

  friend(id) {
    return this.scene.npcRel[id] || 0;
  }

  npc(id) {
    return this.byId.get(id);
  }

  partnerId() {
    return partnerOf(this.rels);
  }

  title(npc) {
    return relationTitle(this.friend(npc.profile.id), this.rels[npc.profile.id], npc.profile.gender);
  }

  /** Cambia amistad y romance con avisos de subida de nivel. */
  change(npc, df, dr) {
    const id = npc.profile.id;
    const s = this.scene;
    const before = this.title(npc);
    if (df) s.npcRel[id] = Math.max(0, Math.min(MAX_F, this.friend(id) + df));
    if (dr) {
      const r = this.rel(id);
      r.r = Math.max(0, Math.min(100, r.r + dr));
    }
    const after = this.title(npc);
    if (after !== before && (df > 0 || dr > 0)) toast(`${npc.profile.first} ahora es tu ${after.toLowerCase()}`, 'ok', 3200);
    s.dialog?.setPoints?.(this.friend(id));
  }

  ctx(npc) {
    const s = this.scene;
    const id = npc.profile.id;
    const pid = this.partnerId();
    return {
      f: this.friend(id),
      rel: this.rel(id),
      personality: npc.profile.personality,
      playerMoodBonus: s.life?.moodBonus() || 0,
      partnerElsewhere: pid && pid !== id,
      otherPartner: pid && pid !== id,
      late: s.clock.hour >= 23 || s.clock.hour < 6.5,
      hasItem: (it) => s.life?.has(it),
      money: s.money,
    };
  }

  // ───────────── interacciones ─────────────

  interact(npc, id) {
    const s = this.scene;
    const A = INTERACTIONS[id];
    const res = resolveInteraction(id, this.ctx(npc), Math.random(), Math.random());
    const line = res.line.includes('interesado') && npc.profile.gender === 'mujer' ? res.line.replace('interesado', 'interesada') : res.line;
    if (!s.player.seated) s.player.setEmote(A.emote);
    s.time.delayedCall(1500, () => s.player.setEmoteOff());
    this.change(npc, res.df, res.dr);
    if (res.ok) {
      s.life.needs = applyEffects(s.life.needs, { social: res.social });
      if (A.kind === 'romance') {
        s.bubbles.say(s.player, '❤', 1500);
        this.jealousy(npc);
      }
    }
    return { ...res, line };
  }

  /** Si tienes pareja y te pones romántico con otra persona, tu pareja se entera. */
  jealousy(npc) {
    const pid = this.partnerId();
    if (!pid || pid === npc.profile.id) return;
    const p = this.npc(pid);
    const r = this.rel(pid);
    r.r = Math.max(0, r.r - 6);
    if (p) toast(`A ${p.profile.first} no le va a gustar enterarse de esto…`, 'warn', 3200);
  }

  milestone(npc, id) {
    const s = this.scene;
    const M = MILESTONES[id];
    const ctx = this.ctx(npc);
    const why = milestoneBlocked(id, ctx);
    if (why) return { ok: false, line: why, blocked: true };
    const ok = Math.random() < milestoneChance(id, ctx);
    const r = this.rel(npc.profile.id);
    if (ok) {
      if (id === 'propose') s.life.take('anillo');
      if (id === 'marry') s.setMoney(s.money - M.cost);
      if (id === 'break_up') {
        r.r = Math.max(0, r.r - 40);
        this.change(npc, -10, 0);
      } else this.change(npc, 3, 8);
      r.s = M.to;
      r.since = s.clock.day;
      if (id === 'marry') toast(`¡Felicidades! Te casaste con ${npc.profile.name}. ${s.properties.ownedLots().length ? 'Vivirá contigo en tu casa.' : 'Compra una casa para vivir juntos.'}`, 'ok', 6000);
      else if (id !== 'break_up') toast(id === 'ask_out' ? `¡${npc.profile.first} y tú ahora son pareja!` : `¡${npc.profile.first} dijo que sí! Están comprometidos.`, 'ok', 4500);
      s.bubbles.say(npc, id === 'break_up' ? '…' : '❤ ❤ ❤', 2400);
    } else this.change(npc, -1, -5);
    return { ok, line: ok ? M.yes : M.no };
  }

  gift(npc, itemId) {
    const s = this.scene;
    const it = ITEMS[itemId];
    if (!s.life.take(itemId)) return null;
    const r = this.rel(npc.profile.id);
    const day = s.clock.day;
    const repeat = r.gift === day;
    const pts = giftPoints(it, r);
    const k = repeat ? 0.4 : 1;
    r.gift = day;
    this.change(npc, Math.round(pts.df * k), Math.round(pts.dr * k));
    s.bubbles.say(npc, it.romantic && pts.dr ? '¡Qué detalle! ❤' : '¡Gracias!', 2000);
    return repeat ? `¿Otro regalo hoy? ¡Gracias por ${it.name.toLowerCase()}!` : `¡Muchas gracias por ${it.name.toLowerCase()}! ${it.romantic && pts.dr ? 'Me encanta.' : 'Qué amable.'}`;
  }

  giveMoney(npc, amount) {
    if (!this.scene.economy.transfer(npc, amount)) return null;
    this.change(npc, Math.min(6, Math.round(amount / 120)), 0);
    return amount >= 500 ? '¿Todo esto para mí? ¡Eres increíble!' : '¡Gracias! No hacía falta.';
  }

  /** Llamada por teléfono (una por día y persona). */
  call(npc) {
    const s = this.scene;
    const r = this.rel(npc.profile.id);
    if (r.call === s.clock.day) return toast(`Ya hablaste hoy con ${npc.profile.first}`, 'info');
    if (s.clock.hour >= 23 || s.clock.hour < 7) return toast(`${npc.profile.first} no contesta: es muy tarde`, 'info');
    r.call = s.clock.day;
    s.life.needs = applyEffects(s.life.needs, { social: 18 });
    this.change(npc, 1, STATUSES[r.s]?.partner ? 2 : 0);
    const lines = ['¡Hola! Qué gusto que llames.', '¿Qué tal tu día? El mío bien, gracias.', '¡Justo pensaba en ti!', 'Tenemos que vernos pronto.'];
    toast(`📞 ${npc.profile.first}: «${lines[Math.floor(Math.random() * lines.length)]}»`, 'ok', 3800);
  }

  // ───────────── invitaciones y compañía ─────────────

  invite(npc, id, { remote = false } = {}) {
    const s = this.scene;
    const I = INVITES[id];
    if (this.companion) return { ok: false, line: `Ya estás con ${this.companion.npc.profile.first}.` };
    if (I.kind === 'romance' && !STATUSES[this.rel(npc.profile.id).s]?.partner && this.rel(npc.profile.id).r < 30) return { ok: false, line: '¿Una cita? Apenas nos conocemos…' };
    const c = this.ctx(npc);
    const ok = Math.random() < acceptChance(id, c);
    if (!ok) {
      this.change(npc, -1, 0);
      return { ok: false, line: c.late ? 'Es muy tarde, mejor otro día.' : 'Hoy no puedo, lo siento. ¿Otro día?' };
    }
    if (remote) {
      // viene caminando desde fuera de la pantalla
      const g = s.police.spawnPointNear(s.player.x, s.player.y, 8, 14);
      if (g) {
        npc.x = g.x + 0.5;
        npc.y = g.y + 0.5;
      }
    }
    if (npc.ai.state === 'inside') {
      npc.visible = true;
      npc.sprite.setAlpha(1);
      npc.shadow.setAlpha(0.9);
    }
    npc.stop();
    npc.standUp();
    npc.ai.state = 'ext';
    this.companion = { npc, invite: id, until: s.clock.abs + COMPANION_MINUTES, repath: 0 };
    const where = inviteVenues(id);
    const place = { cafe: 'una cafetería', restaurant: 'un restaurante', cinema: 'el cine', gym: 'un gimnasio' };
    return { ok: true, line: where.length ? `¡Claro! Vamos a ${where.map((v) => place[v]).join(' o ')}.` : '¡Vamos! Me encanta pasear.' };
  }

  endCompanion(msg) {
    const c = this.companion;
    if (!c) return;
    this.companion = null;
    const npc = c.npc;
    npc.running = false;
    npc.visible = true;
    npc.ai.state = 'idle';
    npc.ai.timer = 2;
    if (msg) this.scene.bubbles.say(npc, msg, 2200);
  }

  /** Actividad juntos al llegar al lugar de la invitación. */
  venueAction(building) {
    const c = this.companion;
    if (!c || !inviteVenues(c.invite).includes(building.type)) return null;
    const I = INVITES[c.invite];
    const npc = c.npc;
    return {
      label: `${I.label} con ${npc.profile.first}`,
      right: `§ ${I.cost}`,
      run: () => {
        const s = this.scene;
        const ok = s.life.start('eat_out', {
          title: `${I.label} con ${npc.profile.first}`,
          sub: building.name,
          cost: I.cost,
          effects: I.effects,
          minutes: I.minutes,
          onDone: (completed) => {
            npc.visible = true;
            const k = completed ? 1 : 0.4;
            this.change(npc, Math.round(I.gainF * k), Math.round((I.gainR || 0) * k * (this.rel(npc.profile.id).r >= 15 || I.kind === 'romance' ? 1 : 0)));
            this.endCompanion(completed ? '¡Me lo pasé genial!' : 'Bueno, otro día seguimos.');
          },
        });
        if (ok) npc.visible = false;
      },
    };
  }

  updateCompanion(dt) {
    const c = this.companion;
    const s = this.scene;
    if (!c) return;
    const npc = c.npc;
    const p = s.player;
    if (s.clock.abs > c.until) {
      if (c.invite === 'pasear') this.change(npc, INVITES.pasear.gainF, 0);
      toast(`${npc.profile.first} se tiene que ir. ¡Hasta la próxima!`, 'info');
      this.endCompanion('¡Adiós!');
      return;
    }
    if (!npc.visible || !p.visible) return;
    const d = Math.hypot(p.x - npc.x, p.y - npc.y);
    if (d > 28) {
      const g = s.police.spawnPointNear(p.x, p.y, 6, 10);
      if (g) {
        npc.x = g.x + 0.5;
        npc.y = g.y + 0.5;
        npc.stop();
      }
    }
    c.repath -= dt;
    if (d > 1.8) {
      if (d < 5 && lineFree(npc.x, npc.y, p.x, p.y, (x, y) => !s.map.isBlocked(x, y), 0.25)) {
        const k = (d - 1.2) / d;
        npc.path = [{ x: npc.x + (p.x - npc.x) * k, y: npc.y + (p.y - npc.y) * k }];
      } else if (c.repath <= 0) {
        c.repath = 0.6;
        const path = s.police.pf.find(Math.floor(npc.x), Math.floor(npc.y), Math.floor(p.x), Math.floor(p.y), 3000, 1.6);
        if (path && path.length > 1) npc.path = smoothPath(path.slice(0, -1), npc.x, npc.y, (x, y) => !s.map.isBlocked(x, y));
      }
      npc.running = d > 5;
      npc.runSpeed = 4.6;
    } else npc.stop();
    const moved = npc.followPath(dt);
    npc.play(moved ? (npc.running ? (s.anims.exists(`${npc.sheetKey}:run_0`) ? 'run' : 'walk') : 'walk') : 'idle');
    if (!npc.lodHidden) npc.sync();
  }

  // ───────────── pareja y hogar ─────────────

  /** La pareja casada vive en tu casa: cuando estás dentro, aparece allí y pasea por ella. */
  updateSpouse(dt) {
    const s = this.scene;
    const pid = this.partnerId();
    this.socialBoost = this.companion ? 8 : 0;
    const npc = pid && this.rels[pid].s === 'casados' ? this.npc(pid) : null;
    const lot = npc ? s.properties.ownedLotAt(s.player.x, s.player.y) : null;
    if (!npc || !lot || this.companion?.npc === npc || s.talkingTo === npc) {
      if (this.spouse && this.spouse !== this.companion?.npc && this.spouse !== s.talkingTo) {
        // sales de casa: vuelve a su rutina normal
        this.spouse.ai.state = 'idle';
        this.spouse.ai.timer = 2;
      }
      this.spouse = null;
      return;
    }
    this.socialBoost = Math.max(this.socialBoost, 6);
    const free = (x, y) => x >= lot.x && y >= lot.y && x < lot.x + lot.w && y < lot.y + lot.d && !s.map.isBlocked(x, y);
    const randomTile = () => {
      for (let i = 0; i < 40; i++) {
        const x = lot.x + Math.floor(Math.random() * lot.w);
        const y = lot.y + Math.floor(Math.random() * lot.d);
        if (free(x, y)) return { x, y };
      }
      return null;
    };
    if (this.spouse !== npc) {
      const t = randomTile();
      if (!t) return;
      npc.stop();
      npc.standUp();
      npc.x = t.x + 0.5;
      npc.y = t.y + 0.5;
      npc.visible = true;
      npc.sprite.setAlpha(1);
      npc.shadow.setAlpha(0.9);
      npc.ai.state = 'ext';
      npc.ai.timer = 3;
      this.spouse = npc;
      this.markSeen(npc);
    }
    npc.ai.state = 'ext';
    // pasea por la casa
    const moved = npc.followPath(dt);
    if (!moved) {
      npc.ai.timer -= dt;
      npc.play('idle');
      if (npc.ai.timer <= 0) {
        npc.ai.timer = 4 + Math.random() * 6;
        const t = randomTile();
        if (t) {
          const path = s.peds.pf.find(Math.floor(npc.x), Math.floor(npc.y), t.x, t.y, 600, 1.5);
          if (path && path.length) npc.setPath(smoothPath(path, npc.x, npc.y, (x, y) => !s.map.isBlocked(x, y)));
        }
      }
    } else npc.play('walk');
    if (!npc.lodHidden) npc.sync();
  }

  /** La relación de pareja se enfría si pasan días sin veros ni llamaros. */
  dailyDecay(day) {
    for (const [id, r] of Object.entries(this.rels)) {
      if (!STATUSES[r.s]?.partner) continue;
      const lastSeen = Math.max(r.call || 0, r.seen || 0, r.since || 0);
      if (day - lastSeen >= 3) r.r = Math.max(0, r.r - 3);
    }
  }

  markSeen(npc) {
    this.rel(npc.profile.id).seen = this.scene.clock.day;
  }

  update(dt) {
    this.updateCompanion(dt);
    this.updateSpouse(dt);
    const day = this.scene.clock.day;
    if (this.lastDay !== undefined && day !== this.lastDay) this.dailyDecay(day);
    this.lastDay = day;
  }

  /** Lista de conocidos para el panel de relaciones y los contactos. */
  known() {
    const out = [];
    for (const n of this.byId.values()) {
      const f = this.friend(n.profile.id);
      const r = this.rels[n.profile.id];
      if (f <= 0 && !(r && (r.r > 0 || r.s !== 'none'))) continue;
      out.push({ npc: n, f, rel: r || emptyRel(), title: this.title(n) });
    }
    out.sort((a, b) => (STATUSES[b.rel.s]?.partner ? 1 : 0) - (STATUSES[a.rel.s]?.partner ? 1 : 0) || b.f + b.rel.r - (a.f + a.rel.r));
    return out;
  }

  serialize() {
    return { rels: JSON.parse(JSON.stringify(this.rels)) };
  }

  destroy() {
    this.endCompanion();
  }
}

export { MAX_F };
